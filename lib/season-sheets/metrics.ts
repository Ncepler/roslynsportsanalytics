// Numbers for the season graphs, worked out in code from the stored rows (CLAUDE.md rule 2).
// A stat that wasn't filled in is null and left off the graph, never drawn as 0.

import { CONTEXTS, LINE_KEYS, type SheetContext, type SheetLine, type SheetTable } from "./types";

export type SheetGame = {
  id: string;
  label: string;
  position: number;
  offense: SheetTable | null;
  defense: SheetTable | null;
  /** "sheet" = uploaded hand-filled sheet; "ai" = filled in from a game the AI analyzed. */
  source: "sheet" | "ai";
  /** When this game's numbers were last added or changed (ISO), or null when unknown. */
  updatedAt: string | null;
};
export type Side = "offense" | "defense";

const sum = (xs: (number | null)[]): number | null => {
  const known = xs.filter((x): x is number => x !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
};
const ratio = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : a / b);
const pct = (a: number | null, b: number | null) => {
  const r = ratio(a, b);
  return r === null ? null : Math.round(r * 1000) / 10;
};
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** The Team Totals row: each column added up over M, Z and F (null only when nothing in that column was filled in). */
export function totalsOf(t: SheetTable): SheetLine {
  const col = (f: (l: SheetLine) => number | null) => sum(CONTEXTS.map((c) => f(t[c])));
  return { possessions: col((l) => l.possessions), ...(Object.fromEntries(LINE_KEYS.map((k) => [k, col((l) => l[k])])) as Record<(typeof LINE_KEYS)[number], number | null>) };
}

/** Points per 100 possessions. */
export const efficiency = (l: SheetLine) => round1(ratio(l.points === null ? null : l.points * 100, l.possessions));

export type GameMetrics = {
  efficiency: number | null;
  possessions: number | null;
  points: number | null;
  byContext: Record<SheetContext, { efficiency: number | null; possessions: number | null }>;
  fgPct: number | null;
  fg3Pct: number | null;
  ftPct: number | null;
  turnovers: number | null;
  rebounds: number | null;
  assists: number | null;
  steals: number | null;
  blocks: number | null;
  fouls: number | null;
};

export function metricsOf(t: SheetTable): GameMetrics {
  const tot = totalsOf(t);
  const fga = sum([tot.fg2a, tot.fg3a]);
  const fgm = sum([tot.fg2m, tot.fg3m]);
  return {
    efficiency: efficiency(tot),
    possessions: tot.possessions,
    points: tot.points,
    byContext: Object.fromEntries(CONTEXTS.map((c) => [c, { efficiency: efficiency(t[c]), possessions: t[c].possessions }])) as GameMetrics["byContext"],
    fgPct: pct(tot.fg2a !== null && tot.fg3a !== null ? fgm : null, tot.fg2a !== null && tot.fg3a !== null ? fga : null),
    fg3Pct: pct(tot.fg3m, tot.fg3a),
    ftPct: pct(tot.ftm, tot.fta),
    turnovers: tot.tov,
    rebounds: tot.oreb !== null && tot.dreb !== null ? tot.oreb + tot.dreb : null,
    assists: tot.ast,
    steals: tot.stl,
    blocks: tot.blk,
    fouls: tot.fouls,
  };
}

/** A value for each game, in game order, with its label; games without that number are left out. */
export function series(games: SheetGame[], side: Side, pick: (m: GameMetrics) => number | null): { label: string; value: number }[] {
  return [...games]
    .sort((a, b) => a.position - b.position)
    .flatMap((g) => {
      const t = g[side];
      const v = t ? pick(metricsOf(t)) : null;
      return v === null ? [] : [{ label: g.label, value: v }];
    });
}

/** The season average of a series (the reference line on a graph); null with fewer than 2 games. */
export const seasonAverage = (s: { value: number }[]): number | null => (s.length < 2 ? null : round1(s.reduce((a, b) => a + b.value, 0) / s.length));
