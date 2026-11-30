// Recording what each Gemini request cost, with the Gemini SDK and the database mocked (no real call, no real data).
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  create: vi.fn(),
  get: vi.fn(),
  upsert: vi.fn(),
  upsertResult: { error: null as null | { code?: string } },
  throwInDb: false,
}));

vi.mock("@google/genai", () => ({
  PartMediaResolutionLevel: { MEDIA_RESOLUTION_HIGH: "HIGH", MEDIA_RESOLUTION_LOW: "LOW" },
  GoogleGenAI: class {
    interactions = { create: h.create, get: h.get };
    files = { get: vi.fn(), delete: vi.fn() };
    models = { countTokens: vi.fn(), list: async function* () {} };
  },
}));
vi.mock("@/lib/db/client", () => ({
  db: () => {
    if (h.throwInDb) throw new Error("database is down");
    return { from: (table: string) => ({ upsert: (row: unknown, opts: unknown) => (h.upsert(table, row, opts), Promise.resolve(h.upsertResult)) }) };
  },
}));
vi.mock("server-only", () => ({}));

import { generateJson, getVideoInteraction } from "@/lib/gemini/client";
import { recordUsage } from "@/lib/db/usage";

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key-not-real";
  delete process.env.GEMINI_MODEL;
  h.create.mockReset();
  h.get.mockReset();
  h.upsert.mockReset();
  h.upsertResult.error = null;
  h.throwInDb = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recording usage", () => {
  it("a finished video request is recorded once per id, with thinking tokens counted as output", async () => {
    h.get.mockResolvedValue({ status: "completed", output_text: "{}", model: "gemini-3.5-flash-lite", usage: { total_input_tokens: 1_000_000, total_output_tokens: 30_000, total_thought_tokens: 10_000 } });
    const r = await getVideoInteraction("int-1", "gate");
    expect(r).toMatchObject({ status: "done", inputTokens: 1_000_000 });
    expect(h.upsert).toHaveBeenCalledTimes(1);
    const [table, row, opts] = h.upsert.mock.calls[0];
    expect(table).toBe("gemini_usage");
    expect(row).toMatchObject({ interaction_id: "int-1", kind: "gate", model: "gemini-3.5-flash-lite", input_tokens: 1_000_000, output_tokens: 40_000 });
    expect((row as { cost_usd: number }).cost_usd).toBeCloseTo(0.3 + 0.1, 6); // $0.30 in + 40k out at $2.50/M
    expect(opts).toEqual({ onConflict: "interaction_id", ignoreDuplicates: true }); // polling the same id again can't double-count
  });

  it("a request still running is not recorded", async () => {
    h.get.mockResolvedValue({ status: "in_progress" });
    await getVideoInteraction("int-2");
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it("a text request (notes, summary, schedule) is recorded as 'text'", async () => {
    h.create.mockResolvedValue({ id: "t-1", output_text: "{}", usage: { total_input_tokens: 2000, total_output_tokens: 500 } });
    await generateJson({ prompt: "x", schema: {} });
    expect(h.upsert.mock.calls[0][1]).toMatchObject({ interaction_id: "t-1", kind: "text", model: "gemini-3.5-flash-lite", input_tokens: 2000, output_tokens: 500 });
  });

  it("a reply with no usage numbers records nothing", async () => {
    h.create.mockResolvedValue({ id: "t-2", output_text: "{}" });
    await generateJson({ prompt: "x", schema: {} });
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it("never breaks the analysis: a missing table or a down database is swallowed", async () => {
    h.upsertResult.error = { code: "42P01" };
    await expect(recordUsage({ interactionId: "a", kind: "log", model: "gemini-3.5-flash-lite", inputTokens: 1, outputTokens: 1 })).resolves.toBeUndefined();
    h.throwInDb = true;
    await expect(recordUsage({ interactionId: "b", kind: "log", model: "gemini-3.5-flash-lite", inputTokens: 1, outputTokens: 1 })).resolves.toBeUndefined();
    h.get.mockResolvedValue({ status: "completed", output_text: "{}", usage: { total_input_tokens: 5, total_output_tokens: 5 } });
    expect(await getVideoInteraction("int-3")).toMatchObject({ status: "done" });
  });

  it("stores numbers only: nothing else about the request goes in the row", async () => {
    h.create.mockResolvedValue({ id: "t-3", output_text: "secret answer", usage: { total_input_tokens: 10, total_output_tokens: 10 } });
    await generateJson({ prompt: "a prompt that mentions Roslyn players", schema: {} });
    expect(Object.keys(h.upsert.mock.calls[0][1] as object).sort()).toEqual(["cost_usd", "input_tokens", "interaction_id", "kind", "model", "output_tokens"]);
    expect(JSON.stringify(h.upsert.mock.calls)).not.toMatch(/secret answer|Roslyn players/);
  });

  it("refuses an unknown kind and negative or fractional token counts are cleaned", async () => {
    await recordUsage({ interactionId: "c", kind: "nope" as never, model: "m", inputTokens: 1, outputTokens: 1 });
    expect(h.upsert).not.toHaveBeenCalled();
    await recordUsage({ interactionId: "d", kind: "log", model: "gemini-3.5-flash-lite", inputTokens: -5, outputTokens: 2.6 });
    expect(h.upsert.mock.calls[0][1]).toMatchObject({ input_tokens: 0, output_tokens: 3 });
  });
});
