import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { TOTAL_WEEKS, WEEKS, sensesAt, weekDef } from "../config/gestation";
import { LIMITS } from "../config/limits";
import { SimWorld } from "../services/adapters/sim/world";

const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");

describe("gestation", () => {
  it("is 40 weeks: 20 forms, two stages each, in order", () => {
    expect(TOTAL_WEEKS).toBe(40);
    expect(WEEKS.map((w) => w.week)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(new Set(WEEKS.map((w) => w.form)).size).toBe(20);
    for (const w of WEEKS) {
      expect(w.formIndex).toBe(Math.ceil(w.week / 2));
      expect(w.stage).toBe(w.week % 2 === 1 ? 1 : 2);
      expect(w.note.length).toBeGreaterThan(10);
    }
    expect(weekDef(40).form).toBe("Birth");
  });
  it("every week says what can be sensed", () => {
    for (let w = 1; w <= TOTAL_WEEKS; w++) expect(sensesAt(w).length).toBeGreaterThan(5);
  });
  it("no week grants spending or proposing; speaking in public waits for birth", () => {
    const money = ["EXECUTE_BUYBACK", "EXECUTE_BURN", "PROPOSE_ACTION", "CLAIM_FEES"];
    for (const w of WEEKS) {
      for (const c of w.unlocks) expect(money).not.toContain(c);
      if (w.week < TOTAL_WEEKS) for (const c of ["CHAT_WEB", "POST_X", "REPLY_X"]) expect(w.unlocks).not.toContain(c);
    }
  });
});

describe("feeding is a fixed job behind the Guardian", () => {
  const feed = src("services/executor.ts");
  const body = feed.slice(feed.indexOf("export async function feedVault"));
  it("checks the kill switch, every spending limit and the Guardian before it buys", () => {
    const buy = body.indexOf(".buyback(");
    expect(buy).toBeGreaterThan(0);
    for (const needle of ["treasuryFrozen", "MIN_SECONDS_BETWEEN_BUYBACKS", "MAX_BUYBACK_SOL_PER_TX", "MAX_SPEND_SOL_PER_HOUR", "MAX_SPEND_SOL_PER_DAY", "evaluate("]) {
      const at = body.indexOf(needle);
      expect(at, needle).toBeGreaterThan(-1);
      expect(at, needle).toBeLessThan(buy);
    }
  });
  it("the vault service never signs or spends on its own, and the model is not involved in feeding", () => {
    const vault = src("services/vault.ts");
    expect(vault).not.toMatch(/\.buyback\(|\.lock\(|\.claimFees\(|TREASURY_PRIVATE_KEY/);
    expect(body).not.toMatch(/callJSON|callText|orchestrat/);
  });
  it("limits are unchanged by the vault", () => {
    expect(LIMITS.MAX_BUYBACK_SOL_PER_TX).toBeLessThanOrEqual(0.5);
    expect(LIMITS.MAX_SPEND_SOL_PER_DAY).toBeLessThanOrEqual(5);
  });
});

describe("sim fees", () => {
  it("trades accrue creator fees at the configured rate", () => {
    const w = new SimWorld(7);
    w.feeRate = 0.05;
    w.advance(1200);
    expect(w.feesAccrued).toBeGreaterThan(0);
    expect(w.feesAccrued).toBeCloseTo(w.applied.reduce((a, t) => a + t.sol, 0) * 0.05, 1);
  });
});
