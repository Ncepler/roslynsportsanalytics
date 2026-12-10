import { NextResponse } from "next/server";
import { guarded, jsonError } from "@/lib/api";
import { deleteSheetGame } from "@/lib/db/sheet-games";

// Removes one saved sheet game (the page asks first). The team id in the query keeps one team from deleting another's.
export async function DELETE(request: Request, ctx: RouteContext<"/api/season-sheets/[id]">) {
  return guarded(request, async () => {
    const { id } = await ctx.params;
    const teamId = new URL(request.url).searchParams.get("team_id") ?? "";
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(id) || !uuid.test(teamId)) return jsonError(400, "Invalid id.");
    await deleteSheetGame(id, teamId);
    return NextResponse.json({ ok: true });
  });
}
