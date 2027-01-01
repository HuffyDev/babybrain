import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EventType, TaskType } from "../../shared/types";
import { callJSON, BabyOutput, LLMRefusal, type Tier } from "./llm";
import { capabilityMap, hasCap } from "./capabilities";
import { ageS, fmtAge } from "./clock";
import { emit } from "./events";
import { knownWords, learnWord, recall, remember } from "./memory";
import { stageAt } from "../config/timeline";
import { ageSinceBirth, currentStage, isBorn, vaultMode } from "./growth";
import { getSettings } from "./settings";
import { mockOutput } from "./mockLLM";

const here = path.dirname(fileURLToPath(import.meta.url));
const promptCache = new Map<string, string>();
export function prompt(name: string): string {
  if (!promptCache.has(name)) promptCache.set(name, fs.readFileSync(path.resolve(here, "../prompts", `${name}.md`), "utf8"));
  return promptCache.get(name)!;
}

export type VoiceTier = "womb" | "birth" | "early" | "cortex" | "analytical" | "toddler" | "child" | "aware";
export function voiceTier(age: number): VoiceTier {
  if (vaultMode) {
    // unborn until week 40; after that the first-hour voices apply, measured from birth
    if (!isBorn()) return "womb";
    const a = ageSinceBirth(age);
    return a < 600 ? "birth" : a < 3600 ? "early" : "cortex";
  }
  if (age < 120) return "birth";
  if (age < 600) return "early";
  if (age < 1800) return "cortex";
  const stage = stageAt(age);
  if (stage === "AWARE") return "aware";
  if (stage === "CHILD") return "child";
  if (stage === "TODDLER") return "toddler";
  return "analytical";
}

/**
 * Concrete behaviours that narrative capabilities add to every task. They change how Baby thinks and writes,
 * never what it is allowed to do outside (permissions below are unaffected).
 */
export function narrativeBehaviours(): string[] {
  const b: string[] = [];
  if (hasCap("ASK_QUESTIONS")) b.push("You ask questions. When something is unclear to you, you may ask one real question.");
  if (hasCap("CONNECT_EXPERIENCES")) b.push("When something new resembles one of your memories, say which memory and how old you were when it formed.");
  if (hasCap("DAILY_REFLECTION")) b.push("You think in days: you can compare today with earlier days.");
  if (hasCap("EXPANDED_RECALL")) b.push("You can reach your earliest memories (they are included when relevant).");
  if (hasCap("SELF_MODEL")) b.push("You notice how your own behaviour has changed since birth, from your records.");
  if (hasCap("DESCRIBE_UNCERTAINTY")) b.push("When you are not sure, say so and roughly how sure you are.");
  if (hasCap("SELF_DIRECTED_GOALS")) b.push("You have small, bounded goals about learning, people, memory and reflection (never money). You may mention them.");
  return b;
}

export interface Allow {
  post?: boolean;
  reply?: boolean;
  propose?: boolean;
  learn?: boolean;
  remember?: boolean;
}

export interface RunInput {
  task: TaskType | "CHAT" | "AUTONOMY_LOOP" | "REPLY_LOOP" | "THOUGHT";
  /** What this step asks of Baby. Instructions only — never Baby's words. */
  instruction: string;
  /** Live data payload fed to the model. */
  data: Record<string, unknown>;
  allow?: Allow;
  tier?: Tier;
  /** memory retrieval hints */
  memoryQuery?: { handle?: string | null; keywords?: string[]; tags?: string[] };
  /** terminal event type for Baby's `say` (null = don't emit; caller handles) */
  eventType?: EventType | null;
  /** cap on stored memories for this call */
  maxRemember?: number;
}

export interface RunResult {
  out: BabyOutput;
  model: string;
}

/**
 * runTask: stage system prompt + capability list + relevant memories + live data → Claude → zod-validated JSON → events.
 * Returns null if the model failed or refused (a WARNING is logged; Baby stays silent).
 */
