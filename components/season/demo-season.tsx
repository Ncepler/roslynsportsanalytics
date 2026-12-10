"use client";

import { useState } from "react";
import { SheetGraphs } from "@/components/sheets/sheet-graphs";
import { demoSheetGames } from "@/lib/demo/sheets";
import { simulateSeasonTabs } from "@/lib/demo/season";
import { SeasonTab } from "./season-tab";

/** The real Season trends screens fed made-up games. */
export function DemoSeason() {
  const [demoSeason] = useState(simulateSeasonTabs);
  const [sheets] = useState(demoSheetGames);
  return (
    <>
      <SeasonTab demoTabs={demoSeason.tabs} demoScores={demoSeason.scores} demoExtras={demoSeason.extras} />
      <div className="mt-10">
        <h3 className="mb-1 text-lg font-semibold tracking-[-0.01em]">From the club&apos;s game sheets</h3>
        <p role="status" className="mb-3 text-sm font-medium text-warning-text">Simulated. These numbers are made up to show the graphs.</p>
        <SheetGraphs games={sheets} />
      </div>
    </>
  );
}
