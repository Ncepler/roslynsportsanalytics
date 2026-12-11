// A picture or PDF of one filled-in sheet tab, read by Gemini. Gemini only copies the digits it sees (null when blank or
// unclear); code checks them (checkTable), and a person reviews before anything is saved. The picture is never kept.

import { z } from "zod";
import { cellNumber } from "./parse-xlsx";
import { blankLine, blankTable, CONTEXTS, LINE_KEYS, tableHasNumbers, type SheetGameDraft, type SheetKind } from "./types";

const nullable = (type: string, extra: Record<string, unknown> = {}) => ({ type: [type, "null"], ...extra });
const count = (what: string) => nullable("integer", { description: `${what}, exactly as written in the cell, or null if the cell is empty or unreadable.` });

export const SHEET_PICTURE_SCHEMA = {
  type: "object",
  properties: {
    tables: {
      type: "array",
      items: {
        type: "object",
        properties: {
          game: nullable("string", { description: "Which game this table is for, copied exactly as printed: the selected (highlighted) tab name in the tab bar at the bottom of the screenshot or page, or a title above the table. Every table in the same screenshot normally shares it. null if no game name is visible." }),
          kind: nullable("string", { enum: ["offense", "defense", null], description: "offense if the table is titled Roslyn Offense / Offensive Possession #, defense if Roslyn Defense / Defensive Possession #, null if neither is printed." }),
          rows: {
            type: "array",
            items: {
              type: "object",
              properties: {
                vs: nullable("string", { enum: ["M", "Z", "F", null], description: "The big letter in the 'vs' column." }),
                possessions: count("The possession number in the first column"),
                fg2a: count("2-Point FG Att."),
                fg2m: count("2-Point FG Made"),
                fg3a: count("3-Point FG Att."),
                fg3m: count("3-Point FG Made"),
                fta: count("Free Throw Att."),
                ftm: count("Free Throw Made"),
                oreb: count("Rebounds Off."),
                dreb: count("Rebounds Def."),
                ast: count("Assists"),
                stl: count("Steals"),
                blk: count("Blocks"),
                tov: count("Turnovers"),
                fouls: count("Fouls"),
                points: count("Total Points"),
              },
              required: ["vs", "possessions", ...LINE_KEYS],
            },
          },
        },
        required: ["game", "kind", "rows"],
      },
    },
  },
  required: ["tables"],
};

export const SHEET_PICTURE_PROMPT = [
  "This is a picture or PDF of the club's hand-filled basketball stat sheet: 'Roslyn Offense' and/or 'Roslyn Defense'.",
  "Each table has rows for M, Z and F (the big letters in the 'vs' column) and a 'Team Totals' row. Return one entry per table you can see.",
  "Copy only the numbers that are written in the cells. Leave a cell null if it is empty, cut off or you cannot read the digits. Never guess, never fill in a likely value, never add anything up, and ignore the Team Totals row.",
  "Look through the WHOLE picture or every page. At the bottom of each page or screenshot there is usually a tab bar (or a title) naming the game the numbers are for, such as an opponent's name and a number: copy it exactly into 'game' for every table on that page. If the picture shows more than one game, return each game's tables with its own 'game'.",
  "Read the digits row by row, column by column, and keep each number under the right column heading. Do not return any text other than the fields asked for.",
].join("\n");

/** Second look: the same picture plus the first reading, asked to check every cell and fix only what does not match. */
export function sheetVerifyPrompt(firstReading: string): string {
  return [
    SHEET_PICTURE_PROMPT,
    "",
    "A first reading of this same picture is below. Check it against the picture carefully: the game name at the bottom of each page, which table is Offense and which is Defense, the M / Z / F row of each line, and every single number in every column.",
    "Return the full corrected reading in the same format. Change a value only where the picture clearly shows something different; use null where the picture is empty or unreadable. Do not add up, estimate or fill in anything.",
    "First reading:",
    firstReading,
  ].join("\n");
}

const rowSchema = z.object({ vs: z.string().nullable().optional(), possessions: z.unknown() }).passthrough();
const resultSchema = z.object({ tables: z.array(z.object({ game: z.string().nullable().optional(), kind: z.string().nullable().optional(), rows: z.array(rowSchema).max(12) })).max(6) });

/** Turns Gemini's JSON into drafts, one per game name read off the picture (label blank when no name was visible). Throws if the reply is not the expected shape. */
export function draftsFromPicture(raw: string): SheetGameDraft[] {
  const parsed = resultSchema.parse(JSON.parse(raw));
  const drafts = new Map<string, SheetGameDraft>();
  for (const t of parsed.tables) {
    const label = typeof t.game === "string" ? t.game.trim().slice(0, 80) : "";
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const draft = drafts.get(key) ?? { label, offense: null, defense: null, flags: [], source: "picture" as const };
    drafts.set(key, draft);
    const kind: SheetKind | null = t.kind === "offense" ? "offense" : t.kind === "defense" ? "defense" : null;
    if (!kind) {
      draft.flags.push("A table in the picture wasn't titled Roslyn Offense or Roslyn Defense, so it was left out.");
      continue;
    }
    const table = blankTable();
    for (const r of t.rows) {
      const c = CONTEXTS.find((x) => x === r.vs);
      if (!c) continue;
      const line = blankLine();
      line.possessions = cellNumber(r.possessions);
      for (const k of LINE_KEYS) line[k] = cellNumber((r as Record<string, unknown>)[k]);
      table[c] = line;
    }
    if (!tableHasNumbers(table)) continue;
    if (draft[kind]) draft.flags.push(`The picture has two ${kind} tables for this game; the last one is used.`);
    draft[kind] = table;
  }
  return [...drafts.values()];
}
