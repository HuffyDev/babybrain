import { desc, eq, gt, sql } from "drizzle-orm";
import { db } from "../db/client";
import { feeClaims, journalEntries, locks, weeksReached } from "../db/schema";
import type { VaultState } from "../../shared/types";
import { env } from "../env";
import { LIMITS } from "../config/limits";
import { TOTAL_WEEKS, WEEKS, sensesAt, weekDef } from "../config/gestation";
import { getAdapters } from "./adapters";
import { hasCap, unlock } from "./capabilities";
import { ageAt, ageS, realTimeOfAge } from "./clock";
import { emit, markDirty } from "./events";
import { feedVault } from "./executor";
import { vaultMode } from "./growth";
import { writeJournal } from "./journal";
import { remember } from "./memory";
import { queue } from "./queue";
import { resetHooks } from "./resetHooks";
import { getSettings, setSetting } from "./settings";

/**
 * The vault: Baby's development is the share of supply held in active locks.
 *   fees → (Guardian-limited) feeding → every token bought is locked → each WEEK_PCT of supply locked is one week.
 * Weeks are reached once (recorded, journalled, capabilities unlocked). When locks open, the current week slips
 * back; what was reached stays in the record. Week 40 is birth.
 * Nothing here is decided by the model: it is arithmetic over recorded transactions.
 */

let timer: NodeJS.Timeout | null = null;
let busy = false;
let lastAttemptAge = -Infinity;
let supplyCache: number | null = null;

async function supply(): Promise<number> {
  if (supplyCache) return supplyCache;
  const info = await getAdapters().chain.getTokenInfo();
  if (info?.supply) supplyCache = info.supply;
  return info?.supply ?? 1_000_000_000;
}

export function resetVaultCache() {
  supplyCache = null;
  lastAttemptAge = -Infinity;
}

resetHooks.push(resetVaultCache);

async function lockedNow(age: number) {
  const [r] = (await db.execute<{ tokens: number | null }>(sql`select sum(tokens)::float8 as tokens from locks where cliff_age_s > ${age}`)).rows;
  return r?.tokens ?? 0;
}

export const weekFor = (lockedPct: number) => Math.max(0, Math.min(TOTAL_WEEKS, Math.floor(lockedPct / env.WEEK_PCT + 1e-9)));

/** The voice Baby has heard most (needs RECOGNIZE_USERS; returns null before that). */
async function familiarVoice() {
  if (!hasCap("RECOGNIZE_USERS")) return null;
  const { rows } = await db.execute<{ handle: string; n: number; last: string | null }>(
    sql`select handle, count(*)::int as n, (array_agg(inbound order by id desc))[1] as last from interactions where inbound is not null group by handle order by n desc, max(id) desc limit 5`,
  );
  return rows;
}

