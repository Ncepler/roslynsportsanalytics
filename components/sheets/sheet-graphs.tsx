"use client";

import { useState } from "react";
import { LineChart } from "@/components/season/charts";
import { seasonAverage, series, type GameMetrics, type SheetGame, type Side } from "@/lib/season-sheets/metrics";

type ChartDef = { id: string; title: string; unit: string; pick: (m: GameMetrics) => number | null };

const GROUPS: { title: string; note?: string; charts: ChartDef[] }[] = [
  { title: "Efficiency per game", note: "Points per 100 possessions.", charts: [{ id: "eff", title: "Efficiency", unit: "", pick: (m) => m.efficiency }] },
  {
    title: "Man, zone and fast break",
    note: "Efficiency in each situation, game by game.",
    charts: [
      { id: "eff-M", title: "Against man", unit: "", pick: (m) => m.byContext.M.efficiency },
      { id: "eff-Z", title: "Against zone", unit: "", pick: (m) => m.byContext.Z.efficiency },
      { id: "eff-F", title: "Fast break", unit: "", pick: (m) => m.byContext.F.efficiency },
    ],
  },
  {
    title: "Shooting",
    charts: [
      { id: "fg", title: "Field goal %", unit: "%", pick: (m) => m.fgPct },
      { id: "fg3", title: "3-point %", unit: "%", pick: (m) => m.fg3Pct },
      { id: "ft", title: "Free throw %", unit: "%", pick: (m) => m.ftPct },
    ],
  },
  {
    title: "Turnovers and rebounds",
    charts: [
      { id: "tov", title: "Turnovers", unit: "", pick: (m) => m.turnovers },
      { id: "reb", title: "Rebounds", unit: "", pick: (m) => m.rebounds },
    ],
  },
  {
    title: "Other counts",
    charts: [
      { id: "ast", title: "Assists", unit: "", pick: (m) => m.assists },
      { id: "stl", title: "Steals", unit: "", pick: (m) => m.steals },
      { id: "blk", title: "Blocks", unit: "", pick: (m) => m.blocks },
      { id: "fouls", title: "Fouls", unit: "", pick: (m) => m.fouls },
    ],
  },
];

function Card({ def, games, side }: { def: ChartDef; games: SheetGame[]; side: Side }) {
  const s = series(games, side, def.pick);
  const avg = seasonAverage(s);
  return (
    <div className="min-w-0 rounded-[0.75rem] border border-border p-3">
      <h4 className="text-sm font-semibold">{def.title}</h4>
      {s.length < 2 ? (
        <p className="mt-2 text-sm text-muted">Not enough games yet: {s.length} so far, 2 needed.</p>
      ) : (
        <LineChart
          points={s.map((p, i) => ({ label: p.label, value: p.value, detail: `game ${i + 1} of ${s.length}` }))}
          label={`${def.title} by game`}
          format={(v) => `${v.toFixed(1)}${def.unit}`}
          reference={avg === null ? undefined : { value: avg, label: `Season average ${avg}${def.unit}` }}
          height={180}
        />
      )}
    </div>
  );
}

/**
 * How the club's hand-filled numbers change through the season. Every value is worked out from the stored sheet rows
 * (lib/season-sheets/metrics.ts); a number that wasn't filled in is left off, never drawn as 0.
 */
/** "Dec 10, 2026", always in New York time so the server and the browser print the same thing. */
const asOfText = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

export function SheetGraphs({ games }: { games: SheetGame[] }) {
  const latest = games.reduce<string | null>((m, g) => (g.updatedAt && (!m || g.updatedAt > m) ? g.updatedAt : m), null);
  const [side, setSide] = useState<Side>("offense");
  const usable = games.filter((g) => g[side]);
  const gameCount = games.length;
  return (
    <div>
      {latest && <p className="mb-3 text-sm font-medium tabular-nums">Information as of {asOfText(latest)}</p>}
      <div role="tablist" aria-label="Which sheet" className="inline-flex rounded-[0.75rem] bg-surface-sunken p-1">
        {(["offense", "defense"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={side === v} onClick={() => setSide(v)} className={`min-h-9 rounded-[0.5rem] px-3 text-sm font-medium ${side === v ? "bg-surface shadow-[0_1px_2px_oklch(0_0_0/0.08)]" : "text-muted"}`}>
            Roslyn {v === "offense" ? "Offense" : "Defense"}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted tabular-nums">
        {usable.length} of {gameCount} {gameCount === 1 ? "game has" : "games have"} {side === "offense" ? "an offense" : "a defense"} table. Games are in the order of the sheet tabs.
      </p>
      {GROUPS.map((g) => (
        <section key={g.title} className="mt-6">
          <h3 className="text-base font-semibold">{g.title}</h3>
          {g.note && <p className="text-sm text-muted">{g.note}</p>}
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {g.charts.map((c) => (
              <Card key={`${side}-${c.id}`} def={c} games={games} side={side} />
            ))}
          </div>
        </section>
      ))}
      <p className="mt-6 text-xs text-muted">Numbers come from what was typed on the sheets. Games with a blank cell leave that point off the graph.</p>
    </div>
  );
}

