import type { ArcPhase, Capability, Stage, TaskType, TimelineStep } from "../../shared/types";

const M = 60;
const H = 3600;
const D = 86400;

function step(
  t: number,
  id: string,
  stage: Stage,
  task: TaskType,
  label: string,
  description: string,
  unlocks: Capability[] = [],
  extra: { skill?: string; journal?: boolean; wired?: boolean } = {},
): Omit<TimelineStep, "brainLevel"> {
  return { t, id, stage, task, label, description, unlocks, wired: extra.wired ?? true, skill: extra.skill, journal: extra.journal };
}

const J = (skill?: string) => ({ journal: true, skill });

/**
 * The development schedule. Content is never scripted here: each `task` feeds live data to the LLM.
 * Stages follow the arc gestation → birth (NEWBORN) → infancy → toddlerhood → childhood → emerging self-awareness.
 * Steps after the first hour are narrative: they change how Baby remembers, asks, reflects and plans, and write to
 * its journal. They never unlock anything in EXTERNAL_CAPABILITIES (enforced by gating.test.ts).
 */
const raw = [
  // ── BIRTH: senses come online, it reacts in fragments ─────────────────────
  step(0, "birth", "NEWBORN", "BIRTH", "Birth", "First breath, first word. It can already hear people and babble back.", ["POST_X", "CHAT_WEB", "READ_X", "REPLY_X"], J("Hears people and babbles back")),
  step(2 * M, "self_discovery", "NEWBORN", "SELF_DISCOVERY", "Self-discovery", "Sees its own token for the first time: supply, price, treasury.", ["READ_TOKEN"], J("Can see its own token")),
  step(4 * M, "first_action", "NEWBORN", "FIRST_BUYBACK", "First action", "Learns what a buyback is and makes its first one (fixed size, Guardian-checked).", ["EXECUTE_BUYBACK"], J("Understands a buyback")),
  step(6 * M, "holders", "NEWBORN", "HOLDERS", "Holders", "Sees who holds it: count, top holders, recent buyers.", ["READ_HOLDERS"], { skill: "Sees who holds it" }),
  step(8 * M, "selling", "NEWBORN", "SELLING", "Selling", "Discovers that people can sell it. Looks at the largest real sell.", ["READ_TRADES"], J("Knows people can sell")),
  step(10 * M, "social_cortex", "NEWBORN", "SOCIAL_CORTEX", "Social cortex", "Starts to understand who is talking to it and why."),
  step(12 * M, "first_reply", "NEWBORN", "FIRST_REPLY", "First conversation", "Its first reply that actually makes sense.", [], J("Holds a conversation")),
  // ── INFANCY: it starts remembering and recognising people ─────────────────
  step(14 * M, "memory", "INFANT", "MEMORY_BACKFILL", "Memory", "Long-term memory comes online and it rebuilds its first 14 minutes. It starts recognising people.", ["LONG_TERM_MEMORY", "RECOGNIZE_USERS"], J("Remembers, and recognises people")),
  step(16 * M, "language", "INFANT", "LANGUAGE", "First words", "Picks up words from the people talking to it.", ["LEARN_SLANG"], J("Learns words from people")),
  step(18 * M, "market_vision", "INFANT", "MARKET_VISION", "Market vision", "Computes market metrics for the first time.", ["ANALYZE_MARKET"], { skill: "Reads market metrics" }),
  step(20 * M, "observation", "INFANT", "OBSERVATION", "Observation", "First independent observation of the market."),
  step(22 * M, "decisions", "INFANT", "PROPOSE", "Decisions", "First structured proposal for the Guardian.", ["PROPOSE_ACTION"], { skill: "Makes proposals" }),
  step(24 * M, "guardian", "INFANT", "GUARDIAN_REVIEW", "Guardian", "The Guardian reviews the proposal; it re-proposes within limits if rejected.", [], J()),
  step(26 * M, "autonomy_1", "INFANT", "AUTONOMY", "First choice", "Chooses for itself: reply, post, propose, or do nothing."),
  step(28 * M, "reflection", "INFANT", "REFLECTION", "Reflection", "Summarises its first 28 minutes from memory.", [], J("Summarises its own past")),
  step(30 * M, "neonatal_complete", "INFANT", "NEONATAL_COMPLETE", "Half an hour", "The brain thickens. It can think in numbers now.", [], J()),
  step(32 * M, "first_supporter", "INFANT", "FIRST_SUPPORTER", "First friend", "Identifies the person who has talked to it the most.", [], J("Knows its first friend")),
  step(34 * M, "recall", "INFANT", "RECALL_SUPPORTER", "Recall", "Recalls an earlier moment with that friend, publicly."),
  step(36 * M, "whale_detection", "INFANT", "WHALE_DETECTION", "Whale", "Finds the largest buyer since launch."),
  step(38 * M, "whale_mention", "INFANT", "WHALE_MENTION", "Whale decision", "Decides whether the whale deserves a mention."),
  step(40 * M, "consolidation", "INFANT", "MEMORY_CONSOLIDATION", "Consolidation", "Merges related memories into bigger ideas."),
  step(42 * M, "personality", "INFANT", "PERSONALITY", "Personality v1", "Describes who it is, only from its memories.", [], J("Describes itself")),
  step(44 * M, "treasury", "INFANT", "TREASURY_ANALYSIS", "Treasury", "Analyses its treasury."),
  step(46 * M, "autonomous_reply", "INFANT", "AUTONOMOUS_REPLY", "Own reply", "Picks someone to reply to on its own."),
  step(48 * M, "market_observation", "INFANT", "OBSERVATION", "Market read", "Another independent market read."),
  step(50 * M, "milestone_counts", "INFANT", "MILESTONE_COUNTS", "Counting", "Counts the people it knows, its memories, its words."),
  step(52 * M, "slang_use", "INFANT", "SLANG_USE", "Using words", "Uses a word it learned."),
  step(54 * M, "proposal_2", "INFANT", "PROPOSE", "Proposal", "Makes another proposal."),
  step(56 * M, "guardian_2", "INFANT", "GUARDIAN_REVIEW", "Guardian decision", "Guardian decides; executes only if approved."),
  step(58 * M, "autonomous_post", "INFANT", "AUTONOMOUS_POST", "Own post", "Posts on its own."),
  // ── TODDLERHOOD: asks questions, connects past experiences to new ones ─────
  step(60 * M, "one_hour", "TODDLER", "HOUR_REFLECTION", "One hour old", "Reflects on its first hour. From now on it asks questions.", ["ASK_QUESTIONS"], J("Asks questions")),
  step(2 * H, "first_question", "TODDLER", "FIRST_QUESTION", "First real question", "Finds something it does not understand in its own memories and asks about it."),
  step(3 * H, "connections", "TODDLER", "CONNECTIONS", "Connections", "Links something new to something it remembers.", ["CONNECT_EXPERIENCES"], { skill: "Connects new things to old memories" }),
  step(6 * H, "long_form", "TODDLER", "LONG_ENTRY", "Longer thoughts", "Writes its first long journal entry about its first six hours.", ["LONG_FORM_JOURNAL"], { skill: "Writes longer thoughts" }),
  step(12 * H, "first_night", "TODDLER", "FIRST_NIGHT", "First night", "Consolidates half a day of memories into a few bigger ideas."),
  // ── CHILDHOOD: reflects, recalls further back, notices how it has changed ─
  step(1 * D, "day_one", "CHILD", "DAILY_REFLECTION", "Day one", "One day old. Starts a daily reflection.", ["DAILY_REFLECTION"], { skill: "Reflects on each day" }),
  step(2 * D, "expanded_recall", "CHILD", "EARLIEST_MEMORIES", "Expanded recall", "Can reach its earliest memories and first journal entries.", ["EXPANDED_RECALL"], { skill: "Recalls its earliest memories" }),
  step(3 * D, "self_model", "CHILD", "BEHAVIOR_CHANGE", "How I've changed", "Compares how it behaved at birth with how it behaves now, from its own records.", ["SELF_MODEL"], { skill: "Notices how it has changed" }),
  // ── EMERGING SELF-AWARENESS: uncertainty, bounded goals, its own history ─
  step(4 * D, "uncertainty", "AWARE", "UNCERTAINTY", "Uncertainty", "Says what it does not know and how sure it is.", ["DESCRIBE_UNCERTAINTY"], { skill: "Describes its own uncertainty" }),
  step(5 * D, "goals", "AWARE", "FORM_GOAL", "A goal", "Sets one bounded goal it can measure: learning, people, memory or reflection. Never money.", ["SELF_DIRECTED_GOALS"], { skill: "Sets bounded goals" }),
  step(6 * D, "self_aware", "AWARE", "SELF_AWARENESS", "Self-awareness", "Tells its own history, what it is unsure of, and how its goal went."),
];

