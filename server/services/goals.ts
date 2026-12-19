import { desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { goals } from "../db/schema";
import type { Goal } from "../../shared/types";
import { GOAL_METRICS } from "./llm";
import { ageS } from "./clock";
import { emit, markDirty } from "./events";
import { requireCap } from "./capabilities";

/**
 * Self-directed goals (SELF_DIRECTED_GOALS). Bounded by construction:
 *  - the metric is one of GOAL_METRICS (learning, people, memory, reflection), never anything financial;
 *  - the increase is clamped to 1–20 and the deadline to one development day;
 *  - goals are records only: nothing reads them to grant permissions, change limits or trigger actions.
 */
export type GoalMetric = (typeof GOAL_METRICS)[number];
export const GOAL_MAX_INCREASE = 20;
export const GOAL_WINDOW_S = 86400;

export async function metricValue(metric: GoalMetric): Promise<number> {
  const q = {
    words_learned: sql`select count(*)::int as n from slang`,
    people_known: sql`select count(*)::int as n from people`,
    memories: sql`select count(*)::int as n from memories`,
    questions_asked: sql`select count(*)::int as n from memories where 'question' = any(tags)`,
    journal_entries: sql`select count(*)::int as n from journal_entries`,
  }[metric];
  const [r] = (await db.execute<{ n: number }>(q)).rows;
  return r?.n ?? 0;
}

export async function goalProgress(g: typeof goals.$inferSelect) {
  const current = await metricValue(g.metric as GoalMetric);
  return { metric: g.metric, baseline: g.baseline, target: g.target, current };
}

export async function createGoal(input: { text: string; why: string; metric: GoalMetric; increase: number }) {
  requireCap("SELF_DIRECTED_GOALS");
  if (!(GOAL_METRICS as readonly string[]).includes(input.metric)) throw new Error(`goal metric ${input.metric} is not allowed`);
  const age = ageS() ?? 0;
  const baseline = await metricValue(input.metric);
  const increase = Math.max(1, Math.min(GOAL_MAX_INCREASE, Math.round(input.increase) || 1));
  const [row] = await db
    .insert(goals)
    .values({ ageS: age, text: input.text.trim().slice(0, 200), why: input.why.trim().slice(0, 300), metric: input.metric, baseline, target: baseline + increase, deadlineAgeS: age + GOAL_WINDOW_S })
    .returning();
  markDirty();
  return row;
}

/** Close goals whose deadline has passed. Returns the goals that changed. */
export async function evaluateGoals(force = false) {
  const age = ageS() ?? 0;
  const active = await db.select().from(goals).where(eq(goals.status, "ACTIVE"));
  const changed = [];
  for (const g of active) {
    if (!force && age < g.deadlineAgeS) continue;
    const current = await metricValue(g.metric as GoalMetric);
    const status = current >= g.target ? "MET" : "MISSED";
    const result = `${g.metric.replace(/_/g, " ")}: ${g.baseline} → ${current} (target ${g.target})`;
    const [row] = await db.update(goals).set({ status, result }).where(eq(goals.id, g.id)).returning();
    await emit({ type: "DEVELOPMENT", source: "SYSTEM", message: `goal ${status === "MET" ? "met" : "missed"}: "${g.text}" · ${result}`, data: { goalId: g.id, status } });
    changed.push(row);
  }
  if (changed.length) markDirty();
  return changed;
}

export async function publicGoals(limit = 5): Promise<Goal[]> {
  const rows = await db.select().from(goals).orderBy(desc(goals.id)).limit(limit);
  return Promise.all(
    rows.map(async (g) => ({
      id: g.id,
      ts: g.ts.toISOString(),
      ageS: g.ageS,
      text: g.text,
      why: g.why,
      metric: g.metric,
      baseline: g.baseline,
      target: g.target,
      current: g.status === "ACTIVE" ? await metricValue(g.metric as GoalMetric) : Number(/→ (\d+)/.exec(g.result ?? "")?.[1] ?? g.baseline),
      deadlineAgeS: g.deadlineAgeS,
      status: g.status,
    })),
  );
}
