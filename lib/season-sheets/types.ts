// The club's hand-filled "Roslyn Offense" / "Roslyn Defense" sheets, one tab per game (CLAUDE.md section 23).
// Numbers only: the tracker's name cell and anything else on the sheet is never read or stored.

export const CONTEXTS = ["M", "Z", "F"] as const;
export type SheetContext = (typeof CONTEXTS)[number];

/** The columns after "vs", in sheet order: 2-point att/made, 3-point att/made, free throw att/made, rebounds off/def, assists, steals, blocks, turnovers, fouls, total points. */
export const LINE_KEYS = ["fg2a", "fg2m", "fg3a", "fg3m", "fta", "ftm", "oreb", "dreb", "ast", "stl", "blk", "tov", "fouls", "points"] as const;
export type LineKey = (typeof LINE_KEYS)[number];

/** One row of a sheet (against man, zone or fast break). null = blank or unreadable, never 0. */
export type SheetLine = { possessions: number | null } & Record<LineKey, number | null>;
export type SheetTable = Record<SheetContext, SheetLine>;
export type SheetKind = "offense" | "defense";

export const MAX_CELL = 2000;

export const blankLine = (): SheetLine => ({ possessions: null, ...(Object.fromEntries(LINE_KEYS.map((k) => [k, null])) as Record<LineKey, null>) });
export const blankTable = (): SheetTable => ({ M: blankLine(), Z: blankLine(), F: blankLine() });

export const tableHasNumbers = (t: SheetTable) => CONTEXTS.some((c) => Object.values(t[c]).some((v) => v !== null));

/** What the review screen shows and the save route accepts for one game. */
export type SheetGameDraft = {
  label: string;
  offense: SheetTable | null;
  defense: SheetTable | null;
  flags: string[];
  source: "xlsx" | "picture";
};

export const KIND_LABEL: Record<SheetKind, string> = { offense: "Roslyn Offense", defense: "Roslyn Defense" };
