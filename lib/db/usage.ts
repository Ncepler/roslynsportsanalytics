import { costOf, summarize, USAGE_KINDS, type CreditRow, type UsageKind, type UsageRow, type UsageSummary } from "@/lib/gemini/spend";
import { db } from "./client";
import { dbFail, DbError } from "./errors";

// Gemini spend tracking (migration 0008). Only numbers are stored: token counts and the cost the app worked out from
// them. Never the prompt, the answer, the video or a name.

/** The table doesn't exist yet (0008 not run), or the API hasn't seen it. */
const tablesMissing = (code?: string) => code === "42P01" || code === "PGRST205" || code === "PGRST200";

export type UsageInput = { interactionId: string; kind: UsageKind; model: string; inputTokens: number; outputTokens: number };

let warned = false;

/**
 * Records one finished Gemini request. Never throws: spend tracking must not break an analysis. A request seen twice
 * (the browser polls) is counted once, because interaction_id is unique.
 */
export async function recordUsage(u: UsageInput): Promise<void> {
  try {
    if (!(USAGE_KINDS as readonly string[]).includes(u.kind) || !u.interactionId) return;
    const inputTokens = Math.max(0, Math.round(u.inputTokens || 0));
    const outputTokens = Math.max(0, Math.round(u.outputTokens || 0));
    const { error } = await db()
      .from("gemini_usage")
      .upsert(
        { interaction_id: u.interactionId.slice(0, 200), kind: u.kind, model: u.model.slice(0, 80), input_tokens: inputTokens, output_tokens: outputTokens, cost_usd: costOf(u.model, inputTokens, outputTokens) },
        { onConflict: "interaction_id", ignoreDuplicates: true },
      );
    if (error && !warned) {
      warned = true;
      console.error("Couldn't record Gemini usage:", error.code ?? "no-code", tablesMissing(error.code) ? "(run migration 0008)" : "");
    }
  } catch {
    // swallowed on purpose
  }
}

const PAGE = 1000; // the database API returns at most this many rows per request

async function all<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 100 * PAGE; from += PAGE) {
    const { data, error } = await db().from(table).select(columns).order("created_at").range(from, from + PAGE - 1);
    if (error) {
      if (tablesMissing(error.code)) throw new DbError(503, "Spend tracking isn't set up yet. Run migration 0008 in Supabase.", "needs_migration");
      dbFail(error);
    }
    out.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

export async function loadUsageSummary(now: Date = new Date()): Promise<UsageSummary> {
  const [usage, credit] = await Promise.all([all<UsageRow>("gemini_usage", "kind, input_tokens, output_tokens, cost_usd, created_at"), all<CreditRow>("credit_log", "id, kind, amount_usd, note, created_at")]);
  return summarize(usage, credit, now);
}

/** An admin typed this: money added, or the balance Google's console shows right now. */
export async function addCreditEntry(entry: { kind: "top_up" | "balance_check"; amount_usd: number; note?: string | null }): Promise<void> {
  const { error } = await db().from("credit_log").insert({ kind: entry.kind, amount_usd: entry.amount_usd, note: entry.note?.trim() || null });
  if (error) {
    if (tablesMissing(error.code)) throw new DbError(503, "Spend tracking isn't set up yet. Run migration 0008 in Supabase.", "needs_migration");
    dbFail(error);
  }
}

/** Counts for the Admin "club" box: how much is in the database and what is happening right now. */
export async function loadClubCounts(): Promise<{ teams: number; games: number; analyzed: number; beingAnalyzed: number }> {
  const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const [teams, games, analyzed, busy] = await Promise.all([
    db().from("teams").select("id", { count: "exact", head: true }).eq("archived", false),
    db().from("games").select("id", { count: "exact", head: true }),
    db().from("games").select("id", { count: "exact", head: true }).eq("status", "analyzed"),
    // A fresh claim: someone is analyzing this game right now (claims older than 30 minutes have expired).
    db().from("games").select("id", { count: "exact", head: true }).eq("status", "scheduled").gt("analyzing_since", cutoff),
  ]);
  for (const r of [teams, games, analyzed]) if (r.error) dbFail(r.error);
  return { teams: teams.count ?? 0, games: games.count ?? 0, analyzed: analyzed.count ?? 0, beingAnalyzed: busy.error ? 0 : (busy.count ?? 0) };
}
