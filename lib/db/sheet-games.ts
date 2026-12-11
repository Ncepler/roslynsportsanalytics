import { db } from "./client";
import { DbError, dbFail } from "./errors";
import { mergeForSave, normalizeName } from "@/lib/season-sheets/merge";
import type { SheetGame } from "@/lib/season-sheets/metrics";
import type { SheetTable } from "@/lib/season-sheets/types";

type Row = { id: string; label: string; position: number; offense: SheetTable | null; defense: SheetTable | null; updated_at: string };

/** The uploaded sheet games for one team and season, in game order. */
export async function listSheetGames(teamId: string, seasonId: string): Promise<SheetGame[]> {
  const { data, error } = await db().from("sheet_games").select("id,label,position,offense,defense,updated_at").eq("team_id", teamId).eq("season_id", seasonId).order("position", { ascending: true }).limit(200);
  if (error) dbFail(error);
  return ((data ?? []) as Row[]).map((r) => ({ id: r.id, label: r.label, position: r.position, offense: r.offense, defense: r.defense, source: "sheet" as const, updatedAt: r.updated_at }));
}

export type SaveResult = { added: number; updated: number; unchanged: number };

/**
 * Saves checked games. Safe to repeat with the same workbook: a game with the same name (any capitals) is matched to
 * the saved one; if nothing changed it is left alone (so "information as of" stays truthful), if it changed it is
 * replaced (keeping its place in the order), and a table missing from the upload keeps the one already saved.
 * New games go after the last one, in the order given. Nothing is ever deleted here. One request, all or nothing.
 */
export async function saveSheetGames(teamId: string, seasonId: string, games: { label: string; offense: SheetTable | null; defense: SheetTable | null }[]): Promise<SaveResult> {
  const existing = await db().from("sheet_games").select("label,position,offense,defense").eq("team_id", teamId).eq("season_id", seasonId).limit(500);
  if (existing.error) dbFail(existing.error);
  const have = new Map(((existing.data ?? []) as Row[]).map((r) => [normalizeName(r.label), r]));
  let next = Math.max(-1, ...[...have.values()].map((r) => r.position)) + 1;
  const result: SaveResult = { added: 0, updated: 0, unchanged: 0 };
  const rows: Record<string, unknown>[] = [];
  const now = new Date().toISOString();
  for (const g of games) {
    const old = have.get(normalizeName(g.label));
    const merged = mergeForSave(old, g);
    if (merged.status === "same") {
      result.unchanged += 1;
      continue;
    }
    result[merged.status === "new" ? "added" : "updated"] += 1;
    rows.push({ team_id: teamId, season_id: seasonId, label: old?.label ?? g.label, position: old?.position ?? next++, offense: merged.offense, defense: merged.defense, updated_at: now });
  }
  if (rows.length > 0) {
    const { error } = await db().from("sheet_games").upsert(rows, { onConflict: "team_id,season_id,label" });
    if (error) dbFail(error);
  }
  return result;
}

export async function deleteSheetGame(id: string, teamId: string): Promise<void> {
  const { data, error } = await db().from("sheet_games").delete().eq("id", id).eq("team_id", teamId).select("id");
  if (error) dbFail(error);
  if (!data?.length) throw new DbError(404, "That game isn't there any more.");
}
