// The daily Supabase keep-alive: refuses everything without CRON_SECRET, and does one harmless read when called right.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reads: [] as string[],
  result: { error: null as null | { code?: string } },
  throwInDb: false,
}));

vi.mock("@/lib/db/client", () => ({
  db: () => {
    if (h.throwInDb) throw new Error("database is down");
    return { from: (table: string) => ({ select: () => ({ limit: () => (h.reads.push(table), Promise.resolve(h.result)) }) }) };
  },
}));
vi.mock("server-only", () => ({}));

import { GET } from "@/app/api/cron/keepalive/route";
import { proxy } from "@/proxy";

const SECRET = "cron-secret-for-tests-0123456789";
let n = 0;
const call = (headers: Record<string, string> = {}) =>
  GET(new Request("https://club.example/api/cron/keepalive", { headers: { "x-forwarded-for": `10.5.${Math.floor(++n / 250)}.${n % 250}`, ...headers } }));

beforeEach(() => {
  process.env.SESSION_SECRET = "x".repeat(48);
  process.env.CRON_SECRET = SECRET;
  h.reads.length = 0;
  h.result.error = null;
  h.throwInDb = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("keep-alive route", () => {
  it("with the right secret it reads one row and answers ok (and returns no data)", async () => {
    const res = await call({ authorization: `Bearer ${SECRET}` });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(h.reads).toEqual(["teams"]);
  });

  it("refuses everything when CRON_SECRET is not set (fails closed), without touching the database", async () => {
    delete process.env.CRON_SECRET;
    expect((await call({ authorization: "Bearer anything" })).status).toBe(503);
    expect((await call()).status).toBe(503);
    process.env.CRON_SECRET = "short";
    expect((await call({ authorization: "Bearer short" })).status).toBe(503);
    expect(h.reads).toEqual([]);
  });

  it.each([[{}], [{ authorization: "" }], [{ authorization: "Bearer " }], [{ authorization: "Bearer wrong" }], [{ authorization: SECRET }], [{ authorization: `Basic ${SECRET}` }], [{ authorization: `Bearer ${SECRET}x` }], [{ authorization: `Bearer ${SECRET.slice(0, -1)}` }]])(
    "refuses a request without the exact secret (%j) and never reads the database",
    async (headers) => {
      expect((await call(headers as Record<string, string>)).status).toBe(401);
      expect(h.reads).toEqual([]);
    },
  );

  it("a database problem is a plain 502 with no details", async () => {
    h.result.error = { code: "PGRST301" };
    const res = await call({ authorization: `Bearer ${SECRET}` });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false });
    h.throwInDb = true;
    expect((await call({ authorization: `Bearer ${SECRET}` })).status).toBe(502);
  });

  it("is rate limited per address", async () => {
    const fixed = { "x-forwarded-for": "10.99.99.99" };
    const codes: number[] = [];
    for (let i = 0; i < 25; i++) codes.push((await GET(new Request("https://club.example/api/cron/keepalive", { headers: fixed }))).status);
    expect(codes.slice(0, 20).every((c) => c === 401)).toBe(true);
    expect(codes.slice(20).every((c) => c === 429)).toBe(true);
  });
});

describe("the gate in front of it (proxy.ts)", () => {
  const req = (path: string, method = "GET") => new NextRequest(`https://club.example${path}`, { method, headers: { host: "club.example" } });

  it("lets exactly this path through without a login (the route checks its own secret)", async () => {
    expect((await proxy(req("/api/cron/keepalive"))).status).toBe(200);
  });

  it("every other path under /api/cron, and look-alikes, still need a login", async () => {
    for (const p of ["/api/cron", "/api/cron/", "/api/cron/other", "/api/cron/keepalive/", "/api/cron/keepalive/x", "/api/cron/keepalive.json", "/api/cron//keepalive"]) {
      const res = await proxy(req(p));
      expect(res.status, p).toBe(401);
    }
  });

  it("the other API routes are still behind the login", async () => {
    expect((await proxy(req("/api/admin/export"))).status).toBe(401);
    expect((await proxy(req("/api/games/save", "POST"))).status).toBe(401);
  });
});
