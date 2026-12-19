// Development clock shared by server and client. Dependency-free.
//
// Baby's age is "development time". In live mode it equals real time. In simulation it runs faster:
//  - linear profile: development = real × SIM_SPEED
//  - arc profile:    a piecewise-linear warp, so the first hour plays at a watchable pace and each later
//                    milestone gets the same slice of real time; six days fit in one sitting.
// A profile is a list of knots [developmentSeconds, realSeconds] (both measured from launch, increasing),
// plus the rate used after the last knot.

export interface ClockProfile {
  kind: "live" | "linear" | "arc";
  knots: [number, number][];
  tailRate: number;
}

export function linearProfile(rate: number, kind: "live" | "linear" = rate === 1 ? "live" : "linear"): ClockProfile {
  return { kind, knots: [[0, 0]], tailRate: rate };
}

/**
 * Arc profile: first hour in `firstHourMin` real minutes, then every later milestone gap in `gapSec` real seconds.
 * `milestones` are development times (seconds) of the steps after the first hour.
 */
export function arcProfile(milestones: number[], firstHourMin: number, gapSec: number): ClockProfile {
  const knots: [number, number][] = [[0, 0], [3600, firstHourMin * 60]];
  let real = firstHourMin * 60;
  for (const m of [...new Set(milestones)].filter((m) => m > 3600).sort((a, b) => a - b)) {
    real += gapSec;
    knots.push([m, real]);
  }
  const [d1, r1] = knots[knots.length - 2];
  const [d2, r2] = knots[knots.length - 1];
  return { kind: "arc", knots, tailRate: (d2 - d1) / Math.max(1e-9, r2 - r1) };
}

/** real seconds since launch → development seconds */
export function devAt(p: ClockProfile, realS: number): number {
  if (realS <= 0) return realS * (p.knots.length > 1 ? (p.knots[1][0] - p.knots[0][0]) / (p.knots[1][1] - p.knots[0][1]) : p.tailRate);
  for (let i = 1; i < p.knots.length; i++) {
    const [d0, r0] = p.knots[i - 1];
    const [d1, r1] = p.knots[i];
    if (realS <= r1) return d0 + ((realS - r0) / (r1 - r0)) * (d1 - d0);
  }
  const [d, r] = p.knots[p.knots.length - 1];
  return d + (realS - r) * p.tailRate;
}

/** development seconds since launch → real seconds */
export function realAt(p: ClockProfile, devS: number): number {
  if (devS <= 0) return devS / rateAt(p, 0);
  for (let i = 1; i < p.knots.length; i++) {
    const [d0, r0] = p.knots[i - 1];
    const [d1, r1] = p.knots[i];
    if (devS <= d1) return r0 + ((devS - d0) / (d1 - d0)) * (r1 - r0);
  }
  const [d, r] = p.knots[p.knots.length - 1];
  return r + (devS - d) / p.tailRate;
}

/** development-seconds per real second at a development age */
export function rateAt(p: ClockProfile, devS: number): number {
  for (let i = 1; i < p.knots.length; i++) {
    const [d0, r0] = p.knots[i - 1];
    const [d1, r1] = p.knots[i];
    if (devS < d1) return (d1 - d0) / (r1 - r0);
  }
  return p.tailRate;
}

/** Human age for development seconds: "40 seconds", "12 minutes", "3 hours 5 min", "2 days 4 hours". */
export function humanAge(devS: number): string {
  const s = Math.max(0, devS);
  const m = Math.floor(s / 60);
  if (m < 1) return `${Math.floor(s)} second${Math.floor(s) === 1 ? "" : "s"}`;
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"}${m % 60 ? ` ${m % 60} min` : ""}`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"}${h % 24 ? ` ${h % 24} hour${h % 24 === 1 ? "" : "s"}` : ""}`;
}
