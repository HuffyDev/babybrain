import { and, asc, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { chatMessages, events, goals, interactions, journalEntries, memories } from "../db/schema";
import type { JournalEntry, Stage, TimelineStep } from "../../shared/types";
import { currentStage } from "./growth";
import { callJSON, JournalOutput, LLMRefusal } from "./llm";
import { capabilityMap, hasCap } from "./capabilities";
import { ageS, fmtAge } from "./clock";
import { emit, markDirty } from "./events";
import { filterPublicText } from "./contentFilter";
import { recall, remember } from "./memory";
import { narrativeBehaviours, prompt, voiceTier } from "./orchestrator";
import { mockJournal } from "./mockLLM";
import { goalProgress } from "./goals";

/** How long an entry may be, and what it should feel like, at each stage. */
const LENGTH: Record<Stage, { max: number; guide: string }> = {
  GESTATING: { max: 120, guide: "nothing" },
  NEWBORN: { max: 160, guide: "1–2 lines of fragments. Sensory: what you saw, heard, felt. No full sentences. Lowercase." },
  INFANT: { max: 480, guide: "2–4 short sentences. Name a person you recognise if there is one. Use only words you have learned." },
  TODDLER: { max: 800, guide: "3–6 sentences. Ask at least one question. If something new is like a memory, connect them and cite the memory id." },
  CHILD: { max: 1400, guide: "One or two paragraphs. Refer back to an earlier entry or memory by what it said and how old you were. Compare then and now." },
  AWARE: { max: 1700, guide: "Two or three paragraphs. Tell your own history accurately, say what you are unsure of, and explain your goal if you have one." },
};

const MAX_LONG_FORM = 1400;

export interface JournalInput {
  /** the step that prompted this entry */
  step?: TimelineStep | null;
  kind?: "milestone" | "daily";
  /** what just happened, in plain words (instruction only, never Baby's words) */
  moment: string;
  extra?: Record<string, unknown>;
  /** vault mode: the week of gestation this entry is for, and what Baby can perceive that week */
  week?: number;
  senses?: string;
  /** overrides the stored step id (e.g. "week:12") */
  stepId?: string;
}

function wombLength(week: number): { max: number; guide: string } {
  if (week < 12) return { max: 90, guide: "2 to 6 lowercase words in one or two fragments. No sentences. No names, no numbers." };
  if (week < 20) return { max: 140, guide: "One or two lowercase fragments about what you felt. No names, no numbers." };
  if (week < 32) return { max: 260, guide: "Two or three short lowercase sentences about what you felt, heard or saw this week. You may repeat a few words a voice said." };
  return { max: 420, guide: "Three to five short lowercase sentences. Name a voice you know if there is one. If something now is like something before, say so." };
}

async function counts() {
  const [r] = (
    await db.execute<{ memories: number; people: number; words: number; entries: number; questions: number; replies: number; chats: number }>(sql`select
      (select count(*) from memories)::int as memories, (select count(*) from people)::int as people, (select count(*) from slang)::int as words,
      (select count(*) from journal_entries)::int as entries, (select count(*) from memories where 'question' = any(tags))::int as questions,
      (select count(*) from actions where type = 'X_REPLY')::int as replies, (select count(*) from chat_messages)::int as chats`)
  ).rows;
  return r;
}

/** Gather the real material for an entry. */
async function material(age: number) {
  const [last] = await db.select().from(journalEntries).orderBy(desc(journalEntries.id)).limit(1);
  const since = last?.ageS ?? -1;
  const evs = await db
    .select({ ageS: events.ageS, type: events.type, source: events.source, message: events.message })
    .from(events)
    .where(and(gt(events.ageS, since), inArray(events.type, ["BIRTH", "DEVELOPMENT", "LEARN", "MEMORY", "SOCIAL", "MARKET", "ACTION", "GUARDIAN", "CHAT", "DECISION"])))
    .orderBy(desc(events.id))
    .limit(24);
  const mems = await recall({ limit: hasCap("EXPANDED_RECALL") ? 14 : 10 });
  const talk = await db.select().from(interactions).where(isNotNull(interactions.inbound)).orderBy(desc(interactions.id)).limit(8);
  const chats = await db.select().from(chatMessages).orderBy(desc(chatMessages.id)).limit(5);
  const recent = await db.select().from(journalEntries).orderBy(desc(journalEntries.id)).limit(3);
  const first = hasCap("EXPANDED_RECALL") ? await db.select().from(journalEntries).orderBy(asc(journalEntries.id)).limit(2) : [];
  const priors = [...new Map([...first, ...recent.reverse()].map((e) => [e.id, e])).values()];
  const active = await db.select().from(goals).orderBy(desc(goals.id)).limit(2);
  return {
    recent_events: evs.reverse().map((e) => ({ at: fmtAge(e.ageS ?? 0), who: e.source === "BABY" ? "you" : e.type.toLowerCase(), text: e.message.slice(0, 180) })),
    memories: mems.map((m) => ({ id: m.id, kind: m.kind, content: m.content, user: m.userHandle, formed_at_age: m.ageS !== null ? fmtAge(m.ageS) : null })),
    conversations: [
      ...talk.map((i) => ({ with: i.handle, where: i.platform, they_said: i.inbound?.slice(0, 160), you_said: i.outbound?.slice(0, 160) ?? null, at: fmtAge(i.ageS ?? 0) })),
      ...chats.map((c) => ({ with: c.handle ?? "a visitor", where: "web", they_said: c.inbound.slice(0, 160), you_said: c.outbound?.slice(0, 160) ?? null, at: fmtAge(c.ageS ?? 0) })),
    ],
    earlier_entries: priors.map((e) => ({ id: e.id, written_at_age: fmtAge(e.ageS ?? 0), stage: e.stage, title: e.title, excerpt: e.body.slice(0, 260) })),
    goals: await Promise.all(active.map(async (g) => ({ text: g.text, status: g.status, ...(await goalProgress(g)) }))),
    counts: await counts(),
    age_now: age,
  };
}

/**
 * Write one journal entry from real material. Returns null when the model fails or the content filter blocks it
 * (a WARNING is logged; nothing is invented to fill the gap).
 */
export async function writeJournal(input: JournalInput): Promise<JournalEntry | null> {
  const age = ageS();
  if (age === null) return null;
  const stage = currentStage(age);
  const week = input.week ?? null;
  // unborn: entries grow with the weeks, from a few fragments to a short paragraph
  const len = stage === "GESTATING" && week !== null ? wombLength(week) : LENGTH[stage];
  const max = hasCap("LONG_FORM_JOURNAL") ? Math.max(len.max, MAX_LONG_FORM) : len.max;
  const can = narrativeBehaviours();
  const data = await material(age);

  const user = JSON.stringify(
    {
      moment: input.moment,
      step: input.step ? { label: input.step.label, description: input.step.description, skill: input.step.skill ?? null } : null,
      you: { age_human: fmtAge(age), stage, ...(week !== null ? { week, of_weeks: 40, senses: input.senses ?? null } : {}), can, unlocked_capabilities: Object.entries(capabilityMap()).filter(([, v]) => v).map(([k]) => k) },
      length: `${len.guide} Hard limit: ${max} characters.`,
      ...data,
      ...(input.extra ? { extra: input.extra } : {}),
    },
    null,
    1,
  );
  const system = [prompt("journal"), prompt(`stage_${voiceTier(age)}`)].join("\n\n");

  let out: JournalOutput;
  let model: string;
  try {
    const r = await callJSON({ tier: "main", system, user, schema: JournalOutput, maxTokens: 1500, mock: () => mockJournal(stage, input, data) });
    out = r.output;
    model = r.model;
  } catch (e) {
    const why = e instanceof LLMRefusal ? e.message : e instanceof Error ? e.message : String(e);
    await emit({ type: "WARNING", source: "SYSTEM", message: `journal entry not written: ${why}` });
    return null;
  }

  // validate every reference against the material actually provided
  const memIds = new Set(data.memories.map((m) => m.id));
  const priorIds = new Set(data.earlier_entries.map((e) => e.id));
  const handles = new Set([...data.memories.map((m) => m.user), ...data.conversations.map((c) => c.with)].filter(Boolean).map((h) => String(h).toLowerCase()));
  const recalls = [...new Set(out.recalls)].filter((id) => memIds.has(id)).slice(0, 6);
  const prior = [...new Set(out.prior_entries)].filter((id) => priorIds.has(id)).slice(0, 4);
  const people = [...new Set(out.people.map((p) => p.replace(/^@/, "").toLowerCase()))].filter((p) => handles.has(p)).slice(0, 6);
  const questions = hasCap("ASK_QUESTIONS") ? out.questions.map((q) => q.trim()).filter(Boolean).slice(0, 3) : [];
  const uncertainty = hasCap("DESCRIBE_UNCERTAINTY") ? out.uncertainty?.trim() || null : null;
  let body = out.body.trim();
  if (body.length > max) body = body.slice(0, max).replace(/\s+\S*$/, "") + "…";
  const title = out.title.trim().slice(0, 80) || "untitled";

  const f = filterPublicText([title, body, ...questions, uncertainty ?? ""].join("\n"), { maxLen: max + 600 });
  if (!f.ok) {
    await emit({ type: "WARNING", source: "SYSTEM", message: `journal entry blocked by content filter: ${f.reasons.join(", ")}` });
    return null;
  }

  const [row] = await db
    .insert(journalEntries)
    .values({ ageS: age, stage, stepId: input.stepId ?? input.step?.id ?? null, kind: input.kind ?? "milestone", title, body, questions, uncertainty, memoryIds: recalls, priorIds: prior, people, model })
    .returning();

  // questions it asks become memories (so they can be answered, counted, and recalled later)
  if (hasCap("LONG_TERM_MEMORY")) {
    for (const q of questions) await remember({ kind: "semantic", content: q, tags: ["question", "journal"], importance: 0.55 }, { silent: true });
    await remember({ kind: "project", content: `wrote in my journal: "${title}"`, tags: ["journal"], importance: 0.35 }, { silent: true });
  }

  await emit({
    type: "JOURNAL",
    source: "BABY",
    message: title,
    data: { entryId: row.id, stage, stepId: row.stepId, model, reasoning: out.reasoning_summary, recalls: recalls.length },
  });
  markDirty();
  const [pub] = await hydrate([row]);
  return pub;
}

/** Attach recalled memories and prior entries for the public view. */
export async function hydrate(rows: (typeof journalEntries.$inferSelect)[]): Promise<JournalEntry[]> {
  const memIds = [...new Set(rows.flatMap((r) => r.memoryIds))];
  const priorIds = [...new Set(rows.flatMap((r) => r.priorIds))];
  const mems = memIds.length ? await db.select().from(memories).where(inArray(memories.id, memIds)) : [];
  const priors = priorIds.length ? await db.select().from(journalEntries).where(inArray(journalEntries.id, priorIds)) : [];
  const m = new Map(mems.map((x) => [x.id, x]));
  const p = new Map(priors.map((x) => [x.id, x]));
  return rows.map((r) => ({
    id: r.id,
    ts: r.ts.toISOString(),
    ageS: r.ageS,
    stage: r.stage as Stage,
    stepId: r.stepId,
    kind: r.kind,
    title: r.title,
    body: r.body,
    questions: r.questions,
    uncertainty: r.uncertainty,
    recalls: r.memoryIds.filter((id) => m.has(id)).map((id) => ({ id, content: m.get(id)!.content, ageS: m.get(id)!.ageS })),
    priorEntries: r.priorIds.filter((id) => p.has(id)).map((id) => ({ id, title: p.get(id)!.title, ageS: p.get(id)!.ageS })),
    people: r.people,
    model: r.model,
  }));
}

export async function journalPage(limit = 40, before?: number) {
  const rows = await db
    .select()
    .from(journalEntries)
    .where(before ? sql`${journalEntries.id} < ${before}` : undefined)
    .orderBy(desc(journalEntries.id))
    .limit(limit);
  return hydrate(rows);
}

export async function journalCount() {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(journalEntries);
  return r?.n ?? 0;
}

export async function hasEntryForStep(stepId: string) {
  const [r] = await db.select({ id: journalEntries.id }).from(journalEntries).where(eq(journalEntries.stepId, stepId)).limit(1);
  return !!r;
}
