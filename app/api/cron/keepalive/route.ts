import { NextResponse } from "next/server";
import { allowAttempt, clientIp } from "@/lib/auth/rate-limit";
import { safeEqual } from "@/lib/auth/session";
import { db } from "@/lib/db/client";

// Daily keep-alive (Noah, Dec 8): Vercel Cron calls this once a day (vercel.json) and it makes one tiny read from the
// database, so the Supabase project always has recent activity and is not paused for inactivity. It changes nothing,
// stores nothing and returns no data.
//
// This is the one route outside the password gate (proxy.ts lets this exact path through), so it protects itself:
// it only runs for a request that carries `Authorization: Bearer <CRON_SECRET>`, which Vercel adds on its own when the
// CRON_SECRET environment variable is set. With no CRON_SECRET set the route refuses everything (it fails closed).
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ error: "Keep-alive isn't set up." }, { status: 503 });
  if (!allowAttempt(`cron:${clientIp(request)}`, 20)) return NextResponse.json({ error: "Too many requests." }, { status: 429 });

  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  let allowed = false;
  try {
    allowed = given.length > 0 && (await safeEqual(given, secret));
  } catch {
    return NextResponse.json({ error: "Keep-alive isn't set up." }, { status: 503 });
  }
  if (!allowed) return NextResponse.json({ error: "Not allowed." }, { status: 401 });

  try {
    const { error } = await db().from("teams").select("id").limit(1);
    if (error) {
      console.error("Keep-alive read failed:", error.code ?? "no-code");
      return NextResponse.json({ ok: false }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
