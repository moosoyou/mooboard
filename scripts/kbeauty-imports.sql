-- K-beauty Exports · Share of imports (each importer's own HS 3304 statistics)
-- — run ONCE in the Supabase SQL editor. (Repo convention: tables are created
-- out-of-band; see the header of lib/kbeauty/importStore.supabase.ts.) Safe to
-- re-run: every statement is idempotent.
--
-- kb_import_obs   the LATEST value per (source, reporter, partner, hs, period).
--                 One row per origin and month of HS 3304 imports, in the
--                 importer's own currency: Japan from the Ministry of Finance
--                 files on e-Stat (source 'estat', reporter 'JP', partner = Japan
--                 Customs' three-digit country code, value in yen), the EU-27
--                 from Eurostat Comext DS-045409 (source 'comext', reporter
--                 'EU27', partner = GEONOM code, EXT_EU27_2020 included as the
--                 denominator, value in euros). A re-statement REPLACES the value
--                 (upsert); no vintages are kept — none is shown. Under 20,000
--                 rows (Japan 2015 on, the EU-27 2021 on).
--                 The US (source 'census', reporter 'US', partner = the Census
--                 Bureau's four-digit country code, '-' the total, value in
--                 dollars; about 14,300 rows, 2010 on) needs the widened checks
--                 of scripts/kbeauty-imports-us.sql, run after this file.
-- kb_import_runs  one row per source per cron or backfill run: status, the
--                 files banked (which also makes the backfill resumable), the
--                 rows written, a note naming any failure.
--
-- Until this file is run, /api/cron/kbeauty-imports answers 200
-- 'not_configured' without calling any source, and /api/kbeauty/imports
-- answers 200 with no markets.

create table if not exists public.kb_import_obs (
  source     text        not null check (source in ('estat', 'comext')),
  reporter   text        not null check (reporter in ('JP', 'EU27')),
  partner    text        not null check (partner <> ''),
  hs         text        not null default '3304' check (hs = '3304'),
  period     text        not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  value      numeric     not null check (value >= 0),
  currency   text        not null check (currency in ('JPY', 'EUR')),
  updated_at timestamptz not null default now(),
  primary key (source, reporter, partner, hs, period)
);

-- The read route pages one reporter at a time in (source, partner, period) order.
create index if not exists kb_import_obs_reporter_idx
  on public.kb_import_obs (reporter, hs, source, partner, period);

create table if not exists public.kb_import_runs (
  id            uuid        primary key default gen_random_uuid(),
  source        text        not null check (source in ('estat', 'comext')),
  ran_at        timestamptz not null default now(),
  status        text        not null,   -- ok | up_to_date | partial | layout_changed | refused (census) | throttled | error | not_published
  newest_period text,                   -- the newest month the run banked
  calls         int         not null default 0,
  files         text[]      not null default '{}',   -- 'year:statInfId@update-date' (estat), 'comext@LAST UPDATE', 'census:year@newest-month'
  upserted      int         not null default 0,
  note          text
);

create index if not exists kb_import_runs_ran_at_idx
  on public.kb_import_runs (ran_at desc);

-- Server-only: the service_role key never reaches the browser, so RLS stays off
-- and access is granted explicitly (projects whose default privileges do not
-- auto-grant new tables answer "permission denied" otherwise), as for the
-- trade tables. kb_import_obs is UPSERTED — insert plus update, never delete;
-- kb_import_runs is append-only — insert, no update or delete. anon and
-- authenticated get nothing: the app never uses them.
alter table public.kb_import_obs  disable row level security;
alter table public.kb_import_runs disable row level security;

revoke all on public.kb_import_obs, public.kb_import_runs from anon, authenticated;

grant select, insert, update on public.kb_import_obs  to service_role;
grant select, insert         on public.kb_import_runs to service_role;

-- Optional check, as the role the app uses (then clean up as postgres):
--   set role service_role;
--   insert into public.kb_import_obs (source, reporter, partner, period, value, currency)
--     values ('estat', 'JP', 'ZZZ', '2000-01', 1, 'JPY');                               -- succeeds
--   insert into public.kb_import_obs (source, reporter, partner, period, value, currency)
--     values ('estat', 'JP', 'ZZZ', '2000-01', 2, 'JPY')
--     on conflict (source, reporter, partner, hs, period) do update set value = excluded.value;  -- succeeds (upsert)
--   delete from public.kb_import_obs where partner = 'ZZZ';                            -- permission denied
--   reset role;
--   delete from public.kb_import_obs where partner = 'ZZZ';                            -- as postgres: removes the probe
--
-- Expected after the backfill (scripts/backfill-kb-imports.mjs):
--   select reporter, count(*), min(period), max(period) from public.kb_import_obs group by reporter;
--   -- JP from 2015-01, EU27 from 2021-01; together under 20,000 rows.
