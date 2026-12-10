"use client";

import { useMemo } from "react";
import { CopyButton } from "@/components/analyze/copy-button";
import { clubDefenseSheet, clubOffenseSheet, toTSV, type Sheet } from "@/lib/sheets";
import type { PossessionLog } from "@/lib/gemini/log-types";

/** A header cell that is followed by blank cells spans them (the "2-Point FG | Att. | Made" grouping). */
function topHeader(row: Sheet["header"][number]) {
  const out: { text: string | number | null; span: number; skip?: boolean }[] = [];
  row.forEach((c, i) => {
    if (c === null && i > 0 && out.length) out[out.length - 1].span += 1;
    else out.push({ text: c, span: 1 });
  });
  return out;
}

function SheetTable({ sheet }: { sheet: Sheet }) {
  const [top, sub] = sheet.header;
  const merged = new Set<number>();
  // Columns whose top header is blank only because a group above spans them keep their sub-header; the rest (Assists, Steals...) have no sub-header.
  top.forEach((c, i) => c === null && i > 0 && sub[i] !== null && merged.add(i));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{sheet.title}</h3>
        <CopyButton text={() => toTSV(sheet)} />
      </div>
      <div className="mt-2 overflow-x-auto rounded-[0.75rem] border border-border">
        <table className="w-full border-collapse text-center text-sm tabular-nums">
          <thead className="bg-surface-sunken text-xs font-medium text-muted">
            <tr>
              {topHeader(top).map((h, i) => (
                <th key={i} colSpan={h.span} rowSpan={h.span === 1 && sub[top.indexOf(h.text)] === null ? 2 : 1} className="whitespace-nowrap border-b border-border px-2.5 py-1.5">
                  {h.text}
                </th>
              ))}
            </tr>
            <tr>
              {sub.map((c, i) => (c === null ? null : <th key={i} className="whitespace-nowrap px-2.5 py-1.5">{c}</th>))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((r, i) => (
              <tr key={i} className={`border-t border-border ${r.includes("Team Totals:") ? "font-semibold" : ""}`}>
                {r.map((c, j) => (
                  <td key={j} className={`whitespace-nowrap px-2.5 py-1.5 ${j === 1 && typeof c === "string" && c.length === 1 ? "text-base font-bold" : ""}`}>
                    {c ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The club's Roslyn Offense and Roslyn Defense sheets for this game (basketball), each with Copy for Google Sheets. */
export function ClubSheets({ log, statIds }: { log: PossessionLog; statIds: string[] }) {
  const { offense, defense } = useMemo(() => {
    const tracked = (id: string) => statIds.includes(id);
    return { offense: clubOffenseSheet(log, tracked), defense: clubDefenseSheet(log, tracked) };
  }, [log, statIds]);
  return (
    <div className="space-y-6">
      <SheetTable sheet={offense} />
      <SheetTable sheet={defense} />
      <p className="text-xs text-muted">Roslyn Defense shows the opponent&apos;s possessions and stats against Roslyn, split by what Roslyn was defending.</p>
    </div>
  );
}
