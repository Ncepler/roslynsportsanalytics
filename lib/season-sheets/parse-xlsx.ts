// Reads the club's sheets from a downloaded workbook (one tab per game). Pure: takes the cell grid of each tab.
// Everything is found by the printed headers ("Offensive Possession #" / "Defensive Possession #") and the M, Z, F
// letters in the second column, so a row or two of extra header or a different tab order does not matter.
// The tracker's name cell is never read. Totals rows are ignored: the app adds up the rows itself (rule 2).

import { blankTable, CONTEXTS, LINE_KEYS, MAX_CELL, tableHasNumbers, type SheetContext, type SheetGameDraft, type SheetKind, type SheetLine, type SheetTable } from "./types";

export type SheetGrid = { name: string; data: unknown[][] };

export function cellNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= MAX_CELL ? Math.round(v * 1000) / 1000 : null;
  if (typeof v === "string") {
    const s = v.trim();
    if (!/^\d{1,4}(\.\d+)?$/.test(s)) return null;
    return cellNumber(Number(s));
  }
  return null;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Lists anything that does not add up (the review screen shows these live as numbers are fixed). The numbers themselves are never changed. */
export function checkTable(table: SheetTable, kindLabel: string, tab: string): string[] {
  const flags: string[] = [];
  for (const c of CONTEXTS) {
    const l = table[c];
    const where = `${tab}, ${kindLabel}, row ${c}`;
    if (l.fg2m !== null && l.fg2a !== null && l.fg2m > l.fg2a) flags.push(`${where}: 2-point made is more than attempts.`);
    if (l.fg3m !== null && l.fg3a !== null && l.fg3m > l.fg3a) flags.push(`${where}: 3-point made is more than attempts.`);
    if (l.ftm !== null && l.fta !== null && l.ftm > l.fta) flags.push(`${where}: free throws made is more than attempts.`);
    if (l.fg2m !== null && l.fg3m !== null && l.ftm !== null && l.points !== null) {
      const expected = 2 * l.fg2m + 3 * l.fg3m + l.ftm;
      if (expected !== l.points) flags.push(`${where}: total points is ${l.points} but the makes add up to ${expected}.`);
    }
  }
  return flags;
}

/** Every table found on one tab, in the order printed. */
export function tablesOnTab(grid: SheetGrid): { kind: SheetKind; table: SheetTable }[] {
  const rows = grid.data;
  const headers: { at: number; kind: SheetKind }[] = [];
  rows.forEach((r, i) => {
    const joined = r.map(text).join(" ");
    const m = /(offensive|defensive)\s+possession/i.exec(joined);
    if (m) headers.push({ at: i, kind: m[1].toLowerCase() === "offensive" ? "offense" : "defense" });
  });
  // Older tabs may only say "Possession #": fall back to the title ("Roslyn Offense" / "Roslyn Defense") near the top.
  if (headers.length === 0) {
    const at = rows.findIndex((r) => /possession\s*#/i.test(r.map(text).join(" ")));
    const title = rows.slice(0, Math.max(at, 3)).map((r) => r.map(text).join(" ")).join(" ");
    const kind: SheetKind | null = /defen[sc]e/i.test(title) ? "defense" : /offen[sc]e/i.test(title) ? "offense" : null;
    if (at >= 0 && kind) headers.push({ at, kind });
  }
  const out: { kind: SheetKind; table: SheetTable }[] = [];
  headers.forEach((h, n) => {
    const end = Math.min(headers[n + 1]?.at ?? rows.length, h.at + 16);
    const table = blankTable();
    const seen = new Set<SheetContext>();
    for (let i = h.at + 1; i < end; i++) {
      const row = rows[i];
      const letter = text(row[1]).toUpperCase();
      if (!(CONTEXTS as readonly string[]).includes(letter) || seen.has(letter as SheetContext)) continue;
      seen.add(letter as SheetContext);
      const line: SheetLine = { possessions: cellNumber(row[0]), ...(Object.fromEntries(LINE_KEYS.map((k, j) => [k, cellNumber(row[2 + j])])) as Record<(typeof LINE_KEYS)[number], number | null>) };
      table[letter as SheetContext] = line;
    }
    if (seen.size > 0) out.push({ kind: h.kind, table });
  });
  return out;
}

/** One draft per tab that holds a filled-in table. Blank tabs (the empty template) are skipped. Tabs with the same name merge. */
export function draftsFromWorkbook(grids: SheetGrid[]): { drafts: SheetGameDraft[]; skipped: string[] } {
  const drafts = new Map<string, SheetGameDraft>();
  const skipped: string[] = [];
  for (const grid of grids) {
    const found = tablesOnTab(grid).filter((t) => tableHasNumbers(t.table));
    if (found.length === 0) {
      skipped.push(grid.name);
      continue;
    }
    const label = grid.name.trim().slice(0, 80);
    const d = drafts.get(label) ?? { label, offense: null, defense: null, flags: [], source: "xlsx" as const };
    for (const f of found) {
      if (d[f.kind]) d.flags.push(`${label}: more than one ${f.kind} table on this tab; the last one is used.`);
      d[f.kind] = f.table;
    }
    drafts.set(label, d);
  }
  return { drafts: [...drafts.values()], skipped };
}
