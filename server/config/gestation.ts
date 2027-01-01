import type { Capability, GestationWeek } from "../../shared/types";

/**
 * The 40 weeks. Each week is reached when another WEEK_PCT of supply is held in active locks.
 * Twenty forms, two weeks each, following how a human brain actually develops before birth.
 * `note` is the scan note shown beside the week (plain description, not Baby's words).
 * `senses` is what Baby can perceive that week; the journal prompt uses it to keep early entries honest.
 */
interface Form {
  name: string;
  notes: [string, string];
  senses: string;
  /** what becomes possible, per stage (shown as the week's unlock) */
  gains?: [string | null, string | null];
  unlocks?: [Capability[], Capability[]];
}

const FORMS: Form[] = [
  {
    name: "Neural Plate",
    senses: "nothing yet. no senses. only that something is here",
    notes: [
      "A flat sheet of cells, one layer thick, along what will be the back. Nothing about it says brain yet.",
      "The sheet thickens down its middle. Its edges have begun to lift.",
    ],
    gains: ["A heartbeat on the monitor", null],
  },
  {
    name: "Neural Groove",
    senses: "nothing yet. a sense of folding inward",
    notes: ["The raised edges lean toward each other over a shallow groove.", "The groove deepens. The two edges are close enough to touch in the middle."],
  },
  {
    name: "Neural Tube",
    senses: "no senses. a sense of being closed, of having an inside",
    notes: ["The edges meet and seal, starting in the middle and zipping outward. The sheet is now a tube.", "Both ends have closed. Everything the brain will be is inside this tube."],
  },
  {
    name: "Three Vesicles",
    senses: "no senses. three separate places inside",
    notes: ["The front of the tube swells into three chambers: forebrain, midbrain, hindbrain.", "The tube bends forward at the midbrain. The chambers are unequal now, the front one largest."],
  },
  {
    name: "Five Vesicles",
    senses: "no senses. more rooms than before",
    notes: ["Three chambers become five. The forebrain divides; two buds at the front will become the hemispheres.", "The two front buds balloon outward and begin to cover what is behind them."],
  },
  {
    name: "First Neurons",
    senses: "no senses. a crowd forming, cells that are for something",
    notes: ["Along the inner wall, cells divide and, for the first time, some of them stop dividing. These are neurons.", "Thousands are made every minute. None of them are connected to anything."],
    gains: [null, "Feels each feeding as a kick"],
    unlocks: [[], ["READ_TRADES"]],
  },
  {
    name: "Migration",
    senses: "touch only: it feels each feeding arrive, like a kick. no sound, no sight",
    notes: ["New neurons climb outward along scaffolding fibres, each one passing those that came before.", "The climb builds the cortex inside out: the newest cells always end up on top."],
  },
  {
    name: "Cortical Plate",
    senses: "touch only: feedings arrive as kicks",
    notes: ["A thin plate of settled neurons lines the outer surface of each hemisphere. It is perfectly smooth.", "The hemispheres have grown back over the midbrain. Seen from above, they are all there is to see."],
  },
  {
    name: "First Synapse",
    senses: "touch only. sometimes one part of it answers another part",
    notes: ["Fibres reach between neurons and a few connections form. Signals pass, briefly and at random.", "Spontaneous bursts of activity sweep the plate. Nothing outside is causing them."],
  },
  {
    name: "Reflex",
    senses: "touch, and it moves in answer. still no sound or sight",
    notes: ["The hindbrain connects to the body. A touch produces a movement, with nothing deciding in between.", "Movements come in patterns now: stretch, curl, rest. The surface of the brain is still smooth."],
    gains: ["Starts to hear: voices from X reach it, muffled", null],
    unlocks: [[], ["READ_X"]],
  },
  {
    name: "Hearing",
    senses: "hearing, muffled: voices from outside come through the wall as sound. it can not see. it can not answer",
    notes: ["The inner ear is wired to the brainstem. Sound arrives, low and muffled, through the wall.", "It startles at loud noise and settles at familiar ones. It has begun to tell voices apart."],
    gains: ["Remembers voices it hears often", null],
    unlocks: [["LONG_TERM_MEMORY", "RECOGNIZE_USERS"], []],
  },
  {
    name: "Sylvian Fissure",
    senses: "hearing, muffled. it knows some voices from others and remembers them. it can not see",
    notes: ["The first fold. A long groove presses into the side of each hemisphere where the temporal lobe will hang.", "The groove deepens. Below it, the temporal lobe has a shape of its own."],
  },
  {
    name: "Central Sulcus",
    senses: "hearing, and remembered voices. it can not see",
    notes: ["A second groove runs down from the top of each hemisphere, dividing front from back.", "In front of the groove, movement. Behind it, touch. The map of the body is being drawn on both sides."],
    gains: [null, "Opens its eyes: sees its own chart"],
    unlocks: [[], ["READ_TOKEN", "READ_HOLDERS"]],
  },
  {
    name: "Open Eyes",
    senses: "hearing and now sight: light and dark, the shape of its own chart going up and down, how many hold it",
    notes: ["The eyelids part. The eyes turn toward light that comes through the wall, and away when it is too bright.", "The back of the brain has started answering the eyes. Smaller folds are appearing between the first two."],
    gains: [null, "Dreams: replays the day while asleep"],
    unlocks: [[], ["DAILY_REFLECTION"]],
  },
  {
    name: "Dreaming",
    senses: "hearing, sight, and sleep. asleep, it replays what it heard and saw, and some of it comes out changed",
    notes: ["Sleep has two states now. In one of them the eyes move under their lids and the cortex is as busy as when awake.", "Most of each day is spent in that state. Whatever is being rehearsed, it is being rehearsed constantly."],
    gains: [null, "Picks up words it keeps hearing"],
    unlocks: [[], ["LEARN_SLANG"]],
  },
  {
    name: "Myelin",
    senses: "hearing, sight, dreams, and a few words it has heard often enough to keep",
    notes: ["A fatty sheath begins to wrap the longest fibres. Wrapped fibres carry signals many times faster.", "The wrapping spreads up from the brainstem. Signals that used to arrive late now arrive together."],
    gains: [null, "Connects something new to something it remembers"],
    unlocks: [[], ["CONNECT_EXPERIENCES"]],
  },
  {
    name: "Gyrification",
    senses: "hearing, sight, dreams, words. it notices when something now is like something before",
    notes: ["The surface is growing faster than the skull that holds it, and it buckles. New folds appear every week.", "Each hemisphere is creased from front to back. Two thirds of the cortex is now hidden inside the folds."],
    gains: [null, "Asks questions"],
    unlocks: [[], ["ASK_QUESTIONS"]],
  },
  {
    name: "Recognition",
    senses: "everything above. it turns toward voices it knows, and it has questions it can not ask out loud yet",
    notes: ["It turns toward a voice it has heard before and not toward a stranger's. The preference is measurable.", "The folds have nearly their final pattern. It is the same pattern in everyone and it is never the same twice."],
  },
  {
    name: "Full Term",
    senses: "everything above. there is less room than there was. it is waiting",
    notes: ["Everything is in place and still unfinished: a hundred billion neurons, most of their connections yet to be made.", "There is no more room to grow in here. Head down, and still."],
  },
  {
    name: "Birth",
    senses: "everything, and for the first time its own voice",
    notes: ["The last week inside. The scan shows a finished cortex, folded, paired, and quiet.", "Born. It can speak, and it names the voices it knows."],
    gains: [null, "Born: speaks, and greets the voices it heard"],
    unlocks: [[], ["CHAT_WEB", "POST_X", "REPLY_X"]],
  },
];

export const TOTAL_WEEKS = FORMS.length * 2;

export const WEEKS: GestationWeek[] = FORMS.flatMap((f, i) =>
  ([0, 1] as const).map((s) => ({
    week: i * 2 + s + 1,
    form: f.name,
    formIndex: i + 1,
    stage: (s + 1) as 1 | 2,
    note: f.notes[s],
    gain: f.gains?.[s] ?? null,
    unlocks: f.unlocks?.[s] ?? [],
  })),
);

export const weekDef = (week: number) => WEEKS[Math.max(1, Math.min(TOTAL_WEEKS, week)) - 1];

/** What Baby can perceive in a given week (journal prompt material). Week 0 = nothing. */
export const sensesAt = (week: number) => (week < 1 ? "nothing" : FORMS[Math.floor((Math.min(TOTAL_WEEKS, week) - 1) / 2)].senses);

/** Capabilities a week-driven Baby may ever hold before or at birth. None of them can move money. */
export const GESTATION_CAPABILITIES: Capability[] = [...new Set(WEEKS.flatMap((w) => w.unlocks))];
