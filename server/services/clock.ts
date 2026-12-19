import { env, isSim } from "../env";
import { getSettings } from "./settings";
import { TIMELINE } from "../config/timeline";
import { arcProfile, devAt, humanAge, linearProfile, rateAt, realAt, type ClockProfile } from "../../shared/clock";

/**
 * Development clock. Live: real time. Sim: either linear (×SIM_SPEED) or the accelerated arc profile, which
 * compresses all six days into one sitting (first hour in SIM_ARC_FIRST_HOUR_MIN minutes, then
 * SIM_ARC_GAP_S real seconds per later milestone). Every server age is in development seconds.
 */
export const profile: ClockProfile = !isSim
  ? linearProfile(1, "live")
  : env.SIM_PROFILE === "arc"
    ? arcProfile(TIMELINE.map((s) => s.t), env.SIM_ARC_FIRST_HOUR_MIN, env.SIM_ARC_GAP_S)
    : linearProfile(env.SIM_SPEED, "linear");

export const isArc = profile.kind === "arc";

/** Nominal development rate (linear profiles); kept for display and older callers. */
export const speed = profile.kind === "arc" ? 1 : profile.tailRate;

export function launchMs(): number | null {
  const l = getSettings().launchAt;
  return l ? new Date(l).getTime() : null;
}

/** Age in development seconds; null before launch is set. Negative while gestating before a future launch. */
export function ageAt(nowMs = Date.now()): number | null {
  const l = launchMs();
  if (l === null) return null;
  return devAt(profile, (nowMs - l) / 1000);
}

export function isBorn(): boolean {
  const a = ageAt();
  return a !== null && a >= 0;
}

/** Current age in whole development seconds, or null if not born. */
export function ageS(): number | null {
  const a = ageAt();
  return a === null || a < 0 ? null : Math.floor(a);
}

/** Real milliseconds a development-time duration takes from now (at the current rate). */
export function realMs(babySeconds: number): number {
  return (babySeconds * 1000) / rateAt(profile, Math.max(0, ageAt() ?? 0));
}

/** Real time (ms since epoch) at which Baby reaches a development age. */
export function realTimeOfAge(devS: number): number | null {
  const l = launchMs();
  return l === null ? null : l + realAt(profile, devS) * 1000;
}

/**
 * Background loops have a floor in real time, so an accelerated arc can't turn "every 60 development seconds"
 * into dozens of calls per real second.
 */
export function loopMs(babySeconds: number, floorMs: number, arcFloorMs: number): number {
  return Math.max(isArc ? arcFloorMs : floorMs, realMs(babySeconds));
}

/** Development-time offset label, e.g. T+01:12, T+3h, Day 2. */
export function fmtT(devSeconds: number): string {
  const r = Math.max(0, Math.round(devSeconds));
  if (r >= 86400) return `Day ${Math.round(r / 86400)}`;
  const h = Math.floor(r / 3600);
  const mm = String(Math.floor((r % 3600) / 60)).padStart(2, "0");
  const ss = String(r % 60).padStart(2, "0");
  return h ? `T+${h}h${mm}m` : `T+${mm}:${ss}`;
}

/** Human age for a development-time duration ("12 minutes", "2 days 4 hours"). Matches what the site shows. */
export function fmtAge(devSeconds: number): string {
  return humanAge(devSeconds);
}
