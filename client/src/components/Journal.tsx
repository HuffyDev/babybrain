import { useEffect, useRef, useState } from "react";
import type { JournalEntry, Stage } from "@shared/types";
import { useStore } from "../store";
import { ageLong, ageShort } from "../format";
import { SectionHead } from "./ui";

const EMPTY: JournalEntry[] = [];
const STAGE_NAME: Record<Stage, string> = { GESTATING: "Gestation", NEWBORN: "Birth", INFANT: "Infancy", TODDLER: "Toddlerhood", CHILD: "Childhood", AWARE: "Self-awareness" };

export function Journal() {
  const live = useStore((s) => s.state?.journal ?? EMPTY);
  const total = useStore((s) => s.state?.journalTotal ?? 0);
  const [older, setOlder] = useState<JournalEntry[]>([]);
  const [shown, setShown] = useState(4);
  const [loading, setLoading] = useState(false);
  // only entries that arrive while the page is open animate in
  const seen = useRef<number | null>(null);
  if (seen.current === null && live.length) seen.current = live[0].id;

  // a reset (new sim run) empties the journal: drop anything older we fetched
  useEffect(() => {
    if (!live.length) setOlder([]);
  }, [live.length]);

  const all = [...live, ...older.filter((o) => !live.some((l) => l.id === o.id))];
  const entries = all.slice(0, shown);
  const more = total > entries.length;

  async function showMore() {
    if (all.length > shown) return setShown((n) => n + 6);
    setLoading(true);
    try {
      const before = all[all.length - 1]?.id;
      const res = await fetch(`/api/journal?limit=12${before ? `&before=${before}` : ""}`);
      if (res.ok) {
        const rows = (await res.json()) as JournalEntry[];
        setOlder((o) => [...o, ...rows]);
        setShown((n) => n + rows.length);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <section id="journal" aria-labelledby="journal-title" className="border-t border-line bg-base/60">
      <div className="mx-auto max-w-[1360px] px-5 py-16 sm:px-8 lg:py-24">
        <SectionHead
          id="journal-title"
          kicker="Journal"
          title="In its own words"
          lede="Baby writes an entry at milestones, built from its actual memories, conversations and earlier entries. Early on it can only manage fragments; later it remembers, asks, and looks back."
          aside={total > 0 ? <div className="meta">{total} entries</div> : undefined}
        />

        {entries.length === 0 ? (
          <p className="mt-12 max-w-xl serif text-[1.25rem] text-dim italic">Nothing written yet. The first entry comes moments after birth.</p>
        ) : (
          <ol className="mt-12">
            {entries.map((e) => (
              <Entry key={e.id} e={e} fresh={seen.current !== null && e.id > seen.current} />
            ))}
          </ol>
        )}
        {more && (
          <button className="btn mt-8" onClick={showMore} disabled={loading}>
            {loading ? "Loading…" : "Earlier entries"}
          </button>
        )}
      </div>
    </section>
  );
}

function Entry({ e, fresh }: { e: JournalEntry; fresh: boolean }) {
  return (
    <li id={`entry-${e.id}`} className={`grid grid-cols-1 gap-x-12 gap-y-3 border-t border-line py-10 lg:grid-cols-[200px_minmax(0,46rem)] ${fresh ? "fade-up" : ""}`}>
      <div className="flex items-baseline gap-3 lg:block">
        <div className="tnum text-[15px] text-ink">{ageLong(e.ageS)}</div>
        <div className="meta lg:mt-1">
          {STAGE_NAME[e.stage] ?? e.stage}
          {e.model === "mock" && <span className="ml-2 rounded-full border border-amber/40 px-1.5 py-px text-[10px] text-amber">mock model</span>}
        </div>
      </div>
      <article>
        <h3 className="display text-[clamp(1.5rem,2.6vw,2rem)] text-ink">{e.title}</h3>
        <p className="prose-baby mt-4">{e.body}</p>
        {e.questions.length > 0 && (
          <ul className="mt-5 space-y-1.5">
            {e.questions.map((q, i) => (
              <li key={i} className="serif text-[1.12rem] text-blue2 italic">
                {q}
              </li>
            ))}
          </ul>
        )}
        {e.uncertainty && (
          <p className="mt-5 border-l-2 border-cyan/50 pl-4 text-[15px] leading-relaxed text-silver">
            <span className="kicker mr-2 text-cyan">Unsure</span>
            {e.uncertainty}
          </p>
        )}
        {(e.recalls.length > 0 || e.priorEntries.length > 0 || e.people.length > 0) && (
          <div className="mt-6 space-y-2 border-t border-line/70 pt-4 text-[14px]">
            {e.recalls.map((m) => (
              <p key={m.id} className="text-dim">
                <span className="text-mute">Remembered · </span>“{m.content}” <span className="meta">formed at {ageShort(m.ageS)}</span>
              </p>
            ))}
            {e.priorEntries.length > 0 && (
              <p className="text-dim">
                <span className="text-mute">Looked back at · </span>
                {e.priorEntries.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && ", "}
                    <a className="link" href={`#entry-${p.id}`}>
                      “{p.title}”
                    </a>{" "}
                    <span className="meta">({ageShort(p.ageS)})</span>
                  </span>
                ))}
              </p>
            )}
            {e.people.length > 0 && (
              <p className="text-dim">
                <span className="text-mute">People · </span>
                {e.people.map((p) => `@${p}`).join(", ")}
              </p>
            )}
          </div>
        )}
      </article>
    </li>
  );
}
