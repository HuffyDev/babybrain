import type { ReactNode } from "react";

export function SourceBadge({ source }: { source: "BABY" | "SYSTEM" | "GUARDIAN" | "HUMAN" }) {
  const cls = {
    BABY: "bg-blue/15 text-blue2 border-blue/40",
    SYSTEM: "text-dim border-line2",
    GUARDIAN: "text-cyan border-cyan/35",
    HUMAN: "bg-alarm/15 text-alarm border-alarm/50",
  }[source];
  return <span className={`inline-flex h-[20px] shrink-0 items-center rounded-full border px-2 font-mono text-[10px] leading-none tracking-[0.08em] ${cls}`}>{source.toLowerCase()}</span>;
}

type IconName = "lock" | "copy" | "check" | "ext" | "menu" | "close" | "send" | "down" | "shield" | "scan" | "grid" | "book" | "pen";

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
    scan: (<><path {...p} d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path {...p} d="M8.5 13c0-2.5 1.6-4.2 3.8-4.2 2 0 3.5 1.5 3.5 3.4 0 1.8-1.3 3.1-3 3.1-1.3 0-2.2-.9-2.2-2" /></>),
    grid: (<><rect {...p} x="4" y="4" width="7" height="7" rx="1" /><rect {...p} x="13" y="4" width="7" height="7" rx="1" /><rect {...p} x="4" y="13" width="7" height="7" rx="1" /><rect {...p} x="13" y="13" width="7" height="7" rx="1" /></>),
    book: <path {...p} d="M6 4h11a1 1 0 0 1 1 1v15H7a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1ZM9 8h6M9 12h6" />,
    pen: <path {...p} d="M4 20l1-4L16 5l3 3L8 19l-4 1ZM14 7l3 3" />,
    shield: (<><path {...p} d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" /><path {...p} d="m9 12 2 2 4-4" /></>),
  };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {paths[name]}
    </svg>
  );
}
