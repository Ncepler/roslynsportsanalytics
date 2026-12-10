import { NextResponse } from "next/server";
import { guarded, jsonError, readJson } from "@/lib/api";
import { allowAttempt, clientIp } from "@/lib/auth/rate-limit";
import { SHOW_TEST_COOKIE } from "@/lib/auth/show-test";
import { createOwnerToken, safeEqual } from "@/lib/auth/session";

// Owner-only unlock (Noah's Nov 9 decision, narrowed Nov 12; Dec 10: also typed on a team Analyze screen, by members too (Noah); CLAUDE.md section 3
// rule 9). It only works inside the owner Gemini test on /admin, which saves
// nothing and counts toward nothing. The code lives only in the ADMIN_BYPASS_CODE
// env var, never in the code or the browser bundle. With the var unset the
// feature does not exist. A wrong code gets the same plain "no" as always.
export async function POST(request: Request) {
  return guarded(request, () => unlock(request));
}

async function unlock(request: Request): Promise<Response> {
  if (!allowAttempt(`admin:${clientIp(request)}`, 10)) return jsonError(429, "Too many tries.");
  const expected = process.env.ADMIN_BYPASS_CODE;
  const body = await readJson<{ code?: unknown }>(request);
  const code = typeof body?.code === "string" ? body.code : "";
  if (!expected || !code || !(await safeEqual(code, expected))) return NextResponse.json({ ok: false });
  const res = NextResponse.json({ ok: true, token: await createOwnerToken() });
  // Also reveals the hidden test teams in the lists, until the browser is closed.
  res.cookies.set(SHOW_TEST_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  return res;
}
