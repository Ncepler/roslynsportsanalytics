// Re-uploading the same workbook is normal (new games are added all season), so saving has to be safe to repeat:
// a tab that hasn't changed is left alone, a changed tab replaces the saved one, and an Offense-only upload never
// wipes the Defense table saved earlier for the same game. Pure, used by the save route and the review screen.

import { CONTEXTS, LINE_KEYS, type SheetTable } from "./types";

type Pair = { offense: SheetTable | null; defense: SheetTable | null };

const tableKey = (t: SheetTable | null) => (t === null ? "" : CONTEXTS.map((c) => [t[c].possessions, ...LINE_KEYS.map((k) => t[c][k])].join(",")).join("|"));
export const sameTable = (a: SheetTable | null, b: SheetTable | null) => tableKey(a) === tableKey(b);

/** What saving this draft would do to an existing saved game (undefined = no saved game with that name). */
export function mergeForSave(existing: Pair | undefined, draft: Pair): { offense: SheetTable | null; defense: SheetTable | null; status: "new" | "changed" | "same" } {
  const offense = draft.offense ?? existing?.offense ?? null;
  const defense = draft.defense ?? existing?.defense ?? null;
  if (!existing) return { offense, defense, status: "new" };
  const same = sameTable(offense, existing.offense) && sameTable(defense, existing.defense);
  return { offense, defense, status: same ? "same" : "changed" };
}

export const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

type Listed = { label: string; position: number };

/**
 * One list for the season graphs: uploaded sheets first (in tab order), then games the AI filled in (by date).
 * An AI game whose opponent name is already in an uploaded sheet's name is left out (the hand-filled sheet wins), and
 * counted, so the same game is never graphed twice.
 */
export function combineSheetGames<U extends Listed, A extends Listed & { opponent: string }>(uploaded: U[], ai: A[]): { games: (U | A)[]; hidden: number } {
  const names = uploaded.map((g) => normalizeName(g.label));
  const keep = ai.filter((g) => {
    const o = normalizeName(g.opponent);
    return o.length < 4 || !names.some((n) => n.includes(o) || o.includes(n));
  });
  const games = [...uploaded, ...keep.map((g, i) => ({ ...g, position: 1000 + i }))];
  return { games, hidden: ai.length - keep.length };
}
