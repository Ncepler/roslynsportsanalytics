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
        required: ["kind", "rows"],
      },
    },
  },
  required: ["tables"],
};

export const SHEET_PICTURE_PROMPT = [
  "This is a picture or PDF of the club's hand-filled basketball stat sheet: 'Roslyn Offense' and/or 'Roslyn Defense'.",
  "Each table has rows for M, Z and F (the big letters in the 'vs' column) and a 'Team Totals' row. Return one entry per table you can see.",
  "Copy only the numbers that are written in the cells. Leave a cell null if it is empty, cut off or you cannot read the digits. Never guess, never fill in a likely value, never add anything up, and ignore the Team Totals row.",
  "Ignore any name written on the sheet. Do not return any text other than the fields asked for.",
].join("\n");

const rowSchema = z.object({ vs: z.string().nullable().optional(), possessions: z.unknown() }).passthrough();
const resultSchema = z.object({ tables: z.array(z.object({ kind: z.string().nullable().optional(), rows: z.array(rowSchema).max(12) })).max(6) });

/** Turns Gemini's JSON into one draft (label left blank for the person to type). Throws if the reply is not the expected shape. */
export function draftFromPicture(raw: string): SheetGameDraft {
  const parsed = resultSchema.parse(JSON.parse(raw));
  const draft: SheetGameDraft = { label: "", offense: null, defense: null, flags: [], source: "picture" };
  for (const t of parsed.tables) {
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
    if (draft[kind]) draft.flags.push(`The picture has two ${kind} tables; the last one is used.`);
    draft[kind] = table;
  }
  return draft;
}