async function reachWeek(week: number, lockedTokens: number, sig: string | null, proofUrl: string | null) {
  const claimed = await db.insert(weeksReached).values({ week, ageS: ageS() ?? 0, lockedTokens, txSig: sig, proofUrl }).onConflictDoNothing().returning();
  if (!claimed.length) return;
  const def = weekDef(week);
  for (const c of def.unlocks) await unlock(c);
  const birth = week >= TOTAL_WEEKS;
  if (birth) {
    await setSetting("bornAt", new Date().toISOString());
    await setSetting("bornAgeS", ageS() ?? 0);
  }
  await emit({
    type: birth ? "BIRTH" : "DEVELOPMENT",
    source: "SYSTEM",
    message: birth ? `Week ${week}: born` : `Week ${week} of ${TOTAL_WEEKS}: ${def.form}, stage ${def.stage}${def.gain ? ` · ${def.gain}` : ""}`,
    data: { week, form: def.form, unlocks: def.unlocks, sig },
    proofUrl: proofUrl ?? undefined,
  });
  queue.push(`week:${week}`, async () => {
    try {
      const voices = await familiarVoice();
      const top = voices?.[0] ?? null;
      // a voice heard again and again becomes a memory, so it can be recognised at birth
      if (top && top.n >= 2 && hasCap("LONG_TERM_MEMORY"))
        await remember({ kind: "social", content: `a voice i keep hearing: @${top.handle} (${top.n} times)`, userHandle: top.handle, tags: ["voice"], importance: 0.7 }, { silent: true });
      const [lastLock] = await db.select().from(locks).orderBy(desc(locks.id)).limit(1);
      const holders = hasCap("READ_HOLDERS") ? ((await getAdapters().chain.getHolders(1))?.count ?? null) : null;
      await writeJournal({
        week,
        senses: sensesAt(week),
        stepId: `week:${week}`,
        moment: `Week ${week} of ${TOTAL_WEEKS}. ${def.form}, stage ${def.stage}. ${def.note}${def.gain ? ` New this week: ${def.gain}.` : ""}`,
        extra: {
          week,
          last_feeding_tokens: hasCap("READ_TRADES") ? (lastLock?.tokens ?? null) : null,
          familiar_voice: top && top.n >= 2 ? top.handle : null,
          familiar_count: top?.n ?? null,
          holders,
          ...(birth ? { voices: (voices ?? []).filter((v) => v.n >= 2).map((v) => v.handle) } : {}),
        },
      });
      await db.update(weeksReached).set({ status: "done" }).where(eq(weeksReached.week, week));
    } catch (e) {
      await db.update(weeksReached).set({ status: "failed" }).where(eq(weeksReached.week, week));
      await emit({ type: "WARNING", source: "SYSTEM", message: `week ${week} entry failed: ${e instanceof Error ? e.message : String(e)}` });
    }
    markDirty();
  });
}

/** Recompute the week from active locks; record newly reached weeks and notice slipping back. */
export async function syncWeeks(last?: { sig: string; proofUrl: string }) {
  const age = ageS();
  if (age === null) return;
  const locked = await lockedNow(age);
  const week = weekFor((locked / (await supply())) * 100);
  const [m] = (await db.execute<{ max: number | null }>(sql`select max(week)::int as max from weeks_reached`)).rows;
  const max = m?.max ?? 0;
  for (let w = max + 1; w <= week; w++) await reachWeek(w, locked, last?.sig ?? null, last?.proofUrl ?? null);
  const prev = getSettings().vaultWeek;
  if (week !== prev) {
    await setSetting("vaultWeek", week);
    if (week < prev) {
      await emit({ type: "DEVELOPMENT", source: "SYSTEM", message: `a lock opened: slipped back from week ${prev} to week ${week}`, data: { week, from: prev, slipped: true } });
      queue.push(`slip:${week}`, async () => {
        await writeJournal({ week: Math.max(1, week), senses: sensesAt(week), stepId: `slip:${prev}:${week}:${Math.round(age)}`, kind: "daily", moment: `A lock opened and its tokens left the vault. You slipped back from week ${prev} to week ${week}.`, extra: { week, slipped: true, from_week: prev } });
      });
    }
    markDirty();
  }
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const age = ageAt();
    if (age === null || age < 0) return;
    // one feeding attempt per development minute at most; the Guardian's own spacing applies on top
    if (age - lastAttemptAge >= 60) {
      lastAttemptAge = age;
      const r = await feedVault();
      if (r.fed) await syncWeeks({ sig: r.fed.sig, proofUrl: r.fed.proofUrl });
    }
    await syncWeeks();
  } catch (e) {
    console.error("[vault] tick error", e);
  } finally {
    busy = false;
  }
}

export function startVault() {
  if (!vaultMode || timer) return;
  timer = setInterval(() => void tick(), 1500);
}

