import type { ReactNode } from "react";

/** Editorial section header: small kicker, serif title, one-line lede. */
export function SectionHead({ id, kicker, title, lede, aside }: { id: string; kicker: string; title: string; lede?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-[46rem]">
        <div className="kicker">{kicker}</div>
        <h2 id={id} className="display mt-3 text-[clamp(2rem,4.4vw,3.4rem)] text-ink">
          {title}
        </h2>
        {lede && <p className="mt-4 text-[17px] leading-relaxed text-dim">{lede}</p>}
      </div>
      {aside}
    </header>
  );
}

export function SourceBadge({ source }: { source: "BABY" | "SYSTEM" | "GUARDIAN" | "HUMAN" }) {
  const cls = {
    BABY: "bg-blue/15 text-blue2 border-blue/40",
    SYSTEM: "text-dim border-line2",
    GUARDIAN: "text-cyan border-cyan/35",
    HUMAN: "bg-alarm/15 text-alarm border-alarm/50",
  }[source];
  return <span className={`inline-flex h-[20px] shrink-0 items-center rounded-full border px-2 font-mono text-[10px] leading-none tracking-[0.08em] ${cls}`}>{source.toLowerCase()}</span>;
}

type IconName = "lock" | "copy" | "check" | "ext" | "menu" | "close" | "send" | "down" | "shield";

export function Icon({ name, className = "h-4 w-4" }: { name: IconName; className?: string }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths: Record<IconName, ReactNode> = {
    lock: (<><rect {...p} x="5" y="11" width="14" height="10" rx="2" /><path {...p} d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
    copy: (<><rect {...p} x="8" y="8" width="12" height="12" rx="2" /><path {...p} d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" /></>),
    check: <path {...p} d="m5 12 5 5 9-10" />,
    ext: <path {...p} d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
    menu: <path {...p} d="M4 7h16M4 12h16M4 17h16" />,
    close: <path {...p} d="M6 6l12 12M18 6 6 18" />,
    send: <path {...p} d="M4 12 20 4l-6 16-3-7-7-1Z" />,
    down: <path {...p} d="M12 5v14M6 13l6 6 6-6" />,
    shield: (<><path {...p} d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" /><path {...p} d="m9 12 2 2 4-4" /></>),
  };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {paths[name]}
    </svg>
  );
}
