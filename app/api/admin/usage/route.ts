import { NextResponse } from "next/server";
import { adminGuarded } from "@/lib/api";
import { blobMode } from "@/lib/blob-config";
import { DbError } from "@/lib/db/errors";
import { loadClubCounts, loadUsageSummary } from "@/lib/db/usage";
import { geminiModel } from "@/lib/gemini/client";
import { passesNeeded } from "@/lib/gemini/prompt";
import { estimate } from "@/lib/sports/estimate";
import { defaultStatIds, getSport } from "@/lib/sports";
import { MODELS, rates } from "@/lib/sports/models";
import { getRegistrySport } from "@/lib/sports/registry";

// Everything the Admin "Gemini credit and spend" boxes show. Booleans say whether a setting exists; no key, password
// or code value is ever sent.
export async function GET(request: Request) {
  return adminGuarded(request, async () => {
    let summary = null;
    let needsMigration = false;
    try {
      summary = await loadUsageSummary();
    } catch (err) {
      if (err instanceof DbError && err.code === "needs_migration") needsMigration = true;
      else throw err;
    }
    const club = await loadClubCounts().catch(() => null);

    const modelId = geminiModel("basketball");
    const model = MODELS.find((m) => m.apiModelId === modelId || m.id === modelId) ?? null;
    const today = new Date().toISOString().slice(0, 10);
    const basketball = getRegistrySport("basketball");
    const price = model ? rates(model, today) : null;
    const game = model && basketball ? estimate(basketball, model, basketball.analysis.fps, basketball.analysis.footageMinutes, today) : null;
    // Each pass re-watches the whole video and costs the same, so a basketball game with every stat on costs the single-pass figure times the passes.
    const bbConfig = getSport("basketball");
    const passes = bbConfig ? passesNeeded(bbConfig, defaultStatIds(bbConfig)).length : 1;

    return NextResponse.json({
      summary,
      needsMigration,
      club,
      setup: {
        geminiKey: Boolean(process.env.GEMINI_API_KEY),
        tier: process.env.GEMINI_TIER === "paid" ? "paid" : "free",
        model: modelId,
        modelName: model?.displayName ?? modelId,
        modelKnown: Boolean(model),
        modelFromEnv: Boolean(process.env.GEMINI_MODEL),
        inputPerMillion: price?.inputPerMillion ?? null,
        outputPerMillion: price?.outputPerMillion ?? null,
        gameEstimateUsd: game ? Math.round(game.costUsd * passes * 100) / 100 : null,
        gameEstimateNote: basketball ? `${basketball.analysis.footageMinutes}-minute basketball game at ${basketball.analysis.fps} frames per second, all ${passes} passes` : null,
        clubPassword: Boolean(process.env.CLUB_PASSWORD),
        adminPassword: Boolean(process.env.ADMIN_PASSWORD),
        ownerCode: Boolean(process.env.ADMIN_BYPASS_CODE),
        videoHandoff: blobMode(),
      },
    });
  });
}
