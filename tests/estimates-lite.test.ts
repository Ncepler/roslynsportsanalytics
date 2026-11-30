import { describe, expect, it } from "vitest";
import { estimate } from "@/lib/sports/estimate";
import { getModel } from "@/lib/sports/models";
import { modelForSport, SPORT_REGISTRY } from "@/lib/sports/registry";

const lite = getModel("gemini-3.5-flash-lite")!;
const r2 = (n: number) => Math.round(n * 100) / 100;

describe("every sport runs on Flash-Lite and the estimates follow", () => {
  it("all sports use gemini-3.5-flash-lite", () => {
    for (const s of SPORT_REGISTRY) expect(modelForSport(s).id).toBe("gemini-3.5-flash-lite");
  });

  it("Flash-Lite is $0.30 in / $2.50 out per million tokens, with no price change coming", () => {
    expect(lite.prices).toHaveLength(1);
    expect(lite.prices[0]).toMatchObject({ inputPerMillion: 0.3, outputPerMillion: 2.5 });
    const b = SPORT_REGISTRY.find((s) => s.id === "basketball")!;
    expect(estimate(b, lite, b.analysis.fps, b.analysis.footageMinutes, "2026-11-30").priceChange).toBeNull();
    expect(estimate(b, lite, b.analysis.fps, b.analysis.footageMinutes, "2027-01-02").costUsd).toBe(estimate(b, lite, b.analysis.fps, b.analysis.footageMinutes, "2026-11-30").costUsd);
  });

  it("a 90-minute basketball game at 3 fps is about 40 cents (input $0.30/M, 40k output tokens at $2.50/M)", () => {
    const b = SPORT_REGISTRY.find((s) => s.id === "basketball")!;
    // 90 min * 60 s * (66 tokens * 3 fps + 32 audio) = 1,242,000 input tokens; 40,000 output tokens.
    const e = estimate(b, lite, 3, 90, "2026-11-30");
    expect(e.inputTokens).toBe(1_242_000);
    expect(r2(e.costUsd)).toBe(r2((1_242_000 / 1e6) * 0.3 + (40_000 / 1e6) * 2.5));
    expect(r2(e.costUsd)).toBeCloseTo(0.47, 2);
  });

  it("Flash-Lite is cheaper than the old 3.8 Flash estimate for every sport", () => {
    const flash = getModel("gemini-3.8-flash")!;
    for (const s of SPORT_REGISTRY) {
      const a = estimate(s, lite, s.analysis.fps, s.analysis.footageMinutes, "2026-11-30").costUsd;
      const b = estimate(s, flash, s.analysis.fps, s.analysis.footageMinutes, "2026-11-30").costUsd;
      expect(a).toBeLessThan(b);
    }
  });
});
