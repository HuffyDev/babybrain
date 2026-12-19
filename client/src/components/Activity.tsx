import { useEffect, useMemo, useRef, useState } from "react";
import type { EventType, PublicEvent, Source } from "@shared/types";
import { useStore } from "../store";
import { ageShort, timeOf } from "../format";
import { Icon, SectionHead, SourceBadge } from "./ui";

const SOURCES: Source[] = ["BABY", "SYSTEM", "GUARDIAN", "HUMAN"];
const TYPES: EventType[] = ["BIRTH", "DEVELOPMENT", "JOURNAL", "LEARN", "MEMORY", "SOCIAL", "CHAT", "MARKET", "DECISION", "GUARDIAN", "ACTION", "SYSTEM", "WARNING"];

/** Recent activity: what Baby just said, the latest milestones, then the complete audited event feed. */
export function Activity() {
  const events = useStore((s) => s.events);
  const said = useMemo(() => events.filter((e) => e.source === "BABY" && e.type !== "JOURNAL").slice(-6).reverse(), [events]);
  const steps = useMemo(() => events.filter((e) => e.type === "DEVELOPMENT" || e.type === "BIRTH").slice(-5).reverse(), [events]);

  return (
    <section id="activity" aria-labelledby="activity-title" className="border-t border-line">
      <div className="mx-auto max-w-[1360px] px-5 py-16 sm:px-8 lg:py-24">
        <SectionHead id="activity-title" kicker="Recent activity" title="What just happened" lede="Every thought, reply and milestone is an event in a public log, tagged by who caused it." />

        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <h3 className="meta mb-4">Baby, lately</h3>
            {said.length === 0 ? (
              <p className="text-dim">Nothing yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {said.map((e) => (
                  <li key={e.id} className="fade-up py-4">
                    <p className="serif text-[1.2rem] leading-snug text-ink">{e.message}</p>
                    <div className="meta mt-1.5">
                      {ageShort(e.ageS)} old · {e.type.toLowerCase()}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="meta mb-4">Latest milestones</h3>
            {steps.length === 0 ? (
              <p className="text-dim">None yet.</p>
            ) : (
              <ol className="space-y-4">
                {steps.map((e) => (
                  <li key={e.id} className="flex gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue" />
                    <div>
                      <div className="text-[15px] text-silver">{e.message}</div>
                      <div className="meta mt-0.5">{ageShort(e.ageS)} old</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <details className="group mt-14 border-t border-line pt-6" id="feed">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-ink">
            <span className="text-[17px]">Full event feed</span>
            <span className="meta inline-flex items-center gap-2">
              {events.length} events
              <Icon name="down" className="h-4 w-4 transition group-open:rotate-180" />
            </span>
          </summary>
          <Feed />
        </details>
      </div>
    </section>
  );
}

function Feed() {
  const events = useStore((s) => s.events);
  const [type, setType] = useState<EventType | "ALL">("ALL");
  const [source, setSource] = useState<Source | "ALL">("ALL");
  const box = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(true);
  const shown = useMemo(() => events.filter((e) => (type === "ALL" || e.type === type) && (source === "ALL" || e.source === source)), [events, type, source]);
  const present = useMemo(() => new Set(events.map((e) => e.type)), [events]);

  useEffect(() => {
    const el = box.current;
    if (el && stuck) el.scrollTop = el.scrollHeight;
  }, [shown.length, stuck]);

  return (
    <div className="surface mt-6 overflow-hidden">
      <div className="flex flex-col gap-2 border-b border-line px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filter by source" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1">
          {(["ALL", ...SOURCES] as const).map((s) => (
            <button key={s} className="chip" aria-pressed={source === s} onClick={() => setSource(s)}>
              {s === "ALL" ? "All sources" : s.toLowerCase()}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <span className="sr-only">Filter by event type</span>
          <select value={type} onChange={(e) => setType(e.target.value as EventType | "ALL")} className="field h-9 min-h-0 py-0 text-[13px]">
            <option value="ALL">All types</option>
            {TYPES.map((t) => (
              <option key={t} value={t} disabled={!present.has(t)}>
                {t.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          setStuck(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
        }}
        className="scroll-thin h-[440px] overflow-y-auto"
        role="log"
        aria-label="Event feed"
      >
        {shown.length === 0 && <div className="grid h-full place-items-center text-dim">{events.length ? "No events match these filters." : "Waiting for the first event."}</div>}
        {shown.map((e) => (
          <Row key={e.id} e={e} />
        ))}
      </div>
    </div>
  );
}

function Row({ e }: { e: PublicEvent }) {
  const warn = e.type === "WARNING" || e.source === "HUMAN";
  const reasoning = typeof e.data?.reasoning === "string" && e.data.reasoning ? (e.data.reasoning as string) : null;
  return (
    <div className={`grid gap-1.5 border-b border-line px-4 py-3 md:grid-cols-[150px_1fr] md:gap-4 ${warn ? "border-l-2 border-l-alarm/80" : ""}`}>
      <div className="flex items-center gap-2 md:flex-col md:items-start md:gap-1">
        <span className="tnum font-mono text-[11px] text-mute">
          {timeOf(e.ts)} · {ageShort(e.ageS)}
        </span>
        <span className="flex items-center gap-2">
          <SourceBadge source={e.source} />
          <span className="font-mono text-[10px] tracking-[0.08em] text-mute">{e.type.toLowerCase()}</span>
        </span>
      </div>
      <div className="min-w-0 text-[14px] leading-snug">
        <span className={e.source === "BABY" ? "text-ink" : warn ? "text-alarm" : "text-dim"}>{e.message}</span>
        {reasoning && <span className="mt-1 block text-[12px] text-mute">↳ {reasoning}</span>}
        {e.proofUrl && (
          <a href={e.proofUrl} target="_blank" rel="noreferrer" className="link ml-2 inline-flex items-center gap-1 text-[12px]">
            proof <Icon name="ext" className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
