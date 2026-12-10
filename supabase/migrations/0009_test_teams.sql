-- 0009_test_teams.sql: one hidden test team per sport (gender "test", level "test").
-- Safe to paste into the Supabase SQL editor. Insert only, idempotent (running it twice adds nothing the second time).
-- It touches no existing team, game or possession. The app hides these teams until the owner code is typed.
insert into public.teams (gender, level, sport, slug)
select 'test', 'test', s.sport, 'test-test-' || s.sport
from (values
  ('basketball'), ('lacrosse'), ('volleyball'), ('soccer'), ('football'), ('flag-football'),
  ('baseball'), ('softball'), ('tennis'), ('track'), ('cross-country'), ('swimming'),
  ('wrestling'), ('water-polo'), ('field-hockey'), ('ice-hockey'), ('golf'), ('badminton'),
  ('bowling'), ('fencing'), ('gymnastics'), ('cheerleading')
) as s(sport)
on conflict do nothing;

-- Check: should list 22 rows.
select gender, level, sport, slug from public.teams where gender = 'test' order by sport;
