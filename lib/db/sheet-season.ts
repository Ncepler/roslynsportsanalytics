import { db } from "./client";
import { dbFail } from "./errors";

/** The current season's id, or null when none is current. */
export async function getCurrentSeasonId(): Promise<string | null> {
  const { data, error } = await db().from("seasons").select("id").eq("is_current", true).maybeSingle();
  if (error) dbFail(error);
  return (data?.id as string | undefined) ?? null;
}
