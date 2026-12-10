// Checks every possession against the scoreboard (Noah, Dec 11: the scoreboard is on screen the whole game, so
// the points the log adds up to must match it). All the numbers here are read by the AI off the scoreboard;
// this code only compares them with the made shots the AI logged and flags the possessions that disagree.
// It never changes a logged shot or a score.
import type { Possession, PossessionLog, ScoreboardReading } from "@/lib/gemini/log-types";
import { eventPoints } from "./index";

const madePoints = (ps: Possession[]) => {
  const out = { roslyn: 0, opponent: 0 };
  for (const p of ps) for (const e of p.events) out[e.team] += eventPoints(e);
  return out;
};

const flag = (p: Possession, why: string) => {
  p.confidence = "low";
  p.note = p.note ? `${p.note} ${why}` : why;
};

export function auditScores(log: PossessionLog): PossessionLog {
  const possessions = log.possessions;
  const anchors = possessions.map((p, i) => ({ p, i })).filter((a): a is { p: Possession & { scoreAfter: { roslyn: number; opponent: number } }; i: number } => Boolean(a.p.scoreAfter));

  // Every per-possession score is also a scoreboard reading, so the existing quarter check gets far more points to compare.
  const readings: ScoreboardReading[] = [
    ...log.scoreboard,
    ...anchors.map(({ p }) => ({ videoTime: p.videoEnd, quarter: p.quarter, clock: p.clockEnd, roslyn: p.scoreAfter.roslyn, opponent: p.scoreAfter.opponent })),
  ].sort((a, b) => a.videoTime - b.videoTime);
  // A reading that repeats the previous score adds nothing to the comparison (the stretch just gets longer), so keep the list short.
  const scoreboard: ScoreboardReading[] = [];
  for (const r of readings) {
    const last = scoreboard[scoreboard.length - 1];
    if (!last || r.roslyn !== last.roslyn || r.opponent !== last.opponent || r.quarter !== last.quarter) scoreboard.push(r);
  }

  let flagged = 0;
  for (let k = 1; k < anchors.length; k++) {
    const prev = anchors[k - 1];
    const cur = anchors[k];
    const board = { roslyn: cur.p.scoreAfter.roslyn - prev.p.scoreAfter.roslyn, opponent: cur.p.scoreAfter.opponent - prev.p.scoreAfter.opponent };
    const span = possessions.slice(prev.i + 1, cur.i + 1);
    if (board.roslyn < 0 || board.opponent < 0) {
      flag(cur.p, "The scoreboard score went down here, so one of the two readings is wrong.");
      flagged++;
      continue;
    }
    const logged = madePoints(span);
    if (logged.roslyn === board.roslyn && logged.opponent === board.opponent) continue;
    const why = `Scoreboard changed by ${board.roslyn} (Roslyn) and ${board.opponent} (opponent) over this stretch, but the log has ${logged.roslyn} and ${logged.opponent}.`;
    for (const p of span) flag(p, why);
    flagged += span.length;
  }

  const warnings = flagged ? [...log.warnings, `${flagged} possession${flagged === 1 ? "" : "s"} don't match the scoreboard and ${flagged === 1 ? "is" : "are"} marked for review.`] : log.warnings;
  return { possessions, scoreboard, warnings };
}