/** Sim/admin: open the oldest active lock now, to show what slipping back looks like. */
export async function expireOldestLock() {
  const age = ageS();
  if (age === null) return null;
  const [l] = await db.select().from(locks).where(gt(locks.cliffAgeS, age)).orderBy(locks.id).limit(1);
  if (!l) return null;
  await db.update(locks).set({ cliffAgeS: age }).where(eq(locks.id, l.id));
  await syncWeeks();
  markDirty();
  return l.id;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

export async function publicVault(): Promise<VaultState> {
  const age = ageS() ?? 0;
  const sup = await supply();
  const ex = getAdapters().executor;
  const [tot] = (
    await db.execute<{ claimed: number | null; spent: number | null; bought: number | null; feedings: number; locked: number | null; next: number | null }>(sql`select
      (select sum(sol) from fee_claims)::float8 as claimed, (select sum(sol) from locks)::float8 as spent, (select sum(tokens) from locks)::float8 as bought,
      (select count(*) from locks)::int as feedings, (select sum(tokens) from locks where cliff_age_s > ${age})::float8 as locked,
      (select min(cliff_age_s) from locks where cliff_age_s > ${age})::float8 as next`)
  ).rows;
  const lockRows = await db.select().from(locks).orderBy(desc(locks.id)).limit(200);
  const claimRows = await db.select().from(feeClaims).orderBy(desc(feeClaims.id)).limit(60);
  const reached = await db.select().from(weeksReached);
  const entries = await db.select({ id: journalEntries.id, stepId: journalEntries.stepId }).from(journalEntries).where(sql`${journalEntries.stepId} like 'week:%'`);
  const reachedBy = new Map(reached.map((r) => [r.week, r]));
  const entryBy = new Map(entries.map((e) => [Number(e.stepId!.slice(5)), e.id]));
  const lockedTokens = tot?.locked ?? 0;
  const lockedPct = (lockedTokens / sup) * 100;
  const week = weekFor(lockedPct);
  const s = getSettings();
  return {
    enabled: vaultMode,
    weekPct: env.WEEK_PCT,
    totalWeeks: TOTAL_WEEKS,
    week,
    maxWeek: reached.reduce((a, r) => Math.max(a, r.week), 0),
    born: !!s.bornAt,
    bornAt: s.bornAt,
    supply: sup,
    feesClaimedSol: tot?.claimed ?? 0,
    spentSol: tot?.spent ?? 0,
    boughtTokens: tot?.bought ?? 0,
    feedings: tot?.feedings ?? 0,
    lockedTokens,
    lockedPct,
    nextPct: week >= TOTAL_WEEKS ? null : (week + 1) * env.WEEK_PCT,
    nextOpensAt: tot?.next != null ? iso(realTimeOfAge(tot.next)) : null,
    lastFedAt: lockRows[0]?.ts.toISOString() ?? null,
    lockDays: env.LOCK_DAYS,
    feedShare: env.FEED_SHARE,
    wallet: getAdapters().chain.treasuryAddress(),
    limits: { maxPerFeedingSol: LIMITS.MAX_BUYBACK_SOL_PER_TX, maxPerHourSol: LIMITS.MAX_SPEND_SOL_PER_HOUR, maxPerDaySol: LIMITS.MAX_SPEND_SOL_PER_DAY, minSecondsBetween: LIMITS.MIN_SECONDS_BETWEEN_BUYBACKS },
    locks: lockRows.map((l) => ({ id: l.id, ts: l.ts.toISOString(), tokens: l.tokens, sol: l.sol, escrow: l.escrow, proofUrl: l.proofUrl, opensAt: iso(realTimeOfAge(l.cliffAgeS)), active: l.cliffAgeS > age })),
    history: [
      ...lockRows.slice(0, 60).map((l) => ({ kind: "fed" as const, ts: l.ts.toISOString(), sol: l.sol, tokens: l.tokens, sig: l.txSig, proofUrl: l.proofUrl })),
      ...claimRows.map((c) => ({ kind: "fueled" as const, ts: c.ts.toISOString(), sol: c.sol, tokens: null, sig: c.txSig, proofUrl: c.proofUrl })),
    ]
      .sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : a.kind === "fed" ? -1 : 1))
      .slice(0, 80),
    weeks: WEEKS.map((w) => ({ ...w, pct: w.week * env.WEEK_PCT, reachedAt: reachedBy.get(w.week)?.ts.toISOString() ?? null, proofUrl: reachedBy.get(w.week)?.proofUrl ?? null, journalId: entryBy.get(w.week) ?? null })),
    feedingAvailable: !!(ex.claimFees && ex.lock),
  };
}
