"use client";

import { useMemo } from "react";
import { paceOfPlay, type PaceSummary } from "@/lib/derive/pace";
import type { PossessionLog } from "@/lib/gemini/log-types";

const sec = (v: number | null) => (v === null ? "–" : `${v}s`);
const CONTEXT = { M: "Against man", Z: "Against zone", F: "Fast break" } as const;

function Column({ name, s }: { name: string; s: PaceSummary }) {
  return (
    <div className="min-w-0">
      <h3 className="truncate text-sm font-bold">{name}</h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {[
          ["Average to first shot", sec(s.average)],
          ["Middle value", sec(s.median)],
          ["Quickest", sec(s.fastest)],
          ["Slowest", sec(s.slowest)],
        ].map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-3 space-y-1.5">
        {s.buckets.map((b) => (
          <li key={b.id} className="text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-muted">{b.label}</span>
              <span className="tabular-nums">{b.count}{b.share === null ? "" : ` (${Math.round(b.share * 100)}%)`}</span>
            </div>
            <div className="mt-0.5 h-1.5 rounded-full bg-border">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round((b.share ?? 0) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {s.byContext.length > 0 && (
        <p className="mt-3 text-xs text-muted tabular-nums">
          {s.byContext.map((c) => `${CONTEXT[c.context]}: ${sec(c.average)} (${c.count})`).join(" · ")}
        </p>
      )}
      <p className="mt-2 text-xs text-muted tabular-nums">
        {s.withShot} of {s.possessions} possessions ended in a shot attempt{s.dropped > 0 ? `; ${s.dropped} left out because the time looked wrong` : ""}.
      </p>
    </div>
  );
}

/** Pace of play: how many seconds each team takes to get a shot up. Computed from the possession log, so editing the log updates it. */
export function PaceOfPlay({ log, sportId, away }: { log: PossessionLog; sportId: string; away: string }) {
  const roslyn = useMemo(() => paceOfPlay(log, "roslyn", sportId), [log, sportId]);
  const opp = useMemo(() => paceOfPlay(log, "opponent", sportId), [log, sportId]);
  if (roslyn.withShot + opp.withShot === 0) return <p className="text-sm text-muted">No shots with a readable time were logged.</p>;
  return (
    <div>
      <div className="grid gap-6 sm:grid-cols-2">
        <Column name="Roslyn" s={roslyn} />
        <Column name={away} s={opp} />
      </div>
      <p className="mt-4 text-xs text-muted">Seconds from the start of a possession to its first shot attempt (free throws left out). Video is read about once a second, so one value can be off by a second or two.</p>
    </div>
  );
}
