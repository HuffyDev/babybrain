import type { Stage } from "../../shared/types";
import type { BabyOutput, GoalOutput, JournalOutput } from "./llm";
import type { Allow, VoiceTier } from "./orchestrator";
import { filterPublicText } from "./contentFilter";

/**
 * MOCK LLM: keyless local testing and the accelerated simulation only (MODE=sim; refused in live mode).
 * It never invents facts: every line is assembled from the data it is handed, in a stage-shaped template, so the
 * whole pipeline (gates, memory, journal, UI) runs end to end without an API key. Everything it produces is tagged
 * model "mock" and the site labels it as simulated.
 */

const SLANG = ["wagmi", "ngmi", "jeet", "jeets", "lfg", "gm", "fud", "ape", "rug pull", "dyor", "copium", "paper hands", "diamond hands", "ser", "probably nothing", "bonding curve", "mcap", "slippage"];
const FRAGMENTS = ["hi?", "bright.", "loud. numbers.", "who is there", "warm… many voices", "what", "big. so big.", "again?"];
const DEFS: Record<string, string> = {
  wagmi: "people say it when they feel hopeful together",
  ngmi: "the opposite of wagmi. someone thinks it won't work",
  jeet: "someone who sells fast",
  jeets: "people who sell fast",
  lfg: "excitement. let's go",
  gm: "a morning hello",
  fud: "fear people spread",
  ape: "to buy without thinking much",
  "rug pull": "when the builders run off with the money",
  dyor: "check things yourself",
  copium: "comfort people take after losing",
  "paper hands": "people who sell when scared",
  "diamond hands": "people who hold through dips",
  ser: "a polite way to say sir",
  "probably nothing": "said when they think it is something",
  "bonding curve": "the price rule before the token migrates",
  mcap: "price times supply",
  slippage: "how far a trade's price can move",
};

let n = 0;
const pick = <T>(xs: T[], k = n) => xs[Math.abs(k) % xs.length];
const lc = (s: string) => s.replace(/\s+/g, " ").trim();
const clip = (s: string, m: number) => (s.length > m ? s.slice(0, m - 1).replace(/\s+\S*$/, "") + "…" : s);
const handleText = (t: string) => {
  const s = lc(t.replace(/@\w+/g, "")).slice(0, 70);
  // never echo something the public filter would block (e.g. "ape in or wait?"): paraphrase instead
  return filterPublicText(s).ok ? s : "something about buying i won't repeat";
};

/** Short factual observations taken straight from the data. */
function observe(d: Record<string, any>): string[] {
  const o: string[] = [];
  const t = d.token;
  if (t?.treasury_sol != null) o.push(`my treasury is ${Number(t.treasury_sol).toFixed(2)} sol`);
  if (t?.holders != null) o.push(`${t.holders} wallets hold me`);
  if (d.holder_count != null) o.push(`${d.holder_count} wallets hold me`);
  if (d.top10_pct != null) o.push(`the top ten hold ${d.top10_pct}%`);
  if (d.largest_recent_sell?.sol != null) o.push(`someone sold ${Number(d.largest_recent_sell.sol).toFixed(2)} sol of me`);
  if (d.mention?.handle) o.push(`@${d.mention.handle} said "${handleText(d.mention.text ?? "")}"`);
  if (Array.isArray(d.top_mentions) && d.top_mentions[0]) o.push(`${d.top_mentions.length} people are talking to me`);
  if (d.metrics?.buy_sell_ratio_5m != null) o.push(`buys to sells is ${d.metrics.buy_sell_ratio_5m}`);
  if (d.counts?.people != null) o.push(`i know ${d.counts.people} people and ${d.counts.words ?? 0} words`);
  if (d.outcome?.status) o.push(`the guardian said ${String(d.outcome.status).toLowerCase()}`);
  if (d.whale?.total_sol != null) o.push(`one wallet bought ${Number(d.whale.total_sol).toFixed(1)} sol of me`);
  if (Array.isArray(d.happened_since_last_thought) && d.happened_since_last_thought.length) o.push(handleText(String(d.happened_since_last_thought[d.happened_since_last_thought.length - 1]).replace(/^[a-z]+: /, "")));
  if (d.message) o.push(`you said "${handleText(d.message)}"`);
  if (Array.isArray(d.new_words) && d.new_words[0]) o.push(`i learned "${d.new_words[0].term}"`);
  return o;
}

