import { NextResponse } from "next/server";
import { guarded, jsonError } from "@/lib/api";
import { getTeam } from "@/lib/db/games";
import { getCurrentSeasonId } from "@/lib/db/sheet-season";
import { parse, sheetSaveBody } from "@/lib/db/schemas";
import { saveSheetGames } from "@/lib/db/sheet-games";

export const maxDuration = 30;

// Saves games a person has checked, for the current season. Numbers only. A tab with the same name is replaced.
export async function POST(request: Request) {
  return guarded(request, async () => {
    const body = parse(sheetSaveBody, await request.json().catch(() => null));
    const team = await getTeam(body.team_id);
    if (team.sport !== "basketball") return jsonError(400, "These sheets are for basketball teams.");
    const seasonId = await getCurrentSeasonId();
    if (!seasonId) return jsonError(409, "No season is set up yet.");
    const result = await saveSheetGames(team.id, seasonId, body.games);
    return NextResponse.json({ ok: true, ...result });
  });
}
