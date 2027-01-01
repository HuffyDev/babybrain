import { env, isSim } from "../env";
import { FULL_ARC_T } from "../config/timeline";
import { ageAt, isArc, realTimeOfAge } from "./clock";
import { emit, markDirty } from "./events";
import { evaluateGoals } from "./goals";
import { queue } from "./queue";
import { resetSim } from "./reset";
import { getSettings, setSetting } from "./settings";
import { vaultMode } from "./growth";

/**
 * Simulation director (MODE=sim only):
 *  - SIM_AUTOSTART: if no run is in progress at boot, start one after SIM_GESTATION_S of visible gestation.
 *    An existing run is never restarted on boot: it resumes where the clock says it is (persisted launch time).
 *  - SIM_LOOP_HOLD_MIN > 0: once the arc has completed and been on show for that long, reset and start again.
 * Also closes goals whose deadline passed (live and sim).
 */
let timer: NodeJS.Timeout | null = null;
let busy = false;

export async function startSimRun(label: string) {
  await resetSim();
  const at = new Date(Date.now() + env.SIM_GESTATION_S * 1000).toISOString();
  await setSetting("launchAt", at);
  await emit({ type: "SYSTEM", source: "SYSTEM", message: `${label}: accelerated simulation started${isArc ? " (arc clock)" : ` (×${env.SIM_SPEED})`} · ${vaultMode ? "token launch" : "birth"} in ${env.SIM_GESTATION_S}s`, data: { launchAt: at } });
  markDirty();
  return at;
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    if (isSim && env.SIM_AUTOSTART && !getSettings().launchAt) await startSimRun("autostart");
    if (isSim && env.SIM_AUTOSTART && env.SIM_LOOP_HOLD_MIN > 0) {
      const bornAt = getSettings().bornAt;
      const end = vaultMode ? (bornAt ? new Date(bornAt).getTime() : null) : realTimeOfAge(FULL_ARC_T);
      if (end !== null && Date.now() > end + env.SIM_LOOP_HOLD_MIN * 60_000 && !queue.busy) await startSimRun("loop");
    }
    const age = ageAt();
    if (age !== null && age > 0) await evaluateGoals();
  } catch (e) {
    console.error("[sim] director error", e);
  } finally {
    busy = false;
  }
}

export function startSimDirector() {
  if (timer) return;
  void tick();
  timer = setInterval(() => void tick(), 3000);
}
