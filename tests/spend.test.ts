import { describe, expect, it } from "vitest";
import { creditBody } from "@/lib/db/schemas";
import { costOf, summarize, usd, type CreditRow, type UsageRow } from "@/lib/gemini/spend";

const NOW = new Date("2026-11-30T15:00:00Z");
const use = (at: string, cost: number, kind = "log", input = 1000, output = 100): UsageRow => ({ kind, input_tokens: input, output_tokens: output, cost_usd: cost, created_at: at });
const credit = (kind: CreditRow["kind"], amount: number, at: string, note: string | null = null): CreditRow => ({ kind, amount_usd: amount, note, created_at: at });

describe("what a request costs", () => {
  it("Flash-Lite: $0.30 per million in, $2.50 per million out", () => {
    expect(costOf("gemini-3.5-flash-lite", 1_000_000, 0)).toBeCloseTo(0.3, 6);
    expect(costOf("gemini-3.5-flash-lite", 0, 1_000_000)).toBeCloseTo(2.5, 6);
    expect(costOf("gemini-3.5-flash-lite", 124_200, 4_000)).toBeCloseTo(0.03726 + 0.01, 6);
  });
  it("uses the price in force that day (3.8 Flash doubles on Jan 1, 2027)", () => {
    expect(costOf("gemini-3.8-flash", 1_000_000, 0, "2026-12-31")).toBeCloseTo(0.75, 6);
    expect(costOf("gemini-3.8-flash", 1_000_000, 0, "2027-01-01")).toBeCloseTo(1.5, 6);
  });
  it("an unknown model falls back to Flash-Lite rates instead of failing", () => {
    expect(costOf("some-future-model", 1_000_000, 0)).toBeCloseTo(0.3, 6);
  });
});

describe("spend summary", () => {
  it("is all zeros and 'not set' with nothing recorded", () => {
    const s = summarize([], [], NOW);
    expect(s.totals).toEqual({ runs: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 });
    expect(s.credit.estimatedLeftUsd).toBeNull();
    expect(s.trackingSince).toBeNull();
  });

  it("adds up total, today, last 7 days and this month", () => {
    const rows = [use("2026-11-30T10:00:00Z", 0.5), use("2026-11-26T10:00:00Z", 0.25), use("2026-11-10T10:00:00Z", 1), use("2026-10-31T23:00:00Z", 2)];
    const s = summarize(rows, [], NOW);
    expect(s.totals.costUsd).toBe(3.75);
    expect(s.windows).toEqual({ todayUsd: 0.5, last7Usd: 0.75, monthUsd: 1.75 });
    expect(s.trackingSince).toBe("2026-10-31T23:00:00Z");
    expect(s.totals.runs).toBe(4);
  });

  it("splits cost by kind, counting unknown kinds as text", () => {
    const s = summarize([use("2026-11-30T10:00:00Z", 0.1, "gate"), use("2026-11-30T10:01:00Z", 0.2, "log"), use("2026-11-30T10:02:00Z", 0.3, "log"), use("2026-11-30T10:03:00Z", 0.05, "mystery")], [], NOW);
    expect(s.byKind.find((k) => k.kind === "log")).toMatchObject({ runs: 2, costUsd: 0.5 });
    expect(s.byKind.find((k) => k.kind === "gate")?.costUsd).toBe(0.1);
    expect(s.byKind.find((k) => k.kind === "text")?.costUsd).toBe(0.05);
  });

  it("only lists the last 14 days, newest first", () => {
    const s = summarize([use("2026-11-30T10:00:00Z", 1), use("2026-11-17T10:00:00Z", 1), use("2026-11-16T10:00:00Z", 1)], [], NOW);
    expect(s.byDay.map((d) => d.day)).toEqual(["2026-11-30", "2026-11-17"]);
  });

  it("credit left = last balance check + top-ups after it - spend after it", () => {
    const usage = [use("2026-11-20T10:00:00Z", 5), use("2026-11-28T10:00:00Z", 1.25), use("2026-11-29T10:00:00Z", 0.75)];
    const log = [credit("balance_check", 10, "2026-11-27T00:00:00Z", "from AI Studio"), credit("top_up", 5, "2026-11-28T12:00:00Z")];
    const s = summarize(usage, log, NOW);
    expect(s.credit.lastCheck).toEqual({ amountUsd: 10, at: "2026-11-27T00:00:00Z" });
    expect(s.credit.topUpsSinceUsd).toBe(5);
    expect(s.credit.spentSinceUsd).toBe(2); // the $5 spent on the 20th is before the check
    expect(s.credit.estimatedLeftUsd).toBe(13); // 10 + 5 - 2
    expect(s.totals.costUsd).toBe(7);
  });

  it("with only top-ups, credit left = everything added - everything spent", () => {
    const s = summarize([use("2026-11-28T10:00:00Z", 1.5)], [credit("top_up", 10, "2026-11-27T00:00:00Z"), credit("top_up", 5, "2026-11-28T00:00:00Z")], NOW);
    expect(s.credit.totalLoadedUsd).toBe(15);
    expect(s.credit.estimatedLeftUsd).toBe(13.5);
  });

  it("a newer balance check replaces the running estimate (it corrects any drift)", () => {
    const s = summarize([use("2026-11-28T10:00:00Z", 3)], [credit("top_up", 10, "2026-11-27T00:00:00Z"), credit("balance_check", 6.4, "2026-11-29T00:00:00Z")], NOW);
    expect(s.credit.estimatedLeftUsd).toBe(6.4);
  });

  it("can go negative (credit used up), which the page shows as a warning", () => {
    expect(summarize([use("2026-11-28T10:00:00Z", 12)], [credit("top_up", 10, "2026-11-27T00:00:00Z")], NOW).credit.estimatedLeftUsd).toBe(-2);
  });

  it("reads numeric strings from the database", () => {
    const s = summarize([{ kind: "log", input_tokens: 5, output_tokens: 5, cost_usd: "0.123456", created_at: "2026-11-30T10:00:00Z" }], [{ kind: "top_up", amount_usd: "10.00", note: null, created_at: "2026-11-29T00:00:00Z" }], NOW);
    expect(s.totals.costUsd).toBe(0.1235);
    expect(s.credit.totalLoadedUsd).toBe(10);
  });
});

describe("money text and the credit form", () => {
  it("formats dollars", () => {
    expect(usd(0)).toBe("$0.00");
    expect(usd(0.001)).toBe("<$0.01");
    expect(usd(1.239)).toBe("$1.24");
    expect(usd(-2)).toBe("-$2.00");
  });
  it("accepts a normal entry and rounds to cents", () => {
    expect(creditBody.parse({ kind: "top_up", amount_usd: 7.256, note: "  first load " })).toEqual({ kind: "top_up", amount_usd: 7.26, note: "first load" });
  });
  it("refuses negatives, huge numbers, other kinds and extra fields", () => {
    expect(creditBody.safeParse({ kind: "top_up", amount_usd: -1 }).success).toBe(false);
    expect(creditBody.safeParse({ kind: "top_up", amount_usd: 1_000_000 }).success).toBe(false);
    expect(creditBody.safeParse({ kind: "refund", amount_usd: 5 }).success).toBe(false);
    expect(creditBody.safeParse({ kind: "top_up", amount_usd: 5, extra: 1 }).success).toBe(false);
    expect(creditBody.safeParse({ kind: "top_up", amount_usd: "5" }).success).toBe(false);
  });
});
