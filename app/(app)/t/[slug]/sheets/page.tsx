import type { Metadata } from "next";
import { Suspense } from "react";
import { SheetsManager } from "@/components/sheets/sheets-manager";
import { NoStats } from "@/components/nav/no-stats";
import { requireMember } from "@/lib/auth/server";
import { listSheetGames } from "@/lib/db/sheet-games";
import { getCurrentSeasonId } from "@/lib/db/sheet-season";
import { getTeamBySlug, tryDb } from "@/lib/db/read";

export const metadata: Metadata = { title: "Season sheets · Roslyn Film Analyzer" };

// The club's hand-filled Roslyn Offense / Roslyn Defense sheets: upload the downloaded Google Sheet (or a picture),
// check what was read, save, and see how the numbers change through the season.
async function Sheets({ params }: { params: PageProps<"/t/[slug]/sheets">["params"] }) {
  await requireMember();
  const { slug } = await params;
  const result = await tryDb(async () => {
    const team = await getTeamBySlug(slug);
    if (!team) return null;
    const seasonId = team.sport === "basketball" ? await getCurrentSeasonId() : null;
    return { team, games: seasonId ? await listSheetGames(team.id, seasonId) : [], hasSeason: Boolean(seasonId) };
  });
  if (!result.ok) return <p role="alert" className="text-sm text-warning-text">{result.message}</p>;
  if (!result.data) return null; // the layout shows the 404
  const { team, games, hasSeason } = result.data;
  if (team.archived) return <p className="text-muted">This team is archived.</p>;
  if (team.sport !== "basketball") return <NoStats title="Season sheets are for basketball" detail="The Offense and Defense sheets only exist for basketball." />;
  if (!hasSeason) return <p className="text-muted">No season is set up yet.</p>;
  return <SheetsManager teamId={team.id} games={games} />;
}

export default function SheetsPage({ params }: PageProps<"/t/[slug]/sheets">) {
  return (
    <Suspense fallback={null}>
      <Sheets params={params} />
    </Suspense>
  );
}
