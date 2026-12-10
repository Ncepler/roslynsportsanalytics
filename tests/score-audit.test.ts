import { describe, expect, it } from "vitest";
import { auditScores } from "@/lib/derive/score-audit";
import type { Possession, PossessionLog } from "@/lib/gemini/log-types";

const shot = (team: "roslyn" | "opponent", t: number, points: 2 | 3, made: boolean) => ({ type: "shot" as const, team, videoTime: t, clock: null, player: null, points, made, description: "x" });
const poss = (team: "roslyn" | "opponent", t: number, events: Possession["events"], score: { roslyn: number; opponent: number } | null): Possession => ({
  team, quarter: "1", clockStart: null, clockEnd: null, videoStart: t, videoEnd: t + 10, context: null, events, confidence: "high", note: null, scoreAfter: score,
});
const logOf = (possessions: Possession[]): PossessionLog => ({ possessions, scoreboard: [], warnings: [] });

describe("auditScores", () => {
  it("leaves a log alone when every score matches", () => {
    const out = auditScores(logOf([poss("roslyn", 0, [shot("roslyn", 5, 2, true)], { roslyn: 2, opponent: 0 }), poss("opponent", 20, [shot("opponent", 25, 3, true)], { roslyn: 2, opponent: 3 })]));
    expect(out.possessions.every((p) => p.confidence === "high")).toBe(true);
    expect(out.warnings).toEqual([]);
    expect(out.scoreboard).toHaveLength(2);
  });
  it("flags a possession where the scoreboard went up but no made shot was logged", () => {
    const out = auditScores(logOf([poss("roslyn", 0, [], { roslyn: 0, opponent: 0 }), poss("roslyn", 20, [shot("roslyn", 25, 2, false)], { roslyn: 2, opponent: 0 })]));
    expect(out.possessions[1].confidence).toBe("low");
    expect(out.possessions[1].note).toContain("Scoreboard changed by 2");
    expect(out.warnings[0]).toContain("marked for review");
  });
  it("flags a logged make that the scoreboard did not count", () => {
    const out = auditScores(logOf([poss("roslyn", 0, [], { roslyn: 4, opponent: 4 }), poss("roslyn", 20, [shot("roslyn", 25, 3, true)], { roslyn: 4, opponent: 4 })]));
    expect(out.possessions[1].confidence).toBe("low");
  });
  it("flags a score that goes down, and skips possessions with no reading", () => {
    const out = auditScores(logOf([poss("roslyn", 0, [], { roslyn: 10, opponent: 8 }), poss("opponent", 20, [], null), poss("roslyn", 40, [], { roslyn: 6, opponent: 8 })]));
    expect(out.possessions[2].note).toContain("went down");
    expect(out.possessions[1].confidence).toBe("high");
  });
  it("never changes a logged shot", () => {
    const e = shot("roslyn", 25, 2, false);
    const out = auditScores(logOf([poss("roslyn", 0, [], { roslyn: 0, opponent: 0 }), poss("roslyn", 20, [e], { roslyn: 2, opponent: 0 })]));
    expect(out.possessions[1].events[0]).toEqual(e);
  });
});
