import { NextResponse } from "next/server";
import { guarded, jsonError } from "@/lib/api";
import { getVideoInteraction } from "@/lib/gemini/client";
import { USAGE_KINDS, type UsageKind } from "@/lib/gemini/spend";

export const maxDuration = 15;

// Poll one background analysis. Returns the raw JSON text when done; the
// client parses it and all math happens in lib/derive.
export async function GET(request: Request, ctx: RouteContext<"/api/gemini/analyze/[id]">) {
  return guarded(request, async () => {
    const { id } = await ctx.params;
    if (!/^[\w.-]{1,200}$/.test(id)) return jsonError(400, "Invalid analysis id.");
    // The browser says which kind of pass this is, so the Admin spend page can split the cost. Anything unknown counts as "log".
    const asked = new URL(request.url).searchParams.get("kind") ?? "";
    const kind: UsageKind = (USAGE_KINDS as readonly string[]).includes(asked) && asked !== "text" && asked !== "gate" ? (asked as UsageKind) : "log";
    return NextResponse.json(await getVideoInteraction(id, kind));
  });
}
