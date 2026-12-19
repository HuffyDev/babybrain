import { describe, expect, it } from "vitest";
import { requireCap, CapabilityLockedError, hasCap } from "../services/capabilities";
import { SimWorld } from "../services/adapters/sim/world";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ARC, TIMELINE, brainLevelAt, stageAt } from "../config/timeline";
import { EXTERNAL_CAPABILITIES, NARRATIVE_CAPABILITIES } from "../../shared/types";

describe("capability gating", () => {
  it("a locked capability throws", () => {
    expect(hasCap("EXECUTE_BUYBACK")).toBe(false);
    expect(() => requireCap("EXECUTE_BUYBACK")).toThrow(CapabilityLockedError);
  });
});

describe("timeline", () => {
  it("has 30 wired steps before the hour, a wired later life, and unique ids", () => {
    expect(TIMELINE.filter((s) => s.wired && s.t < 3600)).toHaveLength(30);
    expect(TIMELINE.filter((s) => s.t >= 3600).length).toBeGreaterThanOrEqual(10);
    expect(TIMELINE.every((s) => s.wired)).toBe(true);
    expect(new Set(TIMELINE.map((s) => s.id)).size).toBe(TIMELINE.length);
    for (const s of TIMELINE.filter((s) => s.t > 3600)) expect(s.journal).toBe(true);
  });
  it("stage progression follows the arc", () => {
    expect(stageAt(null)).toBe("GESTATING");
    expect(stageAt(-5)).toBe("GESTATING");
    expect(stageAt(0)).toBe("NEWBORN");
    expect(stageAt(14 * 60)).toBe("INFANT");
    expect(stageAt(3600)).toBe("TODDLER");
    expect(stageAt(86400)).toBe("CHILD");
    expect(stageAt(4 * 86400)).toBe("AWARE");
    expect(stageAt(6 * 86400)).toBe("AWARE");
  });
  it("every stage has an arc phase, in order", () => {
    expect(ARC.map((p) => p.stage)).toEqual(["GESTATING", "NEWBORN", "INFANT", "TODDLER", "CHILD", "AWARE"]);
  });
  it("brain grows monotonically from birth to six days", () => {
    let prev = -1;
    for (const t of [0, 60, 600, 840, 3600, 7200, 86400, 3 * 86400, 6 * 86400]) {
      const v = brainLevelAt(t);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    expect(brainLevelAt(null)).toBe(0);
    expect(brainLevelAt(6 * 86400)).toBe(1);
  });
});

describe("narrative milestones never grant financial authority or external actions", () => {
  it("no step after the first hour unlocks an external capability", () => {
    for (const s of TIMELINE.filter((s) => s.t >= 3600)) {
      for (const c of s.unlocks) {
        expect(EXTERNAL_CAPABILITIES).not.toContain(c);
        expect(NARRATIVE_CAPABILITIES).toContain(c);
      }
    }
  });
  it("guardian limits, proposals and the executor never read a narrative capability", () => {
    for (const f of ["config/limits.ts", "services/guardian.ts", "services/proposals.ts", "services/executor.ts", "services/flows.ts", "services/adapters/live/executor.ts"]) {
      const src = readFileSync(path.resolve(__dirname, "..", f), "utf8");
      for (const c of NARRATIVE_CAPABILITIES) expect(src, `${f} mentions ${c}`).not.toContain(c);
    }
  });
  it("later-life task handlers never post, reply, propose or execute", () => {
    const src = readFileSync(path.resolve(__dirname, "../services/tasks/index.ts"), "utf8");
    const later = src.slice(src.indexOf("// ── LATER LIFE"), src.indexOf("async function behaviourStats"));
    expect(later.length).toBeGreaterThan(1000);
    for (const forbidden of ["postToX", "replyOnX", "postIfChosen", "createProposal", "reviewAndExecute", "decideAndAct", "allow: { post", "allow: { reply", "allow: { propose"])
      expect(later, forbidden).not.toContain(forbidden);
  });
});

describe("sim world", () => {
  it("is deterministic for a seed and replays treasury buys identically", () => {
    const a = new SimWorld(7);
    const b = new SimWorld(7);
    a.advance(600);
    a.treasuryBuy(0.2, 650, "X");
    a.advance(1200);
    b.treasuryBuy(0.2, 650, "X");
    b.advance(1200);
    expect(a.priceSol).toBeCloseTo(b.priceSol, 15);
    expect(a.holderList().length).toBe(b.holderList().length);
    expect(a.treasurySol).toBeCloseTo(b.treasurySol, 12);
  });
  it("contains the scripted dump before T+8 and whale before T+36", () => {
    const w = new SimWorld(1337);
    w.advance(480);
    const sells = w.applied.filter((t) => t.side === "sell").sort((x, y) => y.sol - x.sol);
    expect(sells[0].wallet).toBe(w.dumperWallet);
    w.advance(2160);
    expect(w.applied.some((t) => t.wallet === w.whaleWallet && t.sol === 12)).toBe(true);
  });
  it("refuses to overspend the sim treasury", () => {
    expect(() => new SimWorld(1).treasuryBuy(1000, 10)).toThrow();
  });
});
