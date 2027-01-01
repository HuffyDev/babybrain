// Types shared between server and client. Keep this file dependency-free.

export const CAPABILITIES = [
  "READ_TOKEN",
  "READ_HOLDERS",
  "READ_TRADES",
  "READ_X",
  "REPLY_X",
  "POST_X",
  "LONG_TERM_MEMORY",
  "ANALYZE_MARKET",
  "PROPOSE_ACTION",
  "EXECUTE_BUYBACK",
  "CHAT_WEB",
  "LEARN_SLANG",
  "RECOGNIZE_USERS",
  // Narrative capabilities (hour 1 → day 6). These change how Baby thinks, remembers and writes.
  // They NEVER grant financial authority or external actions: see FINANCIAL_CAPABILITIES and gating.test.ts.
  "ASK_QUESTIONS",
  "CONNECT_EXPERIENCES",
  "LONG_FORM_JOURNAL",
  "DAILY_REFLECTION",
  "EXPANDED_RECALL",
  "SELF_MODEL",
  "DESCRIBE_UNCERTAINTY",
  "SELF_DIRECTED_GOALS",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** Capabilities that touch the treasury or the outside world. Only first-hour steps may unlock these. */
export const EXTERNAL_CAPABILITIES: readonly Capability[] = ["EXECUTE_BUYBACK", "PROPOSE_ACTION", "POST_X", "REPLY_X"];
export const NARRATIVE_CAPABILITIES: readonly Capability[] = [
  "ASK_QUESTIONS",
  "CONNECT_EXPERIENCES",
  "LONG_FORM_JOURNAL",
  "DAILY_REFLECTION",
  "EXPANDED_RECALL",
  "SELF_MODEL",
  "DESCRIBE_UNCERTAINTY",
  "SELF_DIRECTED_GOALS",
];

export const SOURCES = ["BABY", "SYSTEM", "GUARDIAN", "HUMAN"] as const;
export type Source = (typeof SOURCES)[number];

export const EVENT_TYPES = [
  "BIRTH",
  "SYSTEM",
  "LEARN",
  "MEMORY",
  "SOCIAL",
  "MARKET",
  "DECISION",
  "GUARDIAN",
  "ACTION",
  "DEVELOPMENT",
  "WARNING",
  "CHAT",
  "JOURNAL",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** The arc: gestation → birth → infancy → toddlerhood → childhood → emerging self-awareness. */
export const STAGES = ["GESTATING", "NEWBORN", "INFANT", "TODDLER", "CHILD", "AWARE"] as const;
export type Stage = (typeof STAGES)[number];

export const TASK_TYPES = [
  "BIRTH",
  "SELF_DISCOVERY",
  "FIRST_BUYBACK",
  "HOLDERS",
  "SELLING",
  "SOCIAL_CORTEX",
  "FIRST_REPLY",
  "MEMORY_BACKFILL",
  "LANGUAGE",
  "MARKET_VISION",
  "OBSERVATION",
  "PROPOSE",
  "GUARDIAN_REVIEW",
  "AUTONOMY",
  "REFLECTION",
  "NEONATAL_COMPLETE",
  "FIRST_SUPPORTER",
  "RECALL_SUPPORTER",
  "WHALE_DETECTION",
  "WHALE_MENTION",
  "MEMORY_CONSOLIDATION",
  "PERSONALITY",
  "TREASURY_ANALYSIS",
  "AUTONOMOUS_REPLY",
  "MILESTONE_COUNTS",
  "SLANG_USE",
  "AUTONOMOUS_POST",
  "HOUR_REFLECTION",
  // later life (narrative; journal + memory only, no external actions)
  "FIRST_QUESTION",
  "CONNECTIONS",
  "LONG_ENTRY",
  "FIRST_NIGHT",
  "DAILY_REFLECTION",
  "EARLIEST_MEMORIES",
  "BEHAVIOR_CHANGE",
  "UNCERTAINTY",
  "FORM_GOAL",
  "SELF_AWARENESS",
  "NONE",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export interface TimelineStep {
  /** seconds after launch */
  t: number;
  id: string;
  stage: Stage;
  unlocks: Capability[];
  task: TaskType;
  /** 0–1, drives the visual */
  brainLevel: number;
  label: string;
  /** short description for the site */
  description: string;
  wired: boolean;
  /** plain-language thing Baby can do after this step ("Remembers people"), shown as "learned" */
  skill?: string;
  /** write a journal entry after the step's task */
  journal?: boolean;
}

export interface ArcPhase {
  stage: Stage;
  name: string;
  /** development seconds; null = before launch */
  from: number | null;
  to: number | null;
  summary: string;
  /** observable behaviours in this phase */
  behaviours: string[];
  voice: string;
}

export interface JournalEntry {
  id: number;
  ts: string;
  ageS: number | null;
  stage: Stage;
  stepId: string | null;
  kind: string;
  title: string;
  body: string;
  questions: string[];
  uncertainty: string | null;
  /** memories it drew on, with when they were formed */
  recalls: { id: number; content: string; ageS: number | null }[];
  /** earlier entries it referred back to */
  priorEntries: { id: number; title: string; ageS: number | null }[];
  people: string[];
  model: string;
}

export interface Goal {
  id: number;
  ts: string;
  ageS: number | null;
  text: string;
  why: string;
  metric: string;
  baseline: number;
  target: number;
  current: number;
  deadlineAgeS: number;
  status: string;
}

export interface PublicEvent {
  id: number;
  ts: string;
  ageS: number | null;
  type: EventType;
  source: Source;
  message: string;
  data: Record<string, unknown> | null;
  proofUrl: string | null;
}

export interface PublicAction {
  id: number;
  ts: string;
  type: string;
  status: string;
  amountSol: number | null;
  txSig: string | null;
  xUrl: string | null;
  proofUrl: string | null;
  proposalId: number | null;
  summary: string | null;
}

export interface PublicProposal {
  id: number;
  ts: string;
  type: string;
  amount: number;
  reasons: string[];
  confidence: number;
  status: string;
  guardianResult: string | null;
  guardianReason: string | null;
  maxAllowed: number | null;
}

export interface PublicMemory {
  id: number;
  ts: string;
  ageS: number | null;
  kind: string;
  content: string;
  userHandle: string | null;
  tags: string[];
  importance: number;
}

export interface PublicPerson {
  handle: string;
  platform: string;
  firstSeenAgeS: number;
  interactions: number;
  lastSeen: string;
  relationshipSummary: string | null;
}

export interface Vitals {
  priceUsd: number | null;
  mcapUsd: number | null;
  liquidityUsd: number | null;
  holders: number | null;
  treasurySol: number | null;
  mentions: number;
  memories: number;
  wordsLearned: number;
  peopleKnown: number;
}

export interface DevBar {
  key: string;
  label: string;
  value: number; // 0–1
  detail: string;
}

export interface AnatomyPart {
  key: string;
  label: string;
  active: boolean;
  /** some but not all capabilities unlocked */
  partial: boolean;
  capabilities: Capability[];
  /** seconds after launch when it becomes active (null = no scheduled unlock) */
  unlockAt: number | null;
}

/** One of the 40 weeks of gestation (vault mode). */
export interface GestationWeek {
  week: number;
  form: string;
  formIndex: number;
  stage: 1 | 2;
  /** scan note: a plain description of the brain that week */
  note: string;
  /** what Baby gains that week, if anything */
  gain: string | null;
  unlocks: Capability[];
}

export interface VaultLock {
  id: number;
  ts: string;
  tokens: number;
  sol: number;
  escrow: string;
  proofUrl: string | null;
  /** when the lock opens (real time; estimated from the development clock in sim) */
  opensAt: string | null;
  active: boolean;
}

export interface VaultEvent {
  kind: "fed" | "fueled";
  ts: string;
  sol: number;
  tokens: number | null;
  sig: string | null;
  proofUrl: string | null;
}

/** Everything the vault view needs. All amounts come from recorded transactions. */
export interface VaultState {
  enabled: boolean;
  weekPct: number;
  totalWeeks: number;
  /** current week: floor(active locked % / weekPct), capped at totalWeeks */
  week: number;
  /** highest week ever reached */
  maxWeek: number;
  born: boolean;
  bornAt: string | null;
  supply: number;
  feesClaimedSol: number;
  spentSol: number;
  boughtTokens: number;
  feedings: number;
  lockedTokens: number;
  lockedPct: number;
  /** locked % needed for the next week (null at full term) */
  nextPct: number | null;
  nextOpensAt: string | null;
  lastFedAt: string | null;
  lockDays: number;
  feedShare: number;
  wallet: string | null;
  limits: { maxPerFeedingSol: number; maxPerHourSol: number; maxPerDaySol: number; minSecondsBetween: number };
  locks: VaultLock[];
  history: VaultEvent[];
  weeks: (GestationWeek & { pct: number; reachedAt: string | null; proofUrl: string | null; journalId: number | null })[];
  /** false when this deployment cannot feed (e.g. live locking not wired) */
  feedingAvailable: boolean;
}

export interface PublicState {
  vault: VaultState;
  mode: "sim" | "live";
  /** nominal sim speed (linear profile); see `clock` for the actual mapping */
  simSpeed: number;
  clock: import("./clock").ClockProfile;
  arc: ArcPhase[];
  journal: JournalEntry[];
  journalTotal: number;
  goals: Goal[];
  questions: { id: number; text: string; ageS: number | null }[];
  serverNow: string;
  launchAt: string | null;
  /** age in (sim-)seconds at serverNow; null before launch */
  ageS: number | null;
  stage: Stage;
  brainLevel: number;
  timeline: (TimelineStep & { fired: boolean; skipped: boolean })[];
  capabilities: Record<Capability, boolean>;
  bars: DevBar[];
  anatomy: AnatomyPart[];
  vitals: Vitals;
  token: { mint: string | null; name: string | null; symbol: string | null; xHandle: string | null };
  flags: {
    xPaused: boolean;
    chatPaused: boolean;
    treasuryFrozen: boolean;
    autonomyEnabled: boolean;
  };
  actions: PublicAction[];
  proposals: PublicProposal[];
  memories: PublicMemory[];
  people: PublicPerson[];
  slang: { term: string; definition: string; learnedAtAgeS: number; sourceHandle: string | null }[];
}
