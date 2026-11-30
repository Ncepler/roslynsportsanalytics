-- 0008_usage_and_credit.sql: lets the admin page show how much Gemini credit is left and how much has been spent.
-- Run in the Supabase SQL editor (club account) after 0007. Idempotent; changes no existing data.
--
-- gemini_usage: one row per finished Gemini request (token counts and the cost worked out from them by the app).
--   No video, no prompts, no answers, no names: only numbers. interaction_id is unique, so a request polled twice
--   is counted once.
-- credit_log: what the admin typed on the Admin page: money added ("top_up") or the balance Google's console showed
--   at that moment ("balance_check"). The app can't read Google's balance, so "credit left" is the last balance
--   check, plus top-ups since, minus spend since.

create table if not exists public.gemini_usage (
  id             uuid primary key default gen_random_uuid(),
  interaction_id text not null unique,
  kind           text not null check (kind in ('gate', 'appearance', 'log', 'events', 'registry', 'text')),
  model          text not null,
  input_tokens   integer not null default 0 check (input_tokens >= 0),
  output_tokens  integer not null default 0 check (output_tokens >= 0),
  cost_usd       numeric(12, 6) not null default 0 check (cost_usd >= 0),
  created_at     timestamptz not null default now()
);
create index if not exists gemini_usage_created_at on public.gemini_usage (created_at);

create table if not exists public.credit_log (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('top_up', 'balance_check')),
  amount_usd numeric(10, 2) not null check (amount_usd >= 0 and amount_usd <= 100000),
  note       text check (note is null or char_length(note) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists credit_log_created_at on public.credit_log (created_at);

-- Same two locks as every other table: row level security on (no policies), and no access for the public roles.
alter table public.gemini_usage enable row level security;
alter table public.credit_log   enable row level security;
revoke all on table public.gemini_usage, public.credit_log from anon, authenticated;
grant select, insert on table public.gemini_usage, public.credit_log to service_role;

-- Verify: both rows should show rls_on = true, anon_can_read = false, server_can_read = true.
select c.relname as table_name,
       c.relrowsecurity as rls_on,
       has_table_privilege('anon', c.oid, 'select') as anon_can_read,
       has_table_privilege('service_role', c.oid, 'select') as server_can_read
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname in ('gemini_usage', 'credit_log')
order by c.relname;
