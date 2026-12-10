import { describe, expect, it } from "vitest";
import { CODE_GAP_MS, typeKey, type TypedCode } from "@/lib/client/typed-code";

function typeAll(s: string, start: TypedCode, t0: number, step = 100) {
  let state = start;
  let submit: string | null = null;
  [...s].forEach((k, i) => {
    const r = typeKey(state, k, t0 + i * step);
    state = r.state;
    if (r.submit) submit = r.submit;
  });
  return { state, submit };
}

describe("typed code buffer", () => {
  it("submits after exactly ten digits and starts over", () => {
    const r = typeAll("1234567890", { digits: "", at: 0 }, 1000);
    expect(r.submit).toBe("1234567890");
    expect(r.state.digits).toBe("");
  });
  it("does not submit nine digits", () => {
    expect(typeAll("123456789", { digits: "", at: 0 }, 1000).submit).toBeNull();
  });
  it("a non-digit key or a long pause starts over", () => {
    expect(typeAll("12345a67890", { digits: "", at: 0 }, 1000).submit).toBeNull();
    const first = typeAll("12345", { digits: "", at: 0 }, 1000);
    const later = typeKey(first.state, "6", first.state.at + CODE_GAP_MS + 1);
    expect(later.state.digits).toBe("6");
  });
});