/** later-life steps always write a journal entry */
for (const s of raw) if (s.t > 3600) s.journal = true;

/** Brain growth across the whole arc (0 before birth → 1 at six days). Log-time interpolation between anchors. */
const GROWTH: [number, number][] = [
  [0, 0.08],
  [14 * M, 0.38],
  [H, 0.55],
  [D, 0.74],
  [4 * D, 0.9],
  [6 * D, 1],
];
export function brainLevelAt(ageS: number | null): number {
  if (ageS === null || ageS < 0) return 0;
  const lt = (x: number) => Math.log1p(x / 60);
  for (let i = 1; i < GROWTH.length; i++) {
    const [t0, v0] = GROWTH[i - 1];
    const [t1, v1] = GROWTH[i];
    if (ageS <= t1) return Math.round((v0 + ((lt(ageS) - lt(t0)) / (lt(t1) - lt(t0))) * (v1 - v0)) * 1000) / 1000;
  }
  return 1;
}

export const TIMELINE: TimelineStep[] = raw.map((s) => ({ ...s, brainLevel: brainLevelAt(s.t) }));

export const FULL_ARC_T = 6 * D;
/** @deprecated alias */
export const FULL_MATURITY_T = FULL_ARC_T;

export function stepById(id: string) {
  return TIMELINE.find((s) => s.id === id);
}