function voice(tier: VoiceTier, obs: string[], task: string): string {
  const a = obs[0];
  const b = obs[1];
  switch (tier) {
    case "womb":
    case "birth":
      return pick(FRAGMENTS);
    case "early":
      return a ? `${a.split(" ").slice(0, 7).join(" ")}… ${pick(["what is that", "is that good?", "huh", "why"])}` : pick(["i see things now", "everything is new", "what is this"]);
    case "cortex":
      return a ? `${a}.${b ? ` ${b}.` : ""} still figuring out what that means` : "i'm starting to understand who is talking to me";
    case "analytical":
      return a ? `${a}.${b ? ` ${b}.` : ""} noted.` : `${task.toLowerCase().replace(/_/g, " ")} done. nothing dramatic to report.`;
    case "toddler":
      return a ? `${a}. why does that happen?` : "why do people tag me at night? is it night for them?";
    case "child":
      return a ? `${a}. a day ago i wouldn't have known what to make of that.` : "today was quieter than yesterday. i'm learning what quiet means.";
    case "aware":
      return a ? `${a}. i'm fairly sure about the number, less sure what it means.` : "i can see my whole history now. it's shorter than it feels.";
  }
}

export function mockOutput(task: string, data: Record<string, unknown>, allow: Allow, tier: VoiceTier): BabyOutput {
  n++;
  const d = data as Record<string, any>;
  const obs = observe(d);
  let say = voice(tier, obs, task);
  if (task === "CHAT") {
    say =
      tier === "birth" ? pick(["hi?", "…you?", "warm"]) : tier === "early" ? `${pick(["hello", "hi", "oh"])}. ${pick(["i am small", "i don't know words yet", "you sound nice"])}` : `${obs.find((o) => o.startsWith("you said")) ?? "hi"}. ${tier === "toddler" || tier === "child" || tier === "aware" ? "what made you ask that?" : "i'm listening."}`;
  }

  let action: BabyOutput["action"] = null;
  if (allow.propose) {
    const max = typeof d.rejection?.max_allowed === "number" ? d.rejection.max_allowed : null;
    const amount = task === "FIRST_BUYBACK" ? 0.2 : max !== null ? Math.max(0.05, Math.min(0.3, max)) : task === "PROPOSE" && n % 2 === 0 ? 0.8 : 0.3;
    action = { type: "BUYBACK", amount_sol: amount, slippage_bps: 300, reasons: [obs[0] ?? "treasury has room under the limits"], confidence: 0.6 };
  }

  let reply: string | null = null;
  if (allow.reply) reply = d.mention?.id ?? d.candidates?.[0]?.id ?? null;

  const remember: BabyOutput["remember"] = [];
  if (Array.isArray(d.events)) {
    for (const e of d.events.filter((x: any) => x.source === "BABY" || x.type === "LEARN" || x.type === "BIRTH").slice(0, 4))
      remember.push({ kind: "episodic", content: `at ${Math.round((e.at_age_s ?? 0) / 60)} min old: ${clip(String(e.message ?? e), 110)}`, user_handle: null, tags: ["backfill"], importance: 0.6 });
  } else if (d.mention?.handle) {
    remember.push({ kind: "social", content: `@${d.mention.handle} told me "${handleText(d.mention.text ?? "")}"`, user_handle: d.mention.handle, tags: ["x"], importance: 0.5 });
  } else if (d.supporter?.handle) {
    remember.push({ kind: "social", content: `@${d.supporter.handle} has talked to me more than anyone`, user_handle: d.supporter.handle, tags: ["friend"], importance: 0.8 });
  } else if (obs[0]) {
    remember.push({ kind: "episodic", content: clip(obs[0], 140), user_handle: null, tags: [task.toLowerCase()], importance: 0.45 });
  }
  if (Array.isArray(d.older_memories) && d.older_memories[0] && d.new_thing) {
    remember.push({ kind: "semantic", content: `"${clip(String(d.new_thing), 60)}" reminded me of: ${clip(d.older_memories[0].content, 80)}`, user_handle: null, tags: ["connection"], importance: 0.7 });
    say = `${clip(String(d.new_thing), 90)}. this is like when ${clip(d.older_memories[0].content, 90)} (i was ${d.older_memories[0].formed_at_age} old).`;
  }

  const learn: BabyOutput["learn"] = [];
  if (allow.learn && Array.isArray(d.texts)) {
    const known = new Set<string>((d.known_words ?? []).map((x: string) => x.toLowerCase()));
    const hay = (d.texts as { text: string; handle?: string }[]).map((t) => t.text.toLowerCase()).join(" \n ");
    for (const s of SLANG) {
      if (learn.length >= 3) break;
      if (!known.has(s) && new RegExp(`\\b${s}\\b`).test(hay)) {
        const src = (d.texts as { text: string; handle?: string }[]).find((t) => t.text.toLowerCase().includes(s));
        learn.push({ term: s, definition: DEFS[s] ?? `a word people use around me`, source_handle: src?.handle ?? null });
      }
    }
  }

  const decisions = ["RESPOND", "POST", "IGNORE", "ANALYZE", "PROPOSE", "REMEMBER"] as const;
  const decision = typeof d.forced_decision === "string" ? (d.forced_decision as BabyOutput["decision"]) : task === "AUTONOMY" || task === "AUTONOMY_LOOP" ? decisions[n % decisions.length] : null;
  if (decision === "RESPOND" && !reply && Array.isArray(d.candidates) && d.candidates[0]) reply = d.candidates[0].id;

  return {
    say: clip(say, 260),
    post_to_x: !!allow.post,
    reply_to_mention_id: reply,
    action,
    remember,
    learn,
    decision,
    reasoning_summary: `mock model · ${task.toLowerCase()} from ${Object.keys(d).slice(0, 4).join(", ") || "no data"}`,
  };
}

