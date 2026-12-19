import type { ArcPhase, PublicState, TimelineStep } from "@shared/types";
import { useAge } from "../hooks";
import { ageShort, atAge, fmtCountdown } from "../format";
import { SectionHead } from "./ui";

type Step = PublicState["timeline"][number];

function phaseSteps(state: PublicState, p: ArcPhase): Step[] {
  return state.timeline.filter((s) => s.stage === p.stage);
}

function range(p: ArcPhase) {
  if (p.from === null) return "before launch";
  const a = atAge(p.from).toLowerCase();
  const b = p.to !== null ? atAge(p.to).toLowerCase() : "";
  return `${a === "birth" ? "birth" : a} → ${b}`;
}

export function Development() {
  const { age, state, until } = useAge(1000);
  if (!state) return null;
  const nowIdx = state.arc.findIndex((p) => p.stage === state.stage);
  const v = state.vitals;
  const facts: [string, number][] = [
    ["people it knows", v.peopleKnown],
    ["words learned", v.wordsLearned],
    ["memories", v.memories],
    ["journal entries", state.journalTotal],
  ];

  return (
    <section id="development" aria-labelledby="development-title" className="mx-auto max-w-[1360px] px-5 py-16 sm:px-8 lg:py-24">
      <SectionHead
        id="development-title"
        kicker="Development"
        title="How Baby grows"
        lede="Six stages, each with things it can actually do. Milestones fire on a fixed schedule; what Baby says and writes at each one is never scripted."
      />

      <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-6 sm:grid-cols-4">
        {facts.map(([k, n]) => (
          <div key={k}>
            <dd className="tnum serif text-[2.2rem] leading-none text-ink">{n.toLocaleString()}</dd>
            <dt className="mt-2 text-[14px] text-dim">{k}</dt>
          </div>
        ))}
      </dl>

      <ol className="mt-4">
        {state.arc.map((p, i) => {
          const status = i < nowIdx ? "done" : i === nowIdx ? "now" : "later";
          const steps = phaseSteps(state, p);
          const fired = steps.filter((s) => s.fired).length;
          const starts = p.from !== null && status === "later" ? until(p.from) : null;
          return (
            <li key={p.stage} className={`grid grid-cols-1 gap-x-10 gap-y-3 border-b border-line py-8 lg:grid-cols-[220px_minmax(0,1fr)_200px] ${status === "later" ? "opacity-70" : ""}`} aria-current={status === "now" ? "step" : undefined} data-phase={p.stage} data-phase-status={status}>
              <div>
                <div className="tnum meta">{String(i).padStart(2, "0")}</div>
                <h3 className={`display mt-1 text-[1.75rem] ${status === "now" ? "text-blue2" : "text-ink"}`}>{p.name}</h3>
                <div className="meta mt-1">{range(p)}</div>
              </div>
              <div className="min-w-0">
                <p className="max-w-[44rem] text-[16px] leading-relaxed text-silver">{p.summary}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {p.behaviours.map((b) => (
                    <li key={b} className={`rounded-full border px-3 py-1 text-[13px] ${status === "later" ? "border-line text-mute" : "border-line2 text-silver"}`}>
                      {b}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[13px] text-mute">
                  <span className="text-dim">Voice:</span> {p.voice}
                </p>
                {steps.length > 0 &&
                  (status === "now" ? (
                    <Milestones steps={steps} age={age} until={until} />
                  ) : (
                    <details className="group mt-4">
                      <summary className="cursor-pointer list-none text-[14px] text-dim hover:text-ink">
                        <span className="link">{status === "done" ? `${steps.length} milestones reached` : `${steps.length} milestones ahead`}</span>
                      </summary>
                      <Milestones steps={steps} age={age} until={until} />
                    </details>
                  ))}
              </div>
              <div className="text-[14px] lg:text-right">
                {status === "done" && <span className="text-dim">Complete</span>}
                {status === "now" && (
                  <span className="inline-flex items-center gap-2 text-ink">
                    <span className="dot dot-live" /> Now{steps.length ? ` · ${fired}/${steps.length}` : ""}
                  </span>
                )}
                {status === "later" && <span className="tnum text-mute">{starts !== null && starts > 0 ? `starts in ${fmtCountdown(starts)}` : "Ahead"}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      <Goals state={state} />
    </section>
  );
}

function Milestones({ steps, age, until }: { steps: Step[]; age: number | null; until: (t: number) => number | null }) {
  const nextId = steps.find((s) => !s.fired)?.id;
  return (
    <ol className="mt-5 grid gap-x-8 sm:grid-cols-2">
      {steps.map((s) => (
        <MilestoneRow key={s.id} s={s} next={s.id === nextId} age={age} until={until} />
      ))}
    </ol>
  );
}

function MilestoneRow({ s, next, until }: { s: TimelineStep & { fired: boolean; skipped: boolean }; next: boolean; age: number | null; until: (t: number) => number | null }) {
  const eta = !s.fired ? until(s.t) : null;
  return (
    <li className="flex gap-3 border-t border-line/60 py-2.5">
      <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${s.fired ? "bg-blue" : next ? "border border-blue2" : "border border-faint"}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className={`text-[15px] ${s.fired ? "text-ink" : next ? "text-silver" : "text-dim"}`}>{s.label}</span>
          <span className="tnum meta shrink-0">{s.fired ? atAge(s.t) : next && eta !== null && eta > 0 ? `in ${fmtCountdown(eta)}` : atAge(s.t)}</span>
        </div>
        <p className="mt-0.5 text-[13px] leading-snug text-mute">{s.skipped ? "skipped by operator" : s.description}</p>
      </div>
    </li>
  );
}

function Goals({ state }: { state: PublicState }) {
  const g = state.goals[0];
  const qs = state.questions;
  if (!g && !qs.length) return null;
  return (
    <div className="mt-12 grid gap-10 lg:grid-cols-2">
      {qs.length > 0 && (
        <div>
          <div className="kicker mb-4">Questions it is asking</div>
          <ul className="space-y-3">
            {qs.slice(0, 5).map((q) => (
              <li key={q.id} className="serif text-[1.15rem] leading-snug text-silver italic">
                {q.text} <span className="meta not-italic">· at {ageShort(q.ageS)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {g && (
        <div>
          <div className="kicker mb-4">Its goal</div>
          <div className="surface p-6">
            <p className="serif text-[1.3rem] leading-snug text-ink">{g.text}</p>
            <p className="mt-2 text-[14px] leading-relaxed text-dim">{g.why}</p>
            <div className="mt-5 bar">
              <span style={{ width: `${Math.min(100, Math.max(2, ((g.current - g.baseline) / Math.max(1, g.target - g.baseline)) * 100))}%` }} />
            </div>
            <div className="tnum meta mt-2 flex justify-between">
              <span>
                {g.metric.replace(/_/g, " ")}: {g.current} / {g.target}
              </span>
              <span className={g.status === "MET" ? "text-blue2" : g.status === "MISSED" ? "text-amber" : ""}>{g.status === "ACTIVE" ? `due at ${ageShort(g.deadlineAgeS)}` : g.status.toLowerCase()}</span>
            </div>
            <p className="mt-4 text-[12px] text-mute">Goals are bounded to learning, people, memory and reflection. They grant no permissions and never touch the treasury.</p>
          </div>
        </div>
      )}
    </div>
  );
}
