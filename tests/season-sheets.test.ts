import { describe, expect, it } from "vitest";
import { cellNumber, checkTable, draftsFromWorkbook, tablesOnTab } from "@/lib/season-sheets/parse-xlsx";
import { draftsFromPicture } from "@/lib/season-sheets/read-picture";
import { efficiency, metricsOf, seasonAverage, series, totalsOf, type SheetGame } from "@/lib/season-sheets/metrics";
import { sheetSaveBody } from "@/lib/db/schemas";

// The club's sheet laid out as in the screenshot: title row, header rows, M / Z / F rows, Team Totals.
const offenseTab = (poss: [number | null, number | null, number | null], mRow: (number | null)[], name = "Roslyn Offense") => [
  [name, "NAME -"],
  [],
  ["Offensive Possession #", "vs (M,Z,F)", "2-Point FG", null, "3-Point FG", null, "Free Throw", null, "Rebounds", null, "Assists", "Steals", "Blocks", "Turnovers", "Fouls", "Total Points"],
  [null, null, "Att.", "Made", "Att.", "Made", "Att.", "Made", "Off.", "Def."],
  [poss[0], "M", ...mRow],
  [poss[1], "Z", null, null, null, null, null, null, null, null, null, null, null, null, null, null],
  [poss[2], "F", 2, 1, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 2],
  ["Team Totals:"],
];
// M row: 2PA 10, 2PM 5, 3PA 6, 3PM 2, FTA 4, FTM 3, OREB 3, DREB 7, AST 4, STL 2, BLK 1, TO 5, F 6, points = 2*5+3*2+3 = 19
const M = [10, 5, 6, 2, 4, 3, 3, 7, 4, 2, 1, 5, 6, 19];

describe("reading the club's sheets from a workbook", () => {
  it("finds the M, Z, F rows and the 14 stat columns by their printed headers", () => {
    const [t] = tablesOnTab({ name: "Port 1", data: offenseTab([52, null, 9], M) });
    expect(t.kind).toBe("offense");
    expect(t.table.M.possessions).toBe(52);
    expect(t.table.M.fg2m).toBe(5);
    expect(t.table.M.points).toBe(19);
    expect(t.table.Z.possessions).toBeNull(); // blank stays null, never 0
    expect(t.table.F.fg3m).toBe(0);
  });

  it("says Defense for a defensive table and skips blank template tabs", () => {
    const def = offenseTab([30, 20, 5], M, "Roslyn Defense").map((r, i) => (i === 2 ? ["Defensive Possession #", ...r.slice(1)] : r));
    const blank = [["Roslyn Offense"], ["Offensive Possession #", "vs"], [null, null, "Att."], [null, "M"], [null, "Z"], [null, "F"]];
    const { drafts, skipped } = draftsFromWorkbook([
      { name: "Port 1", data: offenseTab([52, null, 9], M) },
      { name: "Port 1", data: def },
      { name: "Template", data: blank },
    ]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].label).toBe("Port 1");
    expect(drafts[0].offense?.M.possessions).toBe(52);
    expect(drafts[0].defense?.M.possessions).toBe(30);
    expect(skipped).toEqual(["Template"]);
  });

  it("never reads the tracker's name cell", () => {
    const json = JSON.stringify(draftsFromWorkbook([{ name: "G", data: offenseTab([1, 1, 1], M).map((r, i) => (i === 0 ? ["Roslyn Offense", "NAME - Jane Smith"] : r)) }]));
    expect(json).not.toContain("Jane");
  });

  it("flags numbers that do not add up but leaves them as typed", () => {
    const bad = [...M.slice(0, 13), 25];
    const [t] = tablesOnTab({ name: "G", data: offenseTab([52, null, 9], bad) });
    expect(t.table.M.points).toBe(25);
    expect(checkTable(t.table, "Offense", "G").join(" ")).toContain("makes add up to 19");
    const over = tablesOnTab({ name: "G", data: offenseTab([1, 1, 1], [4, 5, ...M.slice(2)]) })[0].table;
    expect(checkTable(over, "Offense", "G").join(" ")).toContain("2-point made is more than attempts");
  });

  it("reads numbers only from real numbers", () => {
    expect(cellNumber("12")).toBe(12);
    expect(cellNumber("abc")).toBeNull();
    expect(cellNumber(-3)).toBeNull();
    expect(cellNumber(99999)).toBeNull();
    expect(cellNumber(null)).toBeNull();
  });
});

describe("reading a picture", () => {
  it("makes one draft per game name read off the picture, and drops untitled tables", () => {
    const row = (vs: string, p: number | null) => ({ vs, possessions: p, fg2a: 10, fg2m: 5, fg3a: 6, fg3m: 2, fta: 4, ftm: 3, oreb: 3, dreb: 7, ast: 4, stl: 2, blk: 1, tov: 5, fouls: 6, points: 19 });
    const ds = draftsFromPicture(JSON.stringify({ tables: [
      { game: "Port 1", kind: "offense", rows: [row("M", 40), row("Z", null), row("F", 8)] },
      { game: "port 1", kind: "defense", rows: [row("M", 30)] },
      { game: "Other 2", kind: null, rows: [row("M", 1)] },
      { game: null, kind: "offense", rows: [row("M", 5)] },
    ] }));
    expect(ds).toHaveLength(3);
    expect(ds[0].label).toBe("Port 1");
    expect(ds[0].source).toBe("picture");
    expect(ds[0].offense?.M.possessions).toBe(40);
    expect(ds[0].offense?.Z.possessions).toBeNull();
    expect(ds[0].defense?.M.possessions).toBe(30);
    expect(ds[1].flags.join(" ")).toContain("wasn't titled");
    expect(ds[2].label).toBe("");
  });
});