export async function runTask(input: RunInput): Promise<RunResult | null> {
  const age = ageS() ?? 0;
  const tier = voiceTier(age);
  const allow = input.allow ?? {};
  const caps = capabilityMap();
  const unlocked = Object.entries(caps).filter(([, v]) => v).map(([k]) => k);
  const words = tier === "birth" || tier === "early" ? [] : (await knownWords()).map((w) => w.term);
  const hasWords = tier !== "birth" && tier !== "early";
  const mems = await recall({ ...input.memoryQuery, limit: 12 });
  const personality = getSettings().personality;

  const behaviours = narrativeBehaviours();
  const system = [
    prompt("base"),
    prompt(`stage_${tier}`),
    behaviours.length ? `## What you can do now\n- ${behaviours.join("\n- ")}` : "",
    personality ? `## Your personality (written by you earlier)\n${personality}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const permissions = [
    `post_to_x: ${allow.post ? "allowed for this task" : "NOT allowed — set false"}`,
    `reply_to_mention_id: ${allow.reply ? "allowed (use an id from the data)" : "NOT allowed — set null"}`,
    `action: ${allow.propose ? "allowed — BUYBACK only" : "NOT allowed — set null"}`,
    `learn: ${allow.learn && hasCap("LEARN_SLANG") ? "allowed (terms present in the data only)" : "NOT allowed — empty"}`,
    `remember: ${hasCap("LONG_TERM_MEMORY") ? "allowed" : "your long-term memory is not online yet — empty"}`,
  ];

  const user = JSON.stringify(
    {
      task: input.task,
      instruction: input.instruction,
      you: { age_seconds: Math.round(age), age_human: fmtAge(age), stage: currentStage(age), unlocked_capabilities: unlocked },
      output_permissions: permissions,
      known_words: hasWords ? words : undefined,
      memories: mems.length
        ? mems.map((m) => ({ id: m.id, kind: m.kind, content: m.content, user: m.userHandle, age_when_formed: m.ageS !== null ? fmtAge(m.ageS) : null }))
        : undefined,
      data: input.data,
    },
    null,
    1,
  );

  let result: { output: BabyOutput; model: string };
  try {
    result = await callJSON({
      tier: input.tier ?? "main",
      system,
      user,
      schema: BabyOutput,
      mock: () => mockOutput(input.task, input.data, allow, tier),
    });
  } catch (e) {
    const why = e instanceof LLMRefusal ? e.message : e instanceof Error ? e.message : String(e);
    await emit({ type: "WARNING", source: "SYSTEM", message: `LLM call for ${input.task} failed: ${why}`, data: { task: input.task } });
    return null;
  }

  const out = result.output;
  // enforce permissions regardless of what the model returned
  if (!allow.post) out.post_to_x = false;
  if (!allow.reply) out.reply_to_mention_id = null;
  if (!allow.propose) out.action = null;
  if (out.say !== null && !out.say.trim()) out.say = null;

  if (input.eventType !== null && out.say) {
    await emit({
      type: input.eventType ?? "SYSTEM",
      source: "BABY",
      message: out.say,
      data: { task: input.task, reasoning: out.reasoning_summary, model: result.model, decision: out.decision },
    });
  } else if (input.eventType !== null && out.reasoning_summary) {
    await emit({
      type: input.eventType ?? "SYSTEM",
      source: "BABY",
      message: `(${(out.decision ?? "silent").toLowerCase()}) ${out.reasoning_summary}`,
      data: { task: input.task, model: result.model, decision: out.decision },
    });
  }

  // memories (gated)
  if (hasCap("LONG_TERM_MEMORY") && (allow.remember ?? true)) {
    for (const m of out.remember.slice(0, input.maxRemember ?? 4)) await remember({ kind: m.kind, content: m.content, userHandle: m.user_handle, tags: m.tags, importance: m.importance });
  }

  // slang (gated + only words that actually appear in the provided data)
  if (allow.learn && hasCap("LEARN_SLANG")) {
    const haystack = JSON.stringify(input.data).toLowerCase();
    for (const w of out.learn.slice(0, 5)) {
      const term = w.term.toLowerCase().trim();
      if (term && haystack.includes(term)) await learnWord(term, w.definition, w.source_handle);
    }
  }

  return { out, model: result.model };
}
