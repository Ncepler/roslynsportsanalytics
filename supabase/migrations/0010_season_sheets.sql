-- 0010_season_sheets.sql: stores the club's hand-filled "Roslyn Offense" / "Roslyn Defense" sheets, one row per game tab,
-- so the site can graph how the numbers change through the season.
-- Run in the Supabase SQL editor (club account) after 0009. Idempotent; changes no existing data.
--
-- offense / defense are jsonb: { "M": {...}, "Z": {...}, "F": {...} }, each row holding possessions and the 14 stat
-- columns as numbers (null = blank). Numbers only: no tracker names, no pictures, no files (uploads are read, then thrown away).
-- One row per (team, season, tab name); uploading the same tab again replaces it.

create table if not exists public.sheet_games (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  season_id  uuid not null references public.seasons(id) on delete cascade,
  label      text not null check (char_length(label) between 1 and 80),
  position   integer not null default 0 check (position >= 0),
  offense    jsonb,
  defense    jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, season_id, label)
);
create index if not exists sheet_games_team_season on public.sheet_games (team_id, season_id, position);

-- Same two locks as every other table: row level security on (no policies), and no access for the public roles.
alter table public.sheet_games enable row level security;
revoke all on table public.sheet_games from anon, authenticated;
grant select, insert, update, delete on table public.sheet_games to service_role;

-- Verify: should show rls_on = true, anon_can_read = false, server_can_read = true.
select c.relname as table_name,
       c.relrowsecurity as rls_on,
       has_table_privilege('anon', c.oid, 'select') as anon_can_read,
       has_table_privilege('service_role', c.oid, 'select') as server_can_read
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname = 'sheet_games';
