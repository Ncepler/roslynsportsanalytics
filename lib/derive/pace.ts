// Pace of play: how long a team holds the ball before a shot goes up (CLAUDE.md section 3, rule 2: code does the math).
// Time to shot = the first field goal attempt's video time minus the possession's video start. An offensive rebound
// continues the same possession, so only the FIRST shot counts. Free throws are not field goal attempts and are skipped.
// Video time is sampled about once per second, so a single value can be off by 1 to 2 seconds; averages are steadier.

import type { Context, PossessionLog, Team } from "@/lib/gemini/log-types";

/** A longer gap than this is a bad reading (a missed possession boundary), not a slow possession; it is dropped and counted. */
export const MAX_SECONDS_TO_SHOT = 90;

export type PaceBucket = { id: "quick" | "mid" | "late"; label: string; count: number; share: number | null };

export type PaceSummary = {
  /** Possessions by this team, and how many of them ended with a shot / without one. */
  possessions: number;
  withShot: number;
  noShot: number;
  /** Possessions whose shot time could not be trusted (no shot time before the start, or over MAX_SECONDS_TO_SHOT). */
  dropped: number;
  average: number | null;
  median: number | null;
  fastest: number | null;
  slowest: number | null;
  buckets: PaceBucket[];
  byContext: { context: Context; count: number; average: number | null }[];
};

const BUCKETS: { id: PaceBucket["id"]; label: string; test: (s: number) => boolean }[] = [
  { id: "quick", label: "Under 10 seconds", test: (s) => s < 10 },
  { id: "mid", label: "10 to 19 seconds", test: (s) => s >= 10 && s < 20 },
  { id: "late", label: "20 seconds or more", test: (s) => s >= 20 },
];

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Seconds from possession start to its first field goal attempt, per possession of the team (null = no shot or untrusted). */
export function secondsToFirstShot(log: PossessionLog, team: Team, sportId: string): { seconds: number | null; context: Context | null; hadShot: boolean }[] {
  return log.possessions
    .filter((p) => p.team === team)
    .map((p) => {
      const shots = p.events.filter((e) => e.type === "shot" && e.team === team && !(sportId === "basketball" && e.points === 1));
      if (shots.length === 0) return { seconds: null, context: p.context, hadShot: false };
      const first = Math.min(...shots.map((e) => e.videoTime));
      const s = first - p.videoStart;
      return { seconds: s >= 0 && s <= MAX_SECONDS_TO_SHOT ? s : null, context: p.context, hadShot: true };
    });
}

export function paceOfPlay(log: PossessionLog, team: Team, sportId: string): PaceSummary {
  const rows = secondsToFirstShot(log, team, sportId);
  const times = rows.flatMap((r) => (r.seconds === null ? [] : [Math.round(r.seconds)]));
  const sorted = [...times].sort((a, b) => a - b);
  const n = sorted.length;
  const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const median = n === 0 ? null : n % 2 ? sorted[(n - 1) / 2] : round1((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
  const withShot = rows.filter((r) => r.hadShot).length;
  return {
    possessions: rows.length,
    withShot,
    noShot: rows.length - withShot,
    dropped: withShot - n,
    average: avg(times),
    median,
    fastest: n ? sorted[0] : null,
    slowest: n ? sorted[n - 1] : null,
    buckets: BUCKETS.map((b) => {
      const count = times.filter(b.test).length;
      return { id: b.id, label: b.label, count, share: n ? count / n : null };
    }),
    byContext: (["M", "Z", "F"] as const).flatMap((c) => {
      const xs = rows.filter((r) => r.context === c && r.seconds !== null).map((r) => Math.round(r.seconds as number));
      return xs.length ? [{ context: c, count: xs.length, average: avg(xs) }] : [];
    }),
  };
}