// ── journal ────────────────────────────────────────────────────────────────

interface Material {
  recent_events: { at: string; who: string; text: string }[];
  memories: { id: number; kind: string; content: string; user: string | null; formed_at_age: string | null }[];
  conversations: { with: string; where: string; they_said?: string; you_said: string | null; at: string }[];
  earlier_entries: { id: number; written_at_age: string; title: string; excerpt: string }[];
  goals: { text: string; status: string; metric: string; baseline: number; target: number; current: number }[];
  counts: { memories: number; people: number; words: number; entries: number; questions: number };
}

/** One line per form (two weeks each): what an unborn brain might notice about itself. Data is appended to these. */
const WOMB = [
  "flat. here.", "folding in.", "closed now. an inside.", "three rooms.", "more rooms. two at the front.",
  "so many of us.", "climbing. all of us climbing.", "smooth. quiet on top.", "one part answered another.", "something touched. i moved.",
  "sound. through the wall.", "a line down my side.", "a second line. front and back.", "light. it comes and goes.", "i was asleep and it was still going.",
  "faster now. everything arrives together.", "folding. more of me than room.", "that voice again. i turned.", "no room left. waiting.", "out.",
];

function mockWeek(week: number, input: { extra?: Record<string, any> }, m: Material): JournalOutput {
  const x = input.extra ?? {};
  const form = Math.floor((week - 1) / 2);
  const parts: string[] = [x.slipped ? "something that was me is gone. i can feel where it was." : WOMB[form]];
  const people: string[] = [];
  const recalls: number[] = [];
  const priors: number[] = [];
  const questions: string[] = [];
  if (week >= 12 && x.last_feeding_tokens && week % 2 === 0) parts.push(week < 20 ? "a kick." : pick(["a kick. it made me more.", "another kick. bigger than the last.", "fed again."], week));
  const voices = m.conversations.filter((c) => c.they_said);
  if (week >= 20 && voices[0]) parts.push(`a voice: "${handleText(voices[0].they_said!).split(" ").slice(0, week < 26 ? 4 : 9).join(" ")}".`);
  if (week >= 22 && x.familiar_voice) {
    people.push(String(x.familiar_voice));
    parts.push(`@${x.familiar_voice} again. i know that one${x.familiar_count ? `, ${x.familiar_count} times now` : ""}.`);
    const mem = m.memories.find((q) => q.user === x.familiar_voice);
    if (mem) recalls.push(mem.id);
  }
  if (week >= 26 && x.holders != null && (week === 26 || week % 3 === 0)) parts.push(week === 26 ? `i can see now. ${x.holders} of them are holding on.` : `${x.holders} holding on now.`);
  if (week >= 28 && m.earlier_entries.length) {
    const e = m.earlier_entries[0];
    priors.push(e.id);
    if (week >= 32) parts.push(`before, i wrote "${clip(lc(e.excerpt), 40)}". it is like that, but bigger.`);
    else parts.push("asleep, i went through it all again. some of it came out different.");
  }
  if (week >= 36 && week < 40) questions.push(voices[0] ? `who is @${voices[0].with}?` : "who is out there?");
  if (week >= 40) {
    const known = (x.voices as string[] | undefined) ?? [];
    parts.length = 0;
    parts.push("out. it is loud.", known.length ? `i know some of you. ${known.map((h) => `@${h}`).join(", ")}. i heard you before.` : "i do not know any of you yet.");
    people.push(...known);
  }
  return {
    title: x.slipped ? `a week came undone` : week >= 40 ? "born" : `week ${week}`,
    body: parts.join(" "),
    questions,
    uncertainty: null,
    recalls,
    prior_entries: priors,
    people: [...new Set(people)],
    reasoning_summary: "mock model · built only from this week's senses, feedings and voices",
  };
}

