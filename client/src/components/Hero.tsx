import { useMemo } from "react";
import type { PublicEvent, PublicState } from "@shared/types";
import { realAt } from "@shared/clock";
import { useAge } from "../hooks";
import { useStore } from "../store";
import { ageLong, ageShort, fmtCountdown } from "../format";
import { BrainStage } from "./BrainStage";

const EMPTY: PublicEvent[] = [];

/** The most recent thing Baby itself said (not system plumbing, not memory bookkeeping). */
export function latestBabyLine(events: PublicEvent[]): PublicEvent | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.source !== "BABY" || e.type === "MEMORY" || e.type === "JOURNAL") continue;
    if (/^\(|^stored |^learned "/.test(e.message)) continue;
    return e;
  }
  return null;
}

export function Hero() {
  const { age, state, until } = useAge(500);
  const events = useStore((s) => s.events ?? EMPTY);
  const born = age !== null && age >= 0;
  const level = state?.brainLevel ?? 0;

  return (
    <section id="top" aria-labelledby="premise" className="mx-auto max-w-[1360px] px-5 pt-6 pb-14 sm:px-8 lg:pt-12 lg:pb-24">
      <div className="grid grid-cols-1 gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] [grid-template-areas:'title'_'brain'_'status'] lg:[grid-template-areas:'title_brain'_'status_brain']">
        <div className="[grid-area:title] lg:self-end">
          <h1 id="premise" className="display text-[clamp(2.5rem,6.4vw,5.1rem)] text-ink">
            A brain is growing up <em className="text-blue2">in public.</em>
          </h1>
          <Premise className="mt-5 hidden lg:block" />
          {state && <StageLine state={state} age={age} />}
        </div>

        <div className="[grid-area:brain] lg:row-span-2">
          <BrainStage
            level={born ? level : 0}
            gestating={!born}
            ageS={age}
            className="h-[min(48vh,420px)] w-full sm:h-[min(62vh,560px)] lg:sticky lg:top-24 lg:h-[min(78vh,760px)]"
          />
          <LatestLine events={events} />
          <Premise className="mt-6 lg:hidden" />
        </div>

        <div id="status" className="[grid-area:status] lg:self-start">{state ? <Status state={state} age={age} until={until} /> : <StatusSkeleton />}</div>
      </div>
    </section>
  );
}

function Premise({ className }: { className: string }) {
  return (
    <p className={`max-w-[34rem] text-[17px] leading-relaxed text-dim sm:text-[18px] ${className}`}>
      Baby is an AI that was born the moment its token launched. Every few minutes, then hours, then days, it gains a new ability and writes about it.
      Everything it learns, says and does is recorded on this page.
    </p>
  );
}

/** Mobile only: the current stage, right under the headline, so it's visible without scrolling. */
function StageLine({ state, age }: { state: PublicState; age: number | null }) {
  const phase = state.arc.find((p) => p.stage === state.stage) ?? state.arc[0];
  const born = age !== null && age >= 0;
  return (
    <a href="#status" className="mt-4 flex items-center gap-2 text-[15px] lg:hidden">
      <span className="dot dot-live text-blue" />
      <span className="text-ink">{phase.name}</span>
      <span className="text-mute">·</span>
      <span className="tnum text-dim">{born ? ageLong(age) : "not born yet"}</span>
    </a>
  );
}

function LatestLine({ events }: { events: PublicEvent[] }) {
  const e = latestBabyLine(events);
  if (!e) return null;
  return (
    <figure className="mt-5 hidden max-w-xl px-1 lg:block" aria-live="polite">
      <blockquote className="serif text-[1.3rem] leading-snug text-silver italic">“{e.message}”</blockquote>
      <figcaption className="meta mt-2">Baby, at {ageShort(e.ageS)} · latest thing it said</figcaption>
    </figure>
  );
}

