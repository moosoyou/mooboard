-- K-beauty Exports (Korea Customs trade statistics) — run ONCE in the Supabase
-- SQL editor. (Repo convention: tables are created out-of-band; see the header
-- of lib/kbeauty/tradeStore.supabase.ts.) Safe to re-run.
--
-- kb_trade_obs     append-only, one row per (source, flow, HS line, partner,
--                  month) per VINTAGE. The writer inserts a row only when the
--                  cell is new or its value or weight differs from the latest
--                  vintage, so Korea Customs' monthly re-statements become
--                  dated vintages and an unchanged re-read writes nothing.
--                  Zero rows are real: a successful read of a PUBLISHED month
--                  with no line for a partner is banked as 0, so "read, nothing
--                  shipped" and "never read" stay different things.
-- kb_trade_latest  the latest vintage of every cell.
-- kb_trade_packed  the read view the app pages through: latest vintage plus
--                  first banked vintage, one row per (partner, month) with the lines as
--                  a JSON object. No bucket, region or sum is baked in — every
--                  definition lives in TypeScript and applies at read time.
-- kb_trade_run     one row per cron or backfill run, naming every failed call.
--
-- Serving speed: scripts/kbeauty-trade-serving.sql re-points kb_trade_packed
-- at a trigger-maintained stored copy (same columns and rows). Re-running THIS
-- file after it points the view back at the live aggregate — still correct,
-- only slower — so run the serving file again after it.

create table if not exists public.kb_trade_obs (
  source      text    not null,            -- 'kcs' = Korea Customs via data.go.kr
  flow        text    not null,            -- 'export'
  hs10        text    not null check (hs10 ~ '^[0-9]{10}$'),
  partner     text    not null,            -- ISO 3166-1 alpha-2, or 'WORLD'
  period      text    not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  value_usd   numeric not null check (value_usd >= 0),   -- FOB, US dollars
  qty_kg      numeric not null check (qty_kg >= 0),      -- net kilograms
  first_seen  date    not null,            -- the KST day this vintage was read
  observed_at timestamptz not null default now(),
  primary key (source, flow, hs10, partner, period, first_seen)
);

-- The read views filter on (source, flow, period); the primary key leads with
-- hs10, so it cannot serve that range.
create index if not exists kb_trade_obs_period_idx
  on public.kb_trade_obs (source, flow, period, partner);

create or replace view public.kb_trade_latest
  with (security_invoker = true) as
select distinct on (source, flow, hs10, partner, period)
  source, flow, hs10, partner, period, value_usd, qty_kg, first_seen
from public.kb_trade_obs
order by source, flow, hs10, partner, period, first_seen desc;

create or replace view public.kb_trade_packed
  with (security_invoker = true) as
select source, flow, partner, period,
       jsonb_object_agg(hs10, jsonb_build_array(value_usd, qty_kg, first_value_usd, vintages)) as cells
from (
  select source, flow, hs10, partner, period,
         (array_agg(value_usd order by first_seen desc))[1] as value_usd,
         (array_agg(qty_kg    order by first_seen desc))[1] as qty_kg,
         (array_agg(value_usd order by first_seen asc))[1]  as first_value_usd,
         count(*)::int                                      as vintages
  from public.kb_trade_obs
  group by source, flow, hs10, partner, period
) c
group by source, flow, partner, period;

create table if not exists public.kb_trade_run (
  id              uuid primary key default gen_random_uuid(),
  source          text not null default 'kcs',
  ran_at          timestamptz not null default now(),
  status          text not null,   -- ok | partial | error | not_configured | up_to_date
  expected_period text,            -- the month due when the run started
  newest_period   text,            -- the newest month the run found published
  requested       int  not null default 0,
  ok              int  not null default 0,
  failed          int  not null default 0,
  failed_keys     text[] not null default '{}',
  inserted        int  not null default 0,
  note            text
);

create index if not exists kb_trade_run_source_ran_at_idx
  on public.kb_trade_run (source, ran_at desc);

-- Server-only: the service_role key never reaches the browser, so RLS stays off
-- and access is granted explicitly (projects whose default privileges do not
-- auto-grant new tables answer "permission denied" otherwise). NO update or
-- delete grant on kb_trade_obs or kb_trade_run — append-only by grant; a
-- same-day re-run of an identical row inserts with ON CONFLICT DO NOTHING.
-- The views are security_invoker, so they read with the caller's rights on
-- kb_trade_obs. anon and authenticated get nothing: the app never uses them.
alter table public.kb_trade_obs disable row level security;
alter table public.kb_trade_run disable row level security;

revoke all on public.kb_trade_obs, public.kb_trade_run, public.kb_trade_latest, public.kb_trade_packed from anon, authenticated;

grant select, insert on public.kb_trade_obs to service_role;
grant select, insert on public.kb_trade_run to service_role;
grant select on public.kb_trade_latest, public.kb_trade_packed to service_role;

-- Optional check, as the role the app uses (then clean up as postgres):
--   set role service_role;
--   insert into public.kb_trade_obs (source, flow, hs10, partner, period, value_usd, qty_kg, first_seen)
--     values ('kcs', 'export', '3304991000', 'ZZ', '2000-01', 1, 1, '2000-01-01');  -- succeeds
--   select * from public.kb_trade_packed where partner = 'ZZ';                      -- one row
--   delete from public.kb_trade_obs where partner = 'ZZ';                           -- permission denied (append-only)
--   reset role;
--   delete from public.kb_trade_obs where partner = 'ZZ';                           -- as postgres: removes the probe
