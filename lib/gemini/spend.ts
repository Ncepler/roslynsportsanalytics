// Gemini spend and credit math for the Admin page. Pure (no database, no network): the rows come from lib/db/usage.ts
// and every number shown is worked out here, in code.
import { MODELS, rates } from "@/lib/sports/models";

export const USAGE_KINDS = ["gate", "appearance", "log", "events", "registry", "text"] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export const KIND_LABEL: Record<UsageKind, string> = {
  gate: "Roslyn-game checks",
  appearance: "Player notes",
  log: "Game logging",
  events: "Extra stat passes",
  registry: "Event logging (other sports)",
  text: "Game notes, season summary, schedule reading",
};

export type UsageRow = { kind: string; input_tokens: number; output_tokens: number; cost_usd: number | string; created_at: string };
export type CreditRow = { id?: string; kind: "top_up" | "balance_check"; amount_usd: number | string; note: string | null; created_at: string };

/** What a request cost, from the model's published rates on that day. An unknown model falls back to the default's rates. */
export function costOf(model: string, inputTokens: number, outputTokens: number, date: Date | string = new Date()): number {
  const m = MODELS.find((x) => x.apiModelId === model || x.id === model) ?? MODELS.find((x) => x.id === "gemini-3.5-flash-lite")!;
  const r = rates(m, date);
  const long = inputTokens > 200_000 && r.inputPerMillionOver200k !== undefined;
  const inRate = long ? r.inputPerMillionOver200k! : r.inputPerMillion;
  const outRate = long ? (r.outputPerMillionOver200k ?? r.outputPerMillion) : r.outputPerMillion;
  return (inputTokens / 1e6) * inRate + (outputTokens / 1e6) * outRate;
}

const n = (v: number | string) => Number(v) || 0;
const round = (v: number, places = 4) => Math.round(v * 10 ** places) / 10 ** places;
const day = (iso: string) => iso.slice(0, 10);

export type UsageSummary = {
  trackingSince: string | null;
  totals: { runs: number; inputTokens: number; outputTokens: number; costUsd: number };
  windows: { todayUsd: number; last7Usd: number; monthUsd: number };
  byKind: { kind: UsageKind; label: string; runs: number; costUsd: number }[];
  byDay: { day: string; runs: number; costUsd: number }[];
  credit: {
    /** Money added by hand and balance checks, newest first. */
    log: { kind: "top_up" | "balance_check"; amountUsd: number; note: string | null; at: string }[];
    lastCheck: { amountUsd: number; at: string } | null;
    topUpsSinceUsd: number;
    spentSinceUsd: number;
    /** Last balance check + top-ups since - spend since. Null until a balance check or top-up has been entered. */
    estimatedLeftUsd: number | null;
    totalLoadedUsd: number;
  };
};

/** Everything the Admin spend boxes show, from the stored rows. `now` is passed in so tests can fix the date. */
export function summarize(usage: UsageRow[], credit: CreditRow[], now: Date = new Date()): UsageSummary {
  const today = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const month = today.slice(0, 7);
  const dayCut = new Date(now.getTime() - 13 * 86_400_000).toISOString().slice(0, 10);

  let inputTokens = 0, outputTokens = 0, cost = 0, todayUsd = 0, last7Usd = 0, monthUsd = 0;
  let since: string | null = null;
  const kinds = new Map<UsageKind, { runs: number; costUsd: number }>();
  const days = new Map<string, { runs: number; costUsd: number }>();
  for (const u of usage) {
    const c = n(u.cost_usd);
    inputTokens += n(u.input_tokens);
    outputTokens += n(u.output_tokens);
    cost += c;
    if (day(u.created_at) === today) todayUsd += c;
    if (u.created_at >= weekAgo) last7Usd += c;
    if (u.created_at.slice(0, 7) === month) monthUsd += c;
    if (!since || u.created_at < since) since = u.created_at;
    const k = (USAGE_KINDS as readonly string[]).includes(u.kind) ? (u.kind as UsageKind) : "text";
    const kk = kinds.get(k) ?? { runs: 0, costUsd: 0 };
    kk.runs++;
    kk.costUsd += c;
    kinds.set(k, kk);
    if (day(u.created_at) >= dayCut) {
      const d = days.get(day(u.created_at)) ?? { runs: 0, costUsd: 0 };
      d.runs++;
      d.costUsd += c;
      days.set(day(u.created_at), d);
    }
  }

  const log = [...credit].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((c) => ({ kind: c.kind, amountUsd: n(c.amount_usd), note: c.note, at: c.created_at }));
  const lastCheck = log.find((c) => c.kind === "balance_check") ?? null;
  const after = (iso: string) => (lastCheck ? iso > lastCheck.at : true);
  const topUpsSinceUsd = log.filter((c) => c.kind === "top_up" && after(c.at)).reduce((s, c) => s + c.amountUsd, 0);
  const spentSinceUsd = usage.filter((u) => after(u.created_at)).reduce((s, u) => s + n(u.cost_usd), 0);
  const estimatedLeftUsd = log.length > 0 ? (lastCheck?.amountUsd ?? 0) + topUpsSinceUsd - spentSinceUsd : null;

  return {
    trackingSince: since,
    totals: { runs: usage.length, inputTokens, outputTokens, costUsd: round(cost) },
    windows: { todayUsd: round(todayUsd), last7Usd: round(last7Usd), monthUsd: round(monthUsd) },
    byKind: USAGE_KINDS.filter((k) => kinds.has(k)).map((k) => ({ kind: k, label: KIND_LABEL[k], runs: kinds.get(k)!.runs, costUsd: round(kinds.get(k)!.costUsd) })),
    byDay: [...days.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, v]) => ({ day: d, runs: v.runs, costUsd: round(v.costUsd) })),
    credit: {
      log: log.slice(0, 10),
      lastCheck: lastCheck ? { amountUsd: lastCheck.amountUsd, at: lastCheck.at } : null,
      topUpsSinceUsd: round(topUpsSinceUsd, 2),
      spentSinceUsd: round(spentSinceUsd),
      estimatedLeftUsd: estimatedLeftUsd === null ? null : round(estimatedLeftUsd),
      totalLoadedUsd: round(log.filter((c) => c.kind === "top_up").reduce((s, c) => s + c.amountUsd, 0), 2),
    },
  };
}

/** "$1.23", or "<$0.01" for a real but tiny amount, or "$0.00". */
export function usd(v: number): string {
  if (v > 0 && v < 0.005) return "<$0.01";
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toFixed(2)}`;
}
