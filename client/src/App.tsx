import { useEffect, useState } from "react";
import { useStore } from "./store";
import { Hero } from "./components/Hero";
import { Journal } from "./components/Journal";
import { Development } from "./components/Development";
import { Chat } from "./components/Chat";
import { Activity } from "./components/Activity";
import { Proof } from "./components/Proof";
import { Admin } from "./components/Admin";
import { Icon, SourceBadge } from "./components/ui";

const NAV: [string, string][] = [
  ["Journal", "#journal"],
  ["Development", "#development"],
  ["Talk", "#talk"],
  ["Activity", "#activity"],
  ["Proof", "#proof"],
];

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
      <circle cx="16" cy="16" r="15" fill="#0a1122" stroke="#3d7bff" strokeOpacity=".5" />
      <path d="M9.5 17c0-4.4 3-7.5 6.8-7.5 3.6 0 6.2 2.6 6.2 6 0 3.2-2.3 5.5-5.2 5.5-2.4 0-4-1.6-4-3.6 0-1.7 1.2-2.9 2.8-2.9" fill="none" stroke="#7aa5ff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function Header() {
  const connected = useStore((s) => s.connected);
  const mode = useStore((s) => s.state?.mode);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-void/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-6 px-5 sm:px-8">
        <a href="#top" className="flex shrink-0 items-center gap-2.5" aria-label="Baby Brain, back to top">
          <Mark />
          <span className="serif text-[21px] tracking-[-0.01em] text-ink">Baby Brain</span>
        </a>
        <nav aria-label="Sections" className="ml-4 hidden items-center gap-7 lg:flex">
          {NAV.map(([label, href]) => (
            <a key={label} href={href} className="text-[14px] text-dim transition hover:text-ink">
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          {mode === "sim" && (
            <span className="hidden items-center gap-2 rounded-full border border-amber/40 px-3 py-1 text-[12px] text-amber sm:inline-flex" title="Simulated market and social data, accelerated time">
              Simulation
            </span>
          )}
          <span className="inline-flex items-center gap-2 text-[13px] text-dim" aria-live="polite" title={connected ? "Live connection" : "Reconnecting"}>
            <span className={`dot ${connected ? "dot-live text-blue" : "text-alarm"}`} />
            <span className="hidden sm:inline">{connected ? "Live" : "Reconnecting"}</span>
          </span>
          <button className="btn h-10 min-h-0 w-10 justify-center px-0 lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
            <Icon name={open ? "close" : "menu"} />
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Sections" className="fade-up border-t border-line bg-void lg:hidden">
          <ul className="mx-auto max-w-[1360px] divide-y divide-line px-5">
            {NAV.map(([label, href]) => (
              <li key={label}>
                <a href={href} onClick={() => setOpen(false)} className="block py-4 text-[17px] text-silver hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}

export function App() {
  if (location.pathname.startsWith("/admin")) return <Admin />;
  return (
    <>
      <a href="#journal" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-void">
        Skip to the journal
      </a>
      <Header />
      <main>
        <Hero />
        <Journal />
        <Development />
        <Chat />
        <Activity />
        <Proof />
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-[1360px] gap-6 px-5 py-10 text-[13px] text-dim sm:px-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {(["BABY", "SYSTEM", "GUARDIAN", "HUMAN"] as const).map((s) => (
                <span key={s} className="inline-flex items-center gap-2">
                  <SourceBadge source={s} />
                  {{ BABY: "written by the model", SYSTEM: "automation", GUARDIAN: "risk engine", HUMAN: "operator override" }[s]}
                </span>
              ))}
            </div>
            <p className="max-w-2xl leading-relaxed text-mute">
              Brain surface derived from the MNI ICBM152 2009c template (Copyright © 1993–2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological Institute, McGill
              University), via TemplateFlow. Self-awareness here is a fictional milestone, described only through what Baby observably does.
            </p>
          </div>
          <p className="text-mute">Not financial advice. Baby doesn't predict prices.</p>
        </div>
      </footer>
    </>
  );
}