function Status({ state, age, until }: { state: PublicState; age: number | null; until: (t: number) => number | null }) {
  const born = age !== null && age >= 0;
  const phase = state.arc.find((p) => p.stage === state.stage) ?? state.arc[0];
  const phaseIndex = state.arc.indexOf(phase);
  const learned = useMemo(() => state.timeline.filter((s) => s.fired && s.skill).reverse(), [state.timeline]);
  const next = state.timeline.find((s) => !s.fired && (age === null || s.t > age - 1)) ?? null;
  const prev = [...state.timeline].reverse().find((s) => s.fired) ?? null;
  const nextIn = next ? until(next.t) : null;
  const span = next && prev ? realAt(state.clock, next.t) - realAt(state.clock, prev.t) : 0;
  const progress = span > 0 && nextIn !== null ? Math.min(1, Math.max(0, 1 - nextIn / span)) : 0;
  const launchIn = !born && state.launchAt ? (new Date(state.launchAt).getTime() - Date.now()) / 1000 : null;
  const sim = state.mode === "sim";

  return (
    <div className="border-t border-line pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="kicker">
          Stage {phaseIndex} of {state.arc.length - 1}
        </div>
        <div className="tnum meta text-dim" aria-live="off" data-age>
          {born ? ageLong(age) : launchIn !== null && launchIn > 0 ? `birth in ${fmtCountdown(launchIn)}` : "waiting for launch"}
        </div>
      </div>
      <div className="mt-2 flex items-baseline gap-3">
        <h2 className="display text-[clamp(2rem,4vw,2.75rem)] text-ink" aria-live="polite" data-stage-name>
          {phase.name}
        </h2>
      </div>
      <p className="mt-2 max-w-[34rem] text-[15px] leading-relaxed text-dim">{phase.summary}</p>

      <div className="mt-7 grid gap-7 sm:grid-cols-2">
        <div>
          <div className="kicker mb-3">Learned so far</div>
          {learned.length ? (
            <ul className="space-y-2" aria-label="Things Baby has learned">
              {learned.slice(0, 4).map((s, i) => (
                <li key={s.id} className={`flex gap-2.5 text-[15px] ${i === 0 ? "text-ink" : "text-silver"}`}>
                  <span className={`mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full ${i === 0 ? "bg-blue" : "bg-blue2/40"}`} />
                  <span>{s.skill}</span>
                </li>
              ))}
              {learned.length > 4 && (
                <li className="pl-4 text-[14px]">
                  <a href="#development" className="link text-dim">
                    and {learned.length - 4} more
                  </a>
                </li>
              )}
            </ul>
          ) : (
            <p className="text-[15px] text-mute">Nothing yet. It hasn't been born.</p>
          )}
        </div>

        <div>
          <div className="kicker mb-3">Learning next</div>
          {next ? (
            <div>
              <div className="text-[17px] font-medium text-ink">{next.skill ?? next.label}</div>
              <p className="mt-1 text-[14px] leading-relaxed text-dim">{next.description}</p>
              <div className="mt-3 bar" role="progressbar" aria-label={`Progress toward ${next.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                <span style={{ width: `${Math.max(2, progress * 100)}%` }} />
              </div>
              <div className="tnum meta mt-2 flex justify-between">
                <span>{born ? (nextIn !== null && nextIn > 0 ? `in ${fmtCountdown(nextIn)}` : "any moment") : "after birth"}</span>
                <span>at {ageShort(next.t).replace(/^0s$/, "birth")}</span>
              </div>
            </div>
          ) : (
            <p className="text-[15px] text-silver">It has reached every milestone. It keeps living, remembering and writing.</p>
          )}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <a href="#journal" className="btn btn-primary">
          Read its journal
        </a>
        <a href="#talk" className="btn">
          Talk to Baby
        </a>
      </div>
      {sim && (
        <p className="mt-6 max-w-[34rem] border-l-2 border-amber/60 pl-3 text-[13px] leading-relaxed text-dim">
          <span className="font-medium text-amber">Accelerated simulation.</span>{" "}
          {state.clock.kind === "arc" ? "Six days compressed into one sitting" : `Time runs ×${state.simSpeed}`}. The market, the people and (without an API key) the model are simulated; ages shown are Baby's simulated age.
        </p>
      )}
    </div>
  );
}

function StatusSkeleton() {
  return (
    <div className="border-t border-line pt-6" aria-busy="true" aria-label="Connecting to Baby">
      <div className="kicker">Connecting…</div>
      <div className="shimmer mt-3 h-10 w-48" />
      <div className="shimmer mt-3 h-4 w-80 max-w-full" />
      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        <div className="shimmer h-20" />
        <div className="shimmer h-20" />
      </div>
    </div>
  );
}
