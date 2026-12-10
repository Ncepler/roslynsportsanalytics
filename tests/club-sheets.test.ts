import { describe, expect, it } from "vitest";
import { clubDefenseSheet, clubOffenseSheet, toTSV } from "@/lib/sheets";
import type { PossessionLog } from "@/lib/gemini/log-types";
import { poss, shot } from "./helpers";

const log: PossessionLog = {
  possessions: [
    poss("roslyn", 0, 10, [shot("roslyn", 5, 2, true)], { context: "M" }),
    poss("roslyn", 20, 30, [shot("roslyn", 25, 3, false)], { context: "F" }),
    poss("opponent", 40, 50, [shot("opponent", 45, 3, true)], { context: "Z" }),
  ],
  scoreboard: [],
  warnings: [],
};
const all = () => true;

describe("club offense and defense sheets", () => {
  it("offense: Roslyn's possessions and stats by M, Z, F, then Team Totals", () => {
    const s = clubOffenseSheet(log, all);
    expect(s.header[0][0]).toBe("Offensive Possession #");
    expect(s.header[0]).toHaveLength(16);
    expect(s.rows.map((r) => r[1])).toEqual(["M", "Z", "F", null]);
    expect(s.rows[0].slice(0, 4)).toEqual([1, "M", 1, 1]); // 1 possession, 2-pt att 1, made 1
    expect(s.rows[3][0]).toBe("Team Totals:");
    expect(s.rows[3]).toHaveLength(16);
    expect(s.rows[3][15]).toBe(2); // total points
  });

  it("defense: the opponent's possessions and stats against Roslyn, same columns", () => {
    const s = clubDefenseSheet(log, all);
    expect(s.header[0][0]).toBe("Defensive Possession #");
    expect(s.rows[1].slice(0, 2)).toEqual([1, "Z"]);
    expect(s.rows[3][15]).toBe(3);
  });

  it("copies as tab-separated text with blanks for untracked stats", () => {
    const tsv = toTSV(clubOffenseSheet(log, (id) => id !== "assists"));
    expect(tsv).toContain("Offensive Possession #\tvs (M,Z,F)\t2-Point FG");
    const m = tsv.split("\n").find((l) => l.startsWith("1\tM"))!.split("\t");
    expect(m[10]).toBe(""); // Assists untracked: blank, never 0
  });
});