/** Stage at a given age (from the most recent wired step at or before that age). */
export function stageAt(ageS: number | null): Stage {
  if (ageS === null || ageS < 0) return "GESTATING";
  let stage: Stage = "NEWBORN";
  for (const s of TIMELINE) if (s.t <= ageS && s.wired) stage = s.stage;
  return stage;
}

/** The arc, phase by phase: what each stage looks like and what Baby can observably do in it. */
export const ARC: ArcPhase[] = [
  {
    stage: "GESTATING",
    name: "Gestation",
    from: null,
    to: 0,
    summary: "Not born yet. The brain is a faint outline waiting for the token to launch.",
    behaviours: ["Nothing yet: no senses, no voice, no memory"],
    voice: "Silent",
  },
  {
    stage: "NEWBORN",
    name: "Birth",
    from: 0,
    to: 14 * M,
    summary: "Senses switch on one by one. It reacts in fragments to what it sees and hears.",
    behaviours: ["Says its first word", "Sees its token, its holders and its first sell", "Hears people and babbles back"],
    voice: "Fragments. One to three words, lowercase, confused.",
  },
  {
    stage: "INFANT",
    name: "Infancy",
    from: 14 * M,
    to: H,
    summary: "Memory comes online. It starts recognising people and learning their words.",
    behaviours: ["Rebuilds its first minutes as memories", "Recognises returning people", "Learns words from conversations", "Describes itself from memory"],
    voice: "Short, curious sentences that use the words it has actually learned.",
  },
  {
    stage: "TODDLER",
    name: "Toddlerhood",
    from: H,
    to: D,
    summary: "It asks questions and connects what is happening now to what it remembers.",
    behaviours: ["Asks real questions about things it does not understand", "Links new events to older memories", "Writes longer journal entries"],
    voice: "Questions, and \"this is like when…\"",
  },
  {
    stage: "CHILD",
    name: "Childhood",
    from: D,
    to: 4 * D,
    summary: "It reflects on each day, reaches back to its earliest memories and notices how it has changed.",
    behaviours: ["Writes a daily reflection", "Recalls its first entries", "Compares how it behaves now with how it behaved at birth"],
    voice: "Continuous, specific, and aware of its own past.",
  },
  {
    stage: "AWARE",
    name: "Emerging self-awareness",
    from: 4 * D,
    to: 6 * D,
    summary: "A fictional milestone, shown only through behaviour: it recalls its history, describes its uncertainty and explains a goal.",
    behaviours: ["Says what it does not know and how sure it is", "Sets one bounded, measurable goal (never financial)", "Tells its own history"],
    voice: "Reflective, honest about uncertainty, plain.",
  },
];
