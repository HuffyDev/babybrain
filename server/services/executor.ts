import { eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { actions, feeClaims, locks } from "../db/schema";
import { env, isSim } from "../env";
import { LIMITS } from "../config/limits";
import { evaluate } from "./guardian";
import { guardianState } from "./proposals";
import { requireCap } from "./capabilities";
import { ageS } from "./clock";
import { emit, markDirty } from "./events";
import { getSettings } from "./settings";
import { getAdapters } from "./adapters";

/**
 * The executor. The ONLY module allowed to sign. In MODE=live it is also the only module that reads
 * TREASURY_PRIVATE_KEY (see adapters/live/executor.ts, which is only imported from here).
 */
export async function executeBuyback(p: { proposalId: number | null; amountSol: number; slippageBps: number }) {
  requireCap("EXECUTE_BUYBACK");
  const age = ageS() ?? 0;

  // Defence in depth: kill switch + Guardian re-check immediately before signing.
  if (getSettings().treasuryFrozen) return fail(p, age, "treasury frozen by operator");
  const g = evaluate({ type: "BUYBACK", amountSol: p.amountSol, slippageBps: p.slippageBps }, await guardianState());
  if (!g.approved) return fail(p, age, `guardian re-check failed: ${g.reason}`);

  await emit({ type: "ACTION", source: "SYSTEM", message: `executor: buying back ${p.amountSol} SOL (slippage ≤ ${p.slippageBps} bps)${isSim ? " [sim]" : ""}`, data: { proposalId: p.proposalId } });
  try {
    const res = await getAdapters().executor.buyback(p.amountSol, p.slippageBps);
    const [row] = await db
      .insert(actions)
      .values({ type: "BUYBACK", status: "CONFIRMED", amountSol: p.amountSol, tokensOut: res.tokensOut, txSig: res.sig, proofUrl: res.proofUrl, proposalId: p.proposalId, summary: `buyback ${p.amountSol} SOL${res.tokensOut ? ` → ${Math.round(res.tokensOut).toLocaleString()} tokens` : ""}`, ageS: age })
      .returning();
    await emit({ type: "ACTION", source: "SYSTEM", message: `BUYBACK confirmed: ${p.amountSol} SOL → ${res.tokensOut ? Math.round(res.tokensOut).toLocaleString() : "?"} tokens`, data: { actionId: row.id, sig: res.sig, proposalId: p.proposalId }, proofUrl: res.proofUrl });
    markDirty();
    return { ok: true as const, sig: res.sig, proofUrl: res.proofUrl, tokensOut: res.tokensOut, actionId: row.id };
  } catch (e) {
    return fail(p, age, e instanceof Error ? e.message : String(e));
  }
}

async function fail(p: { proposalId: number | null; amountSol: number }, age: number, reason: string) {
  const [row] = await db.insert(actions).values({ type: "BUYBACK", status: "FAILED", amountSol: p.amountSol, proposalId: p.proposalId, summary: `failed: ${reason}`, ageS: age }).returning();
  // no tx exists for a failed buyback — the proof link points at the public failure record
  await db.update(actions).set({ proofUrl: `/proof/action/${row.id}` }).where(eq(actions.id, row.id));
  await emit({ type: "WARNING", source: "SYSTEM", message: `buyback NOT executed: ${reason}`, data: { proposalId: p.proposalId } });
  markDirty();
  return { ok: false as const, reason };
}

/**
 * Vault mode: one feeding. Claims creator fees, then spends at most FEED_SHARE of everything claimed so far on a
 * buyback and locks every token bought. This is a fixed system job: Baby never asks for it, sizes it or times it.
 * The same kill switch and Guardian limits apply as to any other spend. Returns what happened, if anything.
 */
export async function feedVault(): Promise<{ claimedSol: number; fed: null | { sol: number; tokens: number; lockId: number; sig: string; proofUrl: string }; skipped?: string }> {
  const ex = getAdapters().executor;
  if (!ex.claimFees || !ex.lock) return { claimedSol: 0, fed: null, skipped: "feeding is not available on this deployment" };
  const age = ageS();
  if (age === null || age < 0) return { claimedSol: 0, fed: null, skipped: "not launched" };
  if (getSettings().treasuryFrozen) return { claimedSol: 0, fed: null, skipped: "treasury frozen by operator" };

  let claimedSol = 0;
  const claim = await ex.claimFees();
  if (claim) {
    claimedSol = claim.sol;
    await db.insert(feeClaims).values({ ageS: age, sol: claim.sol, txSig: claim.sig, proofUrl: claim.proofUrl });
    await emit({ type: "ACTION", source: "SYSTEM", message: `fueled: +${claim.sol.toFixed(4)} SOL in creator fees`, data: { sig: claim.sig, kind: "fueled" }, proofUrl: claim.proofUrl });
    markDirty();
  }

  const [tot] = (
    await db.execute<{ claimed: number | null; spent: number | null }>(
      sql`select (select sum(sol) from fee_claims)::float8 as claimed, (select sum(sol) from locks)::float8 as spent`,
    )
  ).rows;
  const budget = (tot?.claimed ?? 0) * env.FEED_SHARE - (tot?.spent ?? 0);
  const state = await guardianState();
  const lastSpend = state.spends.reduce((m, s) => Math.max(m, s.ageS), -Infinity);
  if (age - lastSpend < LIMITS.MIN_SECONDS_BETWEEN_BUYBACKS) return { claimedSol, fed: null, skipped: "too soon since the last feeding" };
  const hour = state.spends.filter((s) => s.ageS > age - 3600).reduce((a, s) => a + s.sol, 0);
  const day = state.spends.filter((s) => s.ageS > age - 86400).reduce((a, s) => a + s.sol, 0);
  const room = Math.min(budget, LIMITS.MAX_BUYBACK_SOL_PER_TX, LIMITS.MAX_SPEND_SOL_PER_HOUR - hour, LIMITS.MAX_SPEND_SOL_PER_DAY - day);
  const amountSol = Math.floor(room * 1000) / 1000;
  if (amountSol < 0.05) return { claimedSol, fed: null, skipped: "nothing to feed with inside the limits" };

  // the Guardian has the final word, exactly as for any other spend
  const g = evaluate({ type: "BUYBACK", amountSol, slippageBps: LIMITS.MAX_SLIPPAGE_BPS }, state);
  if (!g.approved) return { claimedSol, fed: null, skipped: `guardian: ${g.reason}` };

  try {
    const buy = await ex.buyback(amountSol, LIMITS.MAX_SLIPPAGE_BPS);
    const tokens = buy.tokensOut ?? 0;
    const [action] = await db
      .insert(actions)
      .values({ type: "BUYBACK", status: "CONFIRMED", amountSol, tokensOut: tokens, txSig: buy.sig, proofUrl: buy.proofUrl, summary: `feeding ${amountSol} SOL → ${Math.round(tokens).toLocaleString()} tokens, locked ${env.LOCK_DAYS} days`, ageS: age })
      .returning();
    if (tokens <= 0) throw new Error("buy returned no tokens; nothing to lock");
    const lk = await ex.lock(tokens, env.LOCK_DAYS);
    const [lock] = await db
      .insert(locks)
      .values({ ageS: age, tokens, sol: amountSol, escrow: lk.escrow, txSig: buy.sig, proofUrl: lk.proofUrl ?? buy.proofUrl, cliffAgeS: age + env.LOCK_DAYS * 86400, actionId: action.id })
      .returning();
    await emit({ type: "ACTION", source: "SYSTEM", message: `fed: ${Math.round(tokens).toLocaleString()} tokens for ${amountSol.toFixed(4)} SOL, locked`, data: { sig: buy.sig, kind: "fed", lockId: lock.id, actionId: action.id }, proofUrl: buy.proofUrl });
    markDirty();
    return { claimedSol, fed: { sol: amountSol, tokens, lockId: lock.id, sig: buy.sig, proofUrl: buy.proofUrl } };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    await emit({ type: "WARNING", source: "SYSTEM", message: `feeding NOT completed: ${reason}` });
    markDirty();
    return { claimedSol, fed: null, skipped: reason };
  }
}
