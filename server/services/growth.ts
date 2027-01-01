import type { Stage } from "../../shared/types";
import { env } from "../env";
import { stageAt } from "../config/timeline";
import { getSettings } from "./settings";

/** What drives development: the vault (share of supply locked → weeks of gestation) or the clock. */
export const vaultMode = env.GROWTH_MODE === "vault";

/** Baby's stage right now. In vault mode it is unborn until week 40 has been reached. */
export function currentStage(age: number | null): Stage {
  if (!vaultMode) return stageAt(age);
  return getSettings().bornAt ? "NEWBORN" : "GESTATING";
}

export const isBorn = () => (vaultMode ? !!getSettings().bornAt : true);

/** Development seconds since birth (vault mode), or since launch (clock mode). */
export function ageSinceBirth(age: number): number {
  if (!vaultMode) return age;
  const b = getSettings().bornAgeS;
  return b === null ? 0 : Math.max(0, age - b);
}
