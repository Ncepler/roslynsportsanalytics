// A game analyzed by the AI, shown in the same Offense / Defense form as the club's hand-filled sheets, so the season
// graphs can use it once uploads are no longer needed. Same numbers as the "Club sheets" block on the game page.
// Defense is the opponent's possessions and stats against Roslyn (the open question in CLAUDE.md section 23).

import { summaryByContext, type StatLine } from "@/lib/derive";
import type { PossessionLog, Team } from "@/lib/gemini/log-types";
import { CONTEXTS, type SheetLine, type SheetTable } from "./types";

function lineOf(l: StatLine, on: (id: string) => boolean): SheetLine {
  const v = (id: string, n: number) => (on(id) ? n : null);
  return {
    possessions: l.possessions,
    fg2a: v("shots", l.fg2.att), fg2m: v("shots", l.fg2.made),
    fg3a: v("shots", l.fg3.att), fg3m: v("shots", l.fg3.made),
    fta: v("shots", l.ft.att), ftm: v("shots", l.ft.made),
    oreb: v("rebounds", l.offReb), dreb: v("rebounds", l.defReb),
    ast: v("assists", l.assists), stl: v("steals", l.steals), blk: v("blocks", l.blocks),
    tov: v("turnovers", l.turnovers), fouls: v("fouls", l.fouls),
    points: v("shots", l.points),
  };
}

function tableOf(log: PossessionLog, team: Team, on: (id: string) => boolean): SheetTable {
  const s = summaryByContext(log, team);
  const rows = Object.fromEntries(s.rows.map((r) => [r.context, lineOf(r.line, on)]));
  return Object.fromEntries(CONTEXTS.map((c) => [c, rows[c]])) as SheetTable;
}

export function sheetTablesFromLog(log: PossessionLog, statIds: string[]): { offense: SheetTable; defense: SheetTable } {
  const on = (id: string) => statIds.includes(id);
  return { offense: tableOf(log, "roslyn", on), defense: tableOf(log, "opponent", on) };
}
