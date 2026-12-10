import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoStats } from "@/components/nav/no-stats";
import { StoredSeason } from "@/components/season/stored-season";
import { SheetsManager } from "@/components/sheets/sheets-manager";
import { requireMember } from "@/lib/auth/server";
import { listSeasons } from "@/lib/db/admin";
import { getTeamBySlug, tryDb } from "@/lib/db/read";
import { loadStoredSeason } from "@/lib/db/season";
import { listSheetGames } from "@/lib/db/sheet-games";
import { combineSheetGames } from "@/lib/season-sheets/merge";
import { hasSeason } from "@/lib/teams/options";

export const metadata: Metadata = { title: "Seasons · Roslyn Film Analyzer" };

// The Seasons tab (every team). Section 1: the game sheets (uploaded sheets, plus games the AI filled in once games are
// analyzed). Sections after that: season trends found from each analyzed game.
async function Seasons({ params, searchParams }: { params: PageProps<"/t/[slug]/seasons">["params"]; searchParams: PageProps<"/t/[slug]/seasons">["searchParams"] }) {
  await requireMember();
  const { slug } = await params;
  const { season: seasonParam } = await searchParams;
  const result = await tryDb(async () => {
    const team = await getTeamBySlug(slug);
    if (!team) return null;
    const seasons = await listSeasons();
    const wanted = typeof seasonParam === "string" ? seasonParam : undefined;
    const season = seasons.find((s) => s.id === wanted) ?? seasons.find((s) => s.is_current) ?? seasons[0] ?? null;
    if (!season || !hasSeason(team.sport)) return { team, seasons, season, stored: null, uploaded: [] };
    const stored = await loadStoredSeason({ id: team.id, sport: team.sport as "basketball" | "lacrosse" }, season);
    const uploaded = team.sport === "basketball" ? await listSheetGames(team.id, season.id) : [];
    return { team, seasons, season, stored, uploaded };
  });
  if (!result.ok) return <p role="alert" className="text-sm text-warning-text">{result.message}</p>;
  if (!result.data) return null; // the layout shows the 404
  const { team, seasons, season, stored, uploaded } = result.data;
  if (team.archived) return <p className="text-muted">This team is archived.</p>;
  if (!hasSeason(team.sport)) return <NoStats title="Season data isn't set up for this sport yet" detail="Seasons will fill in once this sport's stats are added." />;
  if (!season || !stored) return <p className="text-muted">No season is set up yet.</p>;

  const combined = team.sport === "basketball" ? combineSheetGames(uploaded, stored.aiSheetGames) : null;
  return (
    <div className="space-y-12">
      {seasons.length > 1 && (
        <nav aria-label="Season" className="flex flex-wrap gap-2">
          {seasons.map((s) => (
            <Link
              key={s.id}
              href={`/t/${slug}/seasons?season=${s.id}`}
              aria-current={s.id === season.id ? "true" : undefined}
              className={`btn min-h-9 border px-3 ${s.id === season.id ? "border-accent bg-[oklch(from_var(--accent)_l_c_h/0.1)]" : "border-border-strong bg-surface"}`}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      )}
      {combined && (
        <section id="sheets" className="scroll-mt-20">
          <h2 className="mb-4 text-xl font-semibold tracking-[-0.01em]">Game sheets</h2>
          <SheetsManager teamId={team.id} games={combined.games} hiddenAi={combined.hidden} canUpload={season.is_current} />
        </section>
      )}
      <section id="trends" className="scroll-mt-20">
        <h2 className="mb-4 text-xl font-semibold tracking-[-0.01em]">Season trends from analyzed games</h2>
        <StoredSeason data={stored} />
      </section>
    </div>
  );
}

export default function SeasonsPage({ params, searchParams }: PageProps<"/t/[slug]/seasons">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Seasons params={params} searchParams={searchParams} />
    </Suspense>
  );
}
