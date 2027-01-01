import { humanAge } from "@shared/clock";

const pad = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, "0");

/** Development age → "38 minutes old", "2 days 4 hours old". */
export function ageLong(devS: number | null): string {
  if (devS === null || devS < 0) return "not born yet";
  return `${humanAge(devS)} old`;
}

/** Development age → compact "38m", "3h 12m", "2d 4h". */
export function ageShort(devS: number | null): string {
  if (devS === null) return "—";
  const s = Math.max(0, devS);
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${pad((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

/** Schedule offset → "at birth", "14 min", "2 hours", "day 3". */
export function atAge(devT: number): string {
  if (devT <= 0) return "Birth";
  if (devT < 3600) return `${Math.round(devT / 60)} min`;
  if (devT < 86400) return `${Math.round(devT / 3600)} hr`;
  return `Day ${Math.round(devT / 86400)}`;
}

/** Real seconds → "4m 09s" / "1h 04m" / "12s". */
export function fmtCountdown(sec: number | null): string {
  if (sec === null || !isFinite(sec)) return "—";
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (d) return `${d}d ${pad(h)}h`;
  if (h) return `${h}h ${pad(m)}m`;
  if (m) return `${m}m ${pad(r)}s`;
  return `${r}s`;
}

export function fmtUsd(v: number | null): string {
  if (v === null || v === undefined) return "—";
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  if (v < 0.01) return `$${v.toPrecision(3)}`;
  return `$${v.toFixed(2)}`;
}

export function fmtSol(v: number | null): string {
  return v === null || v === undefined ? "—" : `${v.toFixed(3)} SOL`;
}

export function shortSig(s: string | null, n = 6): string {
  if (!s) return "—";
  return s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s;
}

export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour12: false });
}

/** Token amounts → "12.08M", "430,101". */
export function fmtTok(v: number | null): string {
  if (v === null || v === undefined) return "—";
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  return Math.round(v).toLocaleString();
}
