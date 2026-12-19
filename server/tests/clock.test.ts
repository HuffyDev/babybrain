import { describe, expect, it } from "vitest";
import { arcProfile, devAt, humanAge, linearProfile, rateAt, realAt } from "../../shared/clock";
import { TIMELINE, FULL_ARC_T } from "../config/timeline";
import { GOAL_METRICS } from "../services/llm";

describe("development clock", () => {
  const arc = arcProfile(TIMELINE.map((s) => s.t), 6, 60);

  it("linear profile is real time × rate", () => {
    const p = linearProfile(10);
    expect(devAt(p, 60)).toBe(600);
    expect(realAt(p, 600)).toBe(60);
    expect(devAt(linearProfile(1), -30)).toBe(-30);
  });

  it("arc profile plays the first hour in 6 minutes and each later milestone a minute apart", () => {
    expect(devAt(arc, 360)).toBeCloseTo(3600, 6);
    const later = [...new Set(TIMELINE.filter((s) => s.t > 3600).map((s) => s.t))].sort((a, b) => a - b);
    later.forEach((t, i) => expect(realAt(arc, t)).toBeCloseTo(360 + 60 * (i + 1), 6));
    // the whole six-day arc fits in one sitting
    expect(realAt(arc, FULL_ARC_T) / 60).toBeLessThan(20);
  });

  it("is monotonic and round-trips", () => {
    let prev = -Infinity;
    for (let r = -10; r < 1300; r += 7) {
      const d = devAt(arc, r);
      expect(d).toBeGreaterThan(prev);
      prev = d;
      expect(realAt(arc, d)).toBeCloseTo(r, 4);
    }
    expect(rateAt(arc, 100)).toBeCloseTo(10, 6);
    expect(rateAt(arc, 2 * 86400)).toBeGreaterThan(1000);
  });

  it("formats human ages", () => {
    expect(humanAge(40)).toBe("40 seconds");
    expect(humanAge(720)).toBe("12 minutes");
    expect(humanAge(3600 * 3 + 300)).toBe("3 hours 5 min");
    expect(humanAge(86400 * 2 + 3600 * 4)).toBe("2 days 4 hours");
  });
});

describe("goals are bounded", () => {
  it("only non-financial metrics exist", () => {
    expect([...GOAL_METRICS].sort()).toEqual(["journal_entries", "memories", "people_known", "questions_asked", "words_learned"]);
    for (const m of GOAL_METRICS) expect(m).not.toMatch(/sol|buy|sell|treasury|trade|price|post/i);
  });
});
