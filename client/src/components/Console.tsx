import { useEffect, useMemo, useRef, useState } from "react";
import type { JournalEntry, PublicEvent, VaultState } from "@shared/types";
import { useStore } from "../store";
import { useNow, usePrefersReducedMotion } from "../hooks";
import { fmtCountdown, fmtSol, fmtTok, timeOf } from "../format";
import { BrainStage } from "./BrainStage";
import { Icon, SourceBadge } from "./ui";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "2-digit", year: "numeric" }) : "—");
const stamp = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** Position of week N's thumbnail in the 8×5 sprite. */
export const thumbPos = (week: number) => {
  const i = Math.max(1, week) - 1;
  return { backgroundPosition: `${((i % 8) / 7) * 100}% ${(Math.floor(i / 8) / 4) * 100}%` };
};

// ── Vitals (left) ───────────────────────────────────────────────────────────
export function Vitals({ v, symbol }: { v: VaultState; symbol: string }) {
  const items: [string, string, string][] = [
    ["Nourishment", fmtSol(v.feesClaimedSol), "Creator fees claimed"],
    ["Feedings", fmtSol(v.spentSol), `${fmtTok(v.boughtTokens)} $${symbol} in ${v.feedings} ${v.feedings === 1 ? "buyback" : "buybacks"}`],
    ["The Womb", fmtTok(v.lockedTokens), v.nextOpensAt ? `$${symbol} locked · next release ${day(v.nextOpensAt)}` : "Nothing locked yet"],
    ["Gestation", `${v.lockedPct.toFixed(3)}%`, "Of supply locked"],
  ];
  return (
    <section className="win" aria-labelledby="vitals-t">
      <h2 id="vitals-t" className="win-title">
        Vitals
      </h2>
      <dl className="grid flex-1 grid-cols-2 gap-2 px-2 pb-2 lg:grid-cols-1 lg:grid-rows-[repeat(4,minmax(0,1fr))]">
        {items.map(([k, val, sub]) => (
          <div key={k} className="inset reading min-h-0" data-reading={k}>
            <dt>{k}</dt>
            <dd className="v tnum">{val}</dd>
            <dd className="s">{sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ── Chamber (centre) ────────────────────────────────────────────────────────
function thought(v: VaultState, journal: JournalEntry[], events: PublicEvent[]): { text: string; label: string } | null {
  if (v.born) {
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.source === "BABY" && e.type !== "MEMORY" && e.type !== "JOURNAL" && !/^\(|^stored |^learned "/.test(e.message)) return { text: e.message, label: "said" };
    }
  }
  const j = journal[0];
  if (!j) return null;
  const text = j.body.length > 150 ? j.body.slice(0, 150).replace(/\s+\S*$/, "") + "…" : j.body;
  return { text, label: "thinking" };
}

export function Chamber({ v }: { v: VaultState }) {
  const journal = useStore((s) => s.state?.journal ?? []);
  const events = useStore((s) => s.events);
  const cur = v.weeks[Math.max(1, v.week) - 1];
  const t = useMemo(() => thought(v, journal, events), [v, journal, events]);
  return (
    <section className="win chamber overflow-hidden" aria-label="Scan">
      <div className="pointer-events-none relative z-10 px-4 pt-5 text-center">
        <h2 className="display text-[clamp(2.6rem,5.2vw,4.2rem)] leading-none text-ink" data-form>
          {v.born ? "Born" : v.week === 0 ? "Conception" : cur.form}
        </h2>
        <div className="mt-2 inline-block bg-blue px-3 py-0.5 text-[13px] text-white" data-week-label>
          {v.week === 0 ? `Week 0 of ${v.totalWeeks} · waiting for the first feeding` : `Week ${v.week} of ${v.totalWeeks} · form ${cur.formIndex} of ${v.totalWeeks / 2}, stage ${cur.stage} of 2`}
        </div>
        {v.week < v.maxWeek && <div className="mt-2 text-[12.5px] text-amber">A lock opened. Reached week {v.maxWeek}, slipped back to {v.week}.</div>}
      </div>
      <BrainStage week={v.week} total={v.totalWeeks} born={v.born} className="min-h-[260px] flex-1" />
      <div className="relative z-10 flex items-end gap-3 px-4 pb-4">
        <Logo className="hidden h-14 w-14 shrink-0 sm:block" />
        {t ? (
          <p className="bubble min-w-0 text-[15.5px] leading-snug" aria-live="polite">
            <span className="text-[1.05rem] font-medium">{t.text}</span>
            <span className="blink ml-1 inline-block h-4 w-2 translate-y-0.5 bg-blue2" aria-hidden />
          </p>
        ) : (
          <p className="bubble text-[15px] text-dim">Nothing yet. It has not formed enough to notice anything.</p>
        )}
      </div>
    </section>
  );
}

/** The mark: a pixel brain on a navy tile. */
export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  const rows = ["..####..", ".######.", "###.####", "########", "####.###", ".######.", "..##.##.", "....##.."];
  return (
    <svg viewBox="0 0 12 12" className={className} shapeRendering="crispEdges" aria-hidden>
      <rect width="12" height="12" fill="#15297a" />
      <rect x="0.5" y="0.5" width="11" height="11" fill="none" stroke="#4f86ff" strokeWidth="1" />
      {rows.flatMap((r, y) => [...r].map((c, x) => (c === "#" ? <rect key={`${x}.${y}`} x={x + 2} y={y + 2} width="1" height="1" fill={y < 2 ? "#9cecff" : y > 5 ? "#4f86ff" : "#dfe7ff"} /> : null)))}
    </svg>
  );
}

// ── Weeks (centre, second tab) ──────────────────────────────────────────────
export function Weeks({ v, onOpen }: { v: VaultState; onOpen: (week: number) => void }) {
  return (
    <section className="win overflow-hidden" aria-label="Weeks">
      <div className="flex items-center gap-4 px-5 pt-5">
        <Logo className="h-14 w-14 shrink-0" />
        <div>
          <h2 className="display text-[clamp(1.5rem,3vw,2.2rem)] leading-tight text-ink">
            {v.maxWeek} of {v.totalWeeks} weeks reached
          </h2>
          <p className="text-[13.5px] text-dim">
            Every {v.weekPct}% of supply locked is one more week. When locks open, weeks can be lost again.
          </p>
        </div>
      </div>
      <ol className="scroll-thin mt-4 grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto px-5 pb-5 sm:grid-cols-3 xl:grid-cols-4">
        {v.weeks.map((w) => {
          const s = w.week === v.week ? "now" : w.week <= v.week ? "done" : w.reachedAt ? "lost" : "locked";
          return (
            <li key={w.week}>
              <button className="weekcard w-full" data-s={s} onClick={() => onOpen(w.week)} aria-label={`Week ${w.week}: ${w.form}, stage ${w.stage}`}>
                <div className="thumb relative w-full" style={thumbPos(w.week)}>
                  {s === "locked" && <Icon name="lock" className="absolute inset-0 m-auto h-5 w-5 text-silver" />}
                </div>
                <div className="flex items-baseline justify-between gap-2 px-1 pt-2">
                  <span className="text-[14px] font-semibold leading-tight text-ink">{w.form}</span>
                  <span className="shrink-0 text-[11.5px] text-dim">Stage {w.stage}</span>
                </div>
                <div className="flex items-baseline justify-between gap-2 px-1 pb-1 pt-0.5">
                  <span className="tnum font-mono text-[12px] text-mute">{String(w.week).padStart(2, "0")}</span>
                  <span className={`text-[12px] ${s === "now" ? "font-semibold text-white" : s === "done" ? "font-semibold text-blue2" : s === "lost" ? "text-amber" : "text-dim"}`}>
                    {s === "now" ? "Current" : s === "done" ? "Reached" : s === "lost" ? "Lost" : `${w.pct.toFixed(2)}% to reach`}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Monitor (right) ─────────────────────────────────────────────────────────
/** A heartbeat strip. The rate rises a little as the weeks pass; a feeding shows as a taller beat. */
function Scope({ week }: { week: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = usePrefersReducedMotion();
  const lastFed = useStore((s) => s.lastFed);
  const fed = useRef(0);
  useEffect(() => {
    if (lastFed) fed.current = performance.now();
  }, [lastFed]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const beat = (x: number) => {
      // one period of a simple trace: flat, small bump, spike, dip, flat
      const p = x - Math.floor(x);
      if (p < 0.1) return Math.sin((p / 0.1) * Math.PI) * 0.12;
      if (p > 0.18 && p < 0.22) return -0.15;
      if (p >= 0.22 && p < 0.27) return 1;
      if (p >= 0.27 && p < 0.32) return -0.3;
      if (p > 0.45 && p < 0.62) return Math.sin(((p - 0.45) / 0.17) * Math.PI) * 0.2;
      return 0;
    };
    const draw = (now: number) => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== w * dpr) {
        c.width = w * dpr;
        c.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(21,41,122,0.07)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
        ctx.stroke();
      }
      const bpm = week <= 0 ? 0 : 0.9 + week * 0.02; // beats per second
      const kick = Math.max(0, 1 - (now - fed.current) / 1500);
      ctx.strokeStyle = "#2450e0";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const t = reduced ? 0 : now / 1000;
      for (let x = 0; x <= w; x += 2) {
        const y = h * 0.62 - beat((x / 90 + t) * bpm) * h * (0.34 + 0.18 * kick) * (bpm ? 1 : 0);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [week, reduced]);
  return <canvas ref={ref} className="block h-[86px] w-full" aria-hidden />;
}

/** A small trace drawn from a transaction signature: the same signature always draws the same line. */
export function SigTrace({ sig }: { sig: string }) {
  const pts = useMemo(() => {
    const n = 28;
    let out = "";
    for (let i = 0; i < n; i++) {
      const c = sig.charCodeAt((i * 3 + 3) % sig.length) + sig.charCodeAt((i * 7 + 1) % sig.length);
      const y = i % 7 === 3 ? 1 + (c % 5) : 9 + (c % 7) - 3;
      out += `${(i / (n - 1)) * 200},${y} `;
    }
    return out;
  }, [sig]);
  return (
    <svg viewBox="0 0 200 16" preserveAspectRatio="none" className="mt-1.5 h-3.5 w-full text-blue" aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Monitor({ v, symbol }: { v: VaultState; symbol: string }) {
  const [tab, setTab] = useState<"vault" | "all">("vault");
  const events = useStore((s) => s.events);
  const rows = useMemo(() => {
    const weeks = v.weeks.filter((w) => w.reachedAt).map((w) => ({ kind: "week" as const, ts: w.reachedAt!, w }));
    const hist = v.history.map((h) => ({ kind: h.kind, ts: h.ts, h }));
    return [...weeks, ...hist].sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : a.kind === "week" ? -1 : 1)).slice(0, 90);
  }, [v.history, v.weeks]);
  return (
    <section className="win" aria-labelledby="mon-t">
      <div className="flex items-center justify-between pr-2">
        <h2 id="mon-t" className="win-title">
          Monitor
        </h2>
        <div role="group" aria-label="What to show" className="flex gap-1">
          <button className="chip" aria-pressed={tab === "vault"} onClick={() => setTab("vault")}>
            Vault
          </button>
          <button className="chip" aria-pressed={tab === "all"} onClick={() => setTab("all")}>
            All events
          </button>
        </div>
      </div>
      <div className="inset mx-2 overflow-hidden">
        <Scope week={v.week} />
      </div>
      <div className="inset scroll-thin m-2 min-h-[220px] flex-1 overflow-y-auto" role="log" aria-label={tab === "vault" ? "Feedings and locks" : "All events"} tabIndex={0} data-log={tab}>
        {tab === "vault" ? (
          rows.length === 0 ? (
            <p className="p-4 text-[13.5px] text-dim">No feedings yet. The first one comes when enough fees have been claimed.</p>
          ) : (
            rows.map((r, i) =>
              r.kind === "week" ? (
                <div key={`w${r.w.week}`} className="border-b border-line bg-navy px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-blue2">Week {r.w.week}</span>
                    <span className="tnum text-[12px] text-mute">{stamp(r.ts)}</span>
                  </div>
                  <div className="text-[13px] text-silver">
                    {r.w.form}, stage {r.w.stage}
                    {r.w.gain ? ` · ${r.w.gain}` : ""}
                  </div>
                </div>
              ) : (
                <a
                  key={`${r.kind}${i}${r.h.sig}`}
                  href={r.h.proofUrl ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="block border-b border-line px-3 py-2.5 hover:bg-navy"
                  aria-label={`${r.kind === "fed" ? "Fed" : "Fueled"}: see the transaction`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-ink">{r.kind === "fed" ? "Fed" : "Fueled"}</span>
                    <span className="tnum text-[12px] text-mute">{stamp(r.ts)}</span>
                  </div>
                  <div className="text-[13px] text-silver">
                    {r.kind === "fed" ? `${fmtTok(r.h.tokens ?? 0)} $${symbol} for ${r.h.sol.toFixed(4)} SOL, locked` : `+${r.h.sol.toFixed(4)} SOL in creator fees`}
                  </div>
                  {r.h.sig && <SigTrace sig={r.h.sig} />}
                </a>
              ),
            )
          )
        ) : (
          [...events].reverse().map((e) => (
            <div key={e.id} className="border-b border-line px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <SourceBadge source={e.source} />
                  <span className="font-mono text-[10.5px] text-mute">{e.type.toLowerCase()}</span>
                </span>
                <span className="tnum font-mono text-[11px] text-mute">{timeOf(e.ts)}</span>
              </div>
              <div className={`mt-1 text-[13px] leading-snug ${e.source === "BABY" ? "text-ink" : e.type === "WARNING" || e.source === "HUMAN" ? "text-alarm" : "text-dim"}`}>
                {e.message}
                {e.proofUrl && (
                  <a href={e.proofUrl} target="_blank" rel="noreferrer" className="link ml-2 text-[12px]">
                    proof
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// ── Term ladder (bottom) ────────────────────────────────────────────────────
export function Term({ v }: { v: VaultState }) {
  const half = v.totalWeeks / 2;
  return (
    <section className="win flex-row items-center gap-5 px-4 py-3" aria-label="Term">
      <div className="shrink-0">
        <div className="text-[14px] font-semibold text-ink">Term</div>
        <div className="tnum pixel text-[1.7rem] leading-none text-ink" data-term>
          {v.week} <span className="text-[13px] text-mute">/ {v.totalWeeks}</span>
        </div>
      </div>
      <div className="grid flex-1 gap-1.5" style={{ gridTemplateColumns: `repeat(${half}, minmax(0, 1fr))` }} role="progressbar" aria-valuemin={0} aria-valuemax={v.totalWeeks} aria-valuenow={v.week} aria-label="Weeks of gestation">
        {v.weeks.map((w) => {
          const s = w.week === v.week + 1 && v.week < v.totalWeeks ? "now" : w.week <= v.week ? "done" : w.reachedAt ? "lost" : "todo";
          // two rows: form i, stage 1 on top and stage 2 below (reads left to right in pairs)
          return <div key={w.week} className="cell" data-s={s} style={{ gridRow: w.stage, gridColumn: w.formIndex }} title={`Week ${w.week}: ${w.form}, stage ${w.stage}`} />;
        })}
      </div>
    </section>
  );
}

// ── Status bar ──────────────────────────────────────────────────────────────
export function StatusBar({ v, mode }: { v: VaultState; mode: "sim" | "live" }) {
  const now = useNow(1000);
  const connected = useStore((s) => s.connected);
  const since = v.lastFedAt ? (now - new Date(v.lastFedAt).getTime()) / 1000 : null;
  return (
    <footer className="statusbar">
      <span className="flex-1" role="status">
        <b>{mode === "sim" ? "Simulation" : "Solana mainnet"}</b>
        <span className="ml-2">{mode === "sim" ? "Simulated fees, trades and locks" : "Finalized transactions only"}</span>
        {!connected && <span className="ml-2 text-alarm">· reconnecting</span>}
      </span>
      <span>
        Next week: <b>{v.nextPct === null ? "full term" : `${v.nextPct.toFixed(2)}% locked`}</b>
      </span>
      <span>
        Since last feeding: <b className="tnum">{since === null ? "—" : fmtCountdown(since)}</b>
      </span>
      <span className="tnum">{new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
    </footer>
  );
}
