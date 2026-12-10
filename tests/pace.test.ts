import { describe, expect, it } from "vitest";
import { paceOfPlay } from "@/lib/derive/pace";
import type { PossessionLog } from "@/lib/gemini/log-types";
import { ev, poss, shot } from "./helpers";

const log = (possessions: PossessionLog["possessions"]): PossessionLog => ({ possessions, scoreboard: [], warnings: [] });

describe("pace of play", () => {
  it("measures start to first field goal attempt, ignoring free throws and later shots", () => {
    const l = log([
      poss("roslyn", 100, 120, [shot("roslyn", 108, 2, false), shot("roslyn", 115, 2, true)]), // 8s: offensive rebound, same possession
      poss("roslyn", 200, 230, [shot("roslyn", 222, 3, true)], { context: "F" }), // 22s
      poss("roslyn", 300, 310, [ev("turnover", "roslyn", 305)]), // no shot
      poss("roslyn", 400, 412, [shot("roslyn", 410, 1, true)]), // free throws only: no field goal attempt
      poss("opponent", 500, 515, [shot("opponent", 510, 2, true)]),
    ]);
    const s = paceOfPlay(l, "roslyn", "basketball");
    expect(s.possessions).toBe(4);
    expect(s.withShot).toBe(2);
    expect(s.noShot).toBe(2);
    expect(s.average).toBe(15);
    expect(s.median).toBe(15);
    expect(s.fastest).toBe(8);
    expect(s.slowest).toBe(22);
    expect(s.buckets.map((b) => b.count)).toEqual([1, 0, 1]);
    expect(s.byContext).toEqual([
      { context: "M", count: 1, average: 8 },
      { context: "F", count: 1, average: 22 },
    ]);
    expect(paceOfPlay(l, "opponent", "basketball").average).toBe(10);
  });

  it("drops times that cannot be right instead of guessing", () => {
    const l = log([poss("roslyn", 100, 300, [shot("roslyn", 250, 2, true)]), poss("roslyn", 400, 420, [shot("roslyn", 390, 2, true)])]);
    const s = paceOfPlay(l, "roslyn", "basketball");
    expect(s.dropped).toBe(2);
    expect(s.average).toBeNull();
    expect(s.median).toBeNull();
  });
});
