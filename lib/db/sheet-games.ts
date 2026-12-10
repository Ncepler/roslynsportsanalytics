import { db } from "./client";
import { DbError, dbFail } from "./errors";
import type { SheetGame } from "@/lib/season-sheets/metrics";
import type { SheetTable } from "@/lib/season-sheets/types";

type Row = { id: string; label: string; position: number; offense: SheetTable | null; defense: SheetTable | null };

/** The stored sheet games for one team and season, in game order. */
export async function listSheetGames(teamId: string, seasonId: string): Promise<SheetGame[]> {
  const { data, error } = await db().from("sheet_games").select("id,label,position,offense,defense").eq("team_id", teamId).eq("season_id", seasonId).order("position", { ascending: true }).limit(200);
  if (error) dbFail(error);
  return ((data ?? []) as Row[]).map((r) => ({ id: r.id, label: r.label, position: r.position, offense: r.offense, defense: r.defense }));
}

/**
 * Saves checked games. A tab with the same name for this team and season is replaced (its place in the order is kept);
 * new tabs go after the last one, in the order given. One request, so it is all or nothing.
 */
export async function saveSheetGames(teamId: string, seasonId: string, games: { label: string; offense: SheetTable | null; defense: SheetTable | null }[]): Promise<number> {
  const existing = await db().from("sheet_games").select("label,position").eq("team_id", teamId).eq("season_id", seasonId).limit(500);
  if (existing.error) dbFail(existing.error);
  const have = new Map(((existing.data ?? []) as { label: string; position: number }[]).map((r) => [r.label, r.position]));
  let next = Math.max(-1, ...have.values()) + 1;
  const rows = games.map((g) => ({
    team_id: teamId,
    season_id: seasonId,
    label: g.label,
    position: have.get(g.label) ?? next++,
    offense: g.offense,
    defense: g.defense,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await db().from("sheet_games").upsert(rows, { onConflict: "team_id,season_id,label" });
  if (error) dbFail(error);
  return rows.length;
}

export async function deleteSheetGame(id: string, teamId: string): Promise<void> {
  const { data, error } = await db().from("sheet_games").delete().eq("id", id).eq("team_id", teamId).select("id");
  if (error) dbFail(error);
  if (!data?.length) throw new DbError(404, "That game isn't there any more.");
}
