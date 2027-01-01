import { useEffect, useRef, useState } from "react";
import { useStore } from "./store";
import { Admin } from "./components/Admin";
import { BrainStage } from "./components/BrainStage";
import { Chamber, Logo, Monitor, StatusBar, Term, Vitals, Weeks } from "./components/Console";
import { CaseFile, JournalSheet, TalkSheet, VaultSheet } from "./components/Dialogs";
import { Icon } from "./components/ui";

type Open = null | "file" | "vault" | "talk" | { journal: number | null };

/** A soft two-beat heartbeat, synthesised (no audio file). Off until the visitor turns it on. */
function useHeartbeat(on: boolean, week: number) {
  const ctxRef = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!on) return;
    const ctx = (ctxRef.current ??= new AudioContext());
    void ctx.resume();
    const thump = (at: number, gain: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(70, at);
      o.frequency.exponentialRampToValueAtTime(38, at + 0.14);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(gain, at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 0.25);
    };
    const period = 1000 / (0.9 + week * 0.02);
    const id = setInterval(() => {
      const t = ctx.currentTime + 0.02;
      thump(t, 0.5);
      thump(t + 0.17, 0.3);
    }, period);
    return () => {
      clearInterval(id);
      void ctx.suspend();
    };
  }, [on, week]);
}

function Console() {
  const state = useStore((s) => s.state);
  const [tab, setTab] = useState<"scan" | "weeks">("scan");
  const [open, setOpen] = useState<Open>(null);
  const [sound, setSound] = useState(false);
  const [copied, setCopied] = useState(false);
  useHeartbeat(sound && !!state && state.vault.week > 0, state?.vault.week ?? 0);

  const v = state?.vault;
  const name = state?.token.name ?? "Brainchild";
  const symbol = state?.token.symbol ?? "BRAINCHILD";
  const ca = state?.token.mint ?? null;

  return (
    <div className="console">
      <header className="titlebar">
        <Logo className="h-8 w-8 shrink-0" />
        <h1 className="min-w-0 flex-1 truncate font-mono text-[clamp(15px,2vw,20px)] tracking-wide text-white">{name}</h1>
        {ca && (
          <button
            className="flex max-w-[55vw] items-center overflow-hidden rounded border border-white/30 bg-void/50 text-[12.5px] text-silver"
            title="Copy contract address"
            onClick={() =>
              navigator.clipboard?.writeText(ca).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
            }
          >
            <span className="truncate px-3 py-1.5 font-mono">{ca}</span>
            <b className="border-l border-white/30 bg-white/10 px-3 py-1.5 font-semibold text-white" aria-live="polite">
              {copied ? "Copied" : "Copy"}
            </b>
          </button>
        )}
      </header>

      <nav className="toolbar" aria-label="Views">
        <button className="tool" aria-pressed={tab === "scan"} onClick={() => setTab("scan")}>
          <Icon name="scan" /> Scan
        </button>
        <button className="tool" aria-pressed={tab === "weeks"} onClick={() => setTab("weeks")} data-tab="weeks">
          <Icon name="grid" />
          <span>
            Weeks <b>{v ? `${v.maxWeek}/${v.totalWeeks}` : ""}</b>
          </span>
        </button>
        <i className="tool-sep" />
        <button className="tool" onClick={() => setOpen("file")} disabled={!state} data-open="file">
          <Icon name="book" /> Case file
        </button>
        <button className="tool" onClick={() => setOpen("vault")} disabled={!v} data-open="vault">
          <Icon name="lock" /> Womb
        </button>
        <button className="tool" onClick={() => setOpen({ journal: null })} disabled={!v} data-open="journal">
          <Icon name="pen" />
          <span>
            Journal <b>{v ? v.weeks.filter((w) => w.journalId).length : ""}</b>
          </span>
        </button>
        <button className="tool" onClick={() => setOpen("talk")} disabled={!state} data-open="talk">
          <Icon name={v?.born ? "send" : "lock"} /> Talk
        </button>
        {ca && state?.mode === "live" && (
          <a className="tool" href={`https://pump.fun/coin/${ca}`} target="_blank" rel="noopener noreferrer">
            <Icon name="ext" /> ${symbol}
          </a>
        )}
        <i className="tool-sep" />
        <button className="tool" aria-pressed={sound} onClick={() => setSound((s) => !s)}>
          Heartbeat {sound ? "on" : "off"}
        </button>
      </nav>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 p-2.5 lg:grid-cols-[minmax(230px,270px)_minmax(0,1fr)_minmax(270px,310px)]">
        {v ? (
          <>
            <div className="order-1 grid min-h-[420px] lg:order-2 lg:min-h-0">{tab === "scan" ? <Chamber v={v} /> : <Weeks v={v} onOpen={(w) => setOpen({ journal: w })} />}</div>
            <div className="order-2 grid lg:order-1 lg:min-h-0">
              <Vitals v={v} symbol={symbol} />
            </div>
            <div className="order-3 grid max-h-[560px] lg:max-h-none lg:min-h-0">
              <Monitor v={v} symbol={symbol} />
            </div>
          </>
        ) : (
          <div className="win col-span-full grid min-h-[60vh] place-items-center text-dim">Connecting…</div>
        )}
      </main>

      {v && (
        <div className="px-2.5 pb-2">
          <Term v={v} />
        </div>
      )}
      {v && state && <StatusBar v={v} mode={state.mode} />}

      {state && open === "file" && <CaseFile state={state} onClose={() => setOpen(null)} />}
      {v && open === "vault" && <VaultSheet v={v} symbol={symbol} onClose={() => setOpen(null)} />}
      {v && open && typeof open === "object" && <JournalSheet v={v} symbol={symbol} initial={open.journal} onClose={() => setOpen(null)} />}
      {open === "talk" && <TalkSheet onClose={() => setOpen(null)} />}
    </div>
  );
}

export function App() {
  if (location.pathname.startsWith("/admin")) return <Admin />;
  // bare render of one week (used to generate the week thumbnails): /?capture=14
  const cap = new URLSearchParams(location.search).get("capture");
  if (cap !== null) return <BrainStage week={Number(cap)} total={40} born={Number(cap) >= 40} frozen className="fixed inset-0 !rounded-none !bg-transparent" />;
  return <Console />;
}
