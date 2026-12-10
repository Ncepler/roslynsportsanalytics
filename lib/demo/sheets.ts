// Made-up hand-sheet games for the /test simulation only (CLAUDE.md sections 20 and 23). Never used on a real page.

import type { SheetGame } from "@/lib/season-sheets/metrics";
import { blankLine, type SheetLine, type SheetTable } from "@/lib/season-sheets/types";

/** A repeatable made-up number (no randomness, so the demo looks the same every time). */
const wave = (i: number, base: number, swing: number, phase: number) => Math.max(0, Math.round(base + swing * Math.sin(i * 0.9 + phase) + i * 0.15));

function line(i: number, ctx: number, scale: number): SheetLine {
  const fg2a = wave(i + ctx, 9 * scale, 2, 0);
  const fg2m = Math.min(fg2a, Math.round(fg2a * (0.42 + i * 0.012)));
  const fg3a = wave(i + ctx, 5 * scale, 1.5, 1);
  const fg3m = Math.min(fg3a, Math.round(fg3a * (0.3 + i * 0.008)));
  const fta = wave(i + ctx, 4 * scale, 1.5, 2);
  const ftm = Math.min(fta, Math.round(fta * 0.7));
  return {
    ...blankLine(),
    possessions: wave(i + ctx, 20 * scale, 3, 3),
    fg2a, fg2m, fg3a, fg3m, fta, ftm,
    oreb: wave(i + ctx, 2 * scale, 1, 4),
    dreb: wave(i + ctx, 4 * scale, 1, 5),
    ast: wave(i + ctx, 3 * scale, 1, 6),
    stl: wave(i + ctx, 1.5 * scale, 1, 7),
    blk: wave(i + ctx, 1 * scale, 0.8, 8),
    tov: wave(i + ctx, 4 * scale, 1.5, 9),
    fouls: wave(i + ctx, 3 * scale, 1, 10),
    points: 2 * fg2m + 3 * fg3m + ftm,
  };
}

const table = (i: number, offset: number): SheetTable => ({ M: line(i + offset, 0, 1.2), Z: line(i + offset, 1, 0.7), F: line(i + offset, 2, 0.4) });

export function demoSheetGames(): SheetGame[] {
  return Array.from({ length: 12 }, (_, i) => ({ id: `demo-${i}`, label: `Sample opponent ${i + 1}`, position: i, offense: table(i, 0), defense: table(i, 5), source: "sheet" as const, updatedAt: null }));
}