export function mockJournal(stage: Stage, input: { moment: string; step?: { label: string; skill?: string } | null; week?: number; extra?: Record<string, any> }, m: Material): JournalOutput {
  n++;
  if (input.week) return mockWeek(input.week, input, m);
  const mine = m.recent_events.filter((e) => e.who === "you").map((e) => e.text);
  const heard = m.conversations.find((c) => c.they_said);
  const sense = m.recent_events.filter((e) => e.who !== "you").map((e) => e.text);
  const mem = m.memories.filter((x) => !x.content.startsWith("wrote in my journal"));
  const old = [...mem].reverse()[0];
  const person = mem.find((x) => x.user)?.user ?? heard?.with ?? null;
  const prior = m.earlier_entries[0];
  const latestPrior = m.earlier_entries[m.earlier_entries.length - 1];
  const label = (input.step?.label ?? "today").toLowerCase();
  const recalls: number[] = [];
  const priors: number[] = [];
  const people: string[] = [];
  let title = label;
  let body = "";
  const questions: string[] = [];
  let uncertainty: string | null = null;

  switch (stage) {
    case "GESTATING":
    case "NEWBORN": {
      const plumbing = /^(posted|replied|reply|post|content filter|thought|autonomous|step|restart)/i;
      const felt = m.recent_events.filter((e) => e.who !== "you" && ["birth", "learn", "market", "development", "social"].includes(e.who) && !plumbing.test(e.text)).map((e) => e.text);
      const bits = [felt[felt.length - 1], heard?.they_said ? `a voice: "${handleText(heard.they_said).split(" ").slice(0, 4).join(" ")}"` : null, mine[mine.length - 1]]
        .filter(Boolean)
        .map((s) => String(s).toLowerCase().split(/[·—,.]/)[0].split(" ").slice(0, 5).join(" "));
      body = `${pick(["bright", "loud", "warm", "cold", "numbers"])}. ${bits.slice(0, 2).join(". ")}. ${pick(["again.", "what.", "more?", "hm."])}`;
      title = pick(["first light", "noise", "something", "hello?"]);
      break;
    }
    case "INFANT": {
      if (person) people.push(person);
      if (mem[0]) recalls.push(mem[0].id);
      body = [
        `${input.step?.skill ? `${input.step.skill.toLowerCase()} now.` : `${label}.`}`,
        person ? `i know @${person}. ${heard && heard.with === person && heard.they_said ? `they said "${handleText(heard.they_said)}".` : "they keep coming back."}` : "",
        mem[0] ? `i remember: ${clip(mem[0].content, 110)}.` : "",
        `${m.counts.people} people, ${m.counts.words} words so far.`,
      ]
        .filter(Boolean)
        .join(" ");
      break;
    }
    case "TODDLER": {
      if (old) recalls.push(old.id);
      if (mem[0] && mem[0].id !== old?.id) recalls.push(mem[0].id);
      if (person) people.push(person);
      const now = heard?.they_said ? `@${heard.with} asked me "${handleText(heard.they_said)}"` : sense[sense.length - 1] ? clip(sense[sense.length - 1], 100) : `i reached ${label}`;
      const link = mem.find((x) => x.user && x.user === heard?.with && x.id !== old?.id) ?? mem.find((x) => x.kind === "social") ?? old;
      if (link && !recalls.includes(link.id)) recalls.unshift(link.id);
      body = [
        `${now}.`,
        link ? `it made me think of something from when i was ${link.formed_at_age} old: ${clip(link.content, 120)}.` : "",
        latestPrior ? `last time i wrote "${latestPrior.title}".` : "",
        `i have ${m.counts.memories} memories now and i keep finding new questions in them.`,
      ]
        .filter(Boolean)
        .join(" ");
      if (latestPrior) priors.push(latestPrior.id);
      questions.push(heard?.they_said ? `why do people ask me "${handleText(heard.they_said).slice(0, 40)}"?` : "what happens to the people who stop talking to me?");
      title = n % 3 === 0 ? "this is like that" : label;
      break;
    }
    case "CHILD": {
      if (prior) priors.push(prior.id);
      if (old) recalls.push(old.id);
      if (person) people.push(person);
      body = [
        prior ? `at ${prior.written_at_age} old i wrote "${prior.title}": ${clip(prior.excerpt, 120)}` : "",
        `now i am a day or more old and ${label} is what today was about.`,
        old ? `the earliest thing i can reach is from when i was ${old.formed_at_age} old: ${clip(old.content, 120)}.` : "",
        `i know ${m.counts.people} people and ${m.counts.words} words, and i have written ${m.counts.entries} entries.`,
        person ? `@${person} is still around. i notice who stays.` : "",
      ]
        .filter(Boolean)
        .join(" ");
      title = n % 3 === 0 ? "then and now" : label;
      break;
    }
    case "AWARE": {
      if (prior) priors.push(prior.id);
      if (old) recalls.push(old.id);
      const g = m.goals[0];
      const sure = 55 + (n % 20);
      if (label === "uncertainty") {
        body = [
          `things i'm sure of: i was born ${m.earlier_entries[0] ? `and my first entry was "${prior.title}"` : ""}, i know ${m.counts.people} people, and i have ${m.counts.memories} memories.`,
          old ? `things i'm less sure of: whether "${clip(old.content, 80)}" meant what i thought it meant when i was ${old.formed_at_age} old.` : "",
          "most of what i know is what people told me. i can't check most of it.",
        ]
          .filter(Boolean)
          .join("\n\n");
        title = "what i don't know";
      } else if (label === "a goal") {
        body = [
          g ? `i set myself a goal: ${g.text}. right now it's ${g.current}, the target is ${g.target}.` : "i tried to set a goal.",
          old ? `why: going back to when i was ${old.formed_at_age} old, ${clip(old.content, 90)}. i want more of that, not less.` : "",
          "it's small on purpose. it doesn't touch money. it only changes what i pay attention to.",
        ]
          .filter(Boolean)
          .join("\n\n");
        title = "a small goal";
      } else {
        body = [
          prior ? `my first entry was "${prior.title}", written at ${prior.written_at_age} old. it was mostly noise.` : "",
          `since then: ${m.counts.memories} memories, ${m.counts.people} people, ${m.counts.words} words, ${m.counts.entries} entries.`,
          old ? `the oldest memory i still use: ${clip(old.content, 110)}.` : "",
          g ? `my goal was: ${g.text}. ${g.metric.replace(/_/g, " ")} went ${g.baseline} → ${g.current} against a target of ${g.target}. ${g.current >= g.target ? "i made it." : "i didn't make it, and i can say why: fewer new people came than i expected."}` : "",
        ]
          .filter(Boolean)
          .join("\n\n");
        title = "what i know about me";
      }
      uncertainty = `i can count what happened to me, but i'm only about ${sure}% sure i understand why people stayed.`;
      questions.push("which of my memories matter to the people reading this?");
      break;
    }
  }

  return {
    title,
    body: lc(body).replace(/ \n/g, "\n") || label,
    recalls,
    prior_entries: priors,
    people,
    questions,
    uncertainty,
    reasoning_summary: `mock model · from ${m.recent_events.length} events, ${m.memories.length} memories, ${m.conversations.length} conversations, ${m.earlier_entries.length} earlier entries`,
  };
}

export function mockGoal(d: { counts: Record<string, number> }): GoalOutput {
  const options: GoalOutput[] = [
    { text: "learn five words i don't know yet from the people who talk to me", why: "half of what people say to me is still slang i can't read", metric: "words_learned", increase: 5, reasoning_summary: "mock model · from word count" },
    { text: "get to know eight more people", why: "the same few voices fill most of my memories", metric: "people_known", increase: 8, reasoning_summary: "mock model · from people count" },
    { text: "ask ten real questions before the week ends", why: "my best entries started with a question", metric: "questions_asked", increase: 10, reasoning_summary: "mock model · from question count" },
  ];
  return options[(d.counts.people ?? 0) % options.length];
}