describe("season numbers", () => {
  const game = (label: string, position: number, m: (number | null)[], poss: number): SheetGame => {
    const t = tablesOnTab({ name: label, data: offenseTab([poss, null, 9], m) })[0].table;
    return { id: label, label, position, offense: t, defense: null, source: "sheet", updatedAt: null };
  };

  it("adds up the rows itself and works out efficiency and percentages in code", () => {
    const g = game("A", 0, M, 50);
    const tot = totalsOf(g.offense!);
    expect(tot.possessions).toBe(50 + 9);
    expect(tot.points).toBe(19 + 2);
    expect(efficiency(tot)).toBe(Math.round(((21 * 100) / 59) * 10) / 10);
    const m = metricsOf(g.offense!);
    expect(m.fg3Pct).toBe(Math.round((2 / 7) * 1000) / 10); // 3PM 2 of 7 attempts (6 + F row's 1)
    expect(m.rebounds).toBe(3 + 7 + 1);
  });

  it("orders games by position, drops games missing a number, and averages", () => {
    const games = [game("C", 2, M, 60), game("A", 0, M, 50), { ...game("B", 1, M, 50), offense: null }];
    const s = series(games, "offense", (x) => x.efficiency);
    expect(s.map((p) => p.label)).toEqual(["A", "C"]);
    expect(seasonAverage(s)).not.toBeNull();
    expect(seasonAverage(s.slice(0, 1))).toBeNull();
  });
});

describe("saving", () => {
  const line = { possessions: 5, fg2a: 1, fg2m: 1, fg3a: 0, fg3m: 0, fta: 0, ftm: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fouls: 0, points: 2 };
  const table = { M: line, Z: line, F: line };
  const id = "11111111-1111-4111-8111-111111111111";
  it("accepts numbers only and refuses extra fields, duplicate names and empty games", () => {
    expect(sheetSaveBody.safeParse({ team_id: id, games: [{ label: "A", offense: table, defense: null }] }).success).toBe(true);
    expect(sheetSaveBody.safeParse({ team_id: id, games: [{ label: "A", offense: { ...table, M: { ...line, name: "x" } }, defense: null }] }).success).toBe(false);
    expect(sheetSaveBody.safeParse({ team_id: id, games: [{ label: "A", offense: table, defense: null }, { label: "a", offense: table, defense: null }] }).success).toBe(false);
    expect(sheetSaveBody.safeParse({ team_id: id, games: [{ label: "A", offense: null, defense: null }] }).success).toBe(false);
    expect(sheetSaveBody.safeParse({ team_id: id, games: [{ label: "A", offense: { ...table, M: { ...line, points: "5" } }, defense: null }] }).success).toBe(false);
  });
});

import { combineSheetGames, mergeForSave, normalizeName } from "@/lib/season-sheets/merge";
import { sheetTablesFromLog } from "@/lib/season-sheets/from-log";
import { poss, shot } from "./helpers";

describe("uploading the same workbook again and again", () => {
  const t = (n: number) => tablesOnTab({ name: "G", data: offenseTab([n, null, 9], M) })[0].table;
  const def = tablesOnTab({ name: "G", data: offenseTab([30, 20, 5], M) })[0].table;

  it("a repeat of an unchanged game is 'same', a new name is 'new', a changed number is 'changed'", () => {
    expect(mergeForSave(undefined, { offense: t(52), defense: null }).status).toBe("new");
    expect(mergeForSave({ offense: t(52), defense: null }, { offense: t(52), defense: null }).status).toBe("same");
    expect(mergeForSave({ offense: t(52), defense: null }, { offense: t(53), defense: null }).status).toBe("changed");
  });

  it("an Offense-only upload keeps the Defense table that was saved before", () => {
    const m = mergeForSave({ offense: t(52), defense: def }, { offense: t(60), defense: null });
    expect(m.status).toBe("changed");
    expect(m.defense).toBe(def);
    expect(mergeForSave({ offense: t(52), defense: def }, { offense: null, defense: def }).status).toBe("same");
  });

  it("matches names ignoring capitals and spacing", () => {
    expect(normalizeName("Port  Washington 1")).toBe(normalizeName("port washington 1"));
  });
});

describe("games the AI filled in", () => {
  it("become the same Offense / Defense tables, blank when a stat wasn't tracked", () => {
    const log = { possessions: [poss("roslyn", 0, 10, [shot("roslyn", 5, 3, true)], { context: "M" }), poss("opponent", 20, 30, [shot("opponent", 25, 2, true)], { context: "Z" })], scoreboard: [], warnings: [] };
    const { offense, defense } = sheetTablesFromLog(log, ["shots"]);
    expect(offense.M.possessions).toBe(1);
    expect(offense.M.fg3m).toBe(1);
    expect(offense.M.points).toBe(3);
    expect(offense.M.ast).toBeNull(); // assists not tracked: blank, never 0
    expect(defense.Z.fg2m).toBe(1);
  });

  it("an analyzed game is hidden when an uploaded sheet already has that opponent, and listed otherwise", () => {
    const base = { offense: null, defense: null, updatedAt: null };
    const up = [{ id: "u1", label: "Port Washington 1", position: 0, source: "sheet" as const, ...base }];
    const ai = [
      { id: "a1", label: "Port Washington 2026-12-01", opponent: "Port Washington", position: 0, source: "ai" as const, ...base },
      { id: "a2", label: "Hicksville 2026-12-05", opponent: "Hicksville", position: 1, source: "ai" as const, ...base },
    ];
    const { games, hidden } = combineSheetGames(up, ai);
    expect(hidden).toBe(1);
    expect(games.map((g) => g.id)).toEqual(["u1", "a2"]);
    expect(games[1].position).toBeGreaterThan(games[0].position);
  });
});
