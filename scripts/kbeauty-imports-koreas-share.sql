-- K-beauty Exports · Korea's share — weight (the "Value and weight" row) and
-- Australia (ABS's trade statistics, as republished on the National Freight
-- Data Hub). Run ONCE in the Supabase SQL editor, in a NEW query, after
-- scripts/kbeauty-imports.sql and scripts/kbeauty-imports-us.sql. Safe to
-- re-run: every statement is idempotent. No existing row is read, changed or
-- deleted; a column is added, the allowed values grow, and one table is new.

-- 1. Weight: kilograms per (source, reporter, partner, hs, period). NULL means
--    none (the US before Jan 2020, which publishes none; Australia always: its
--    files carry a weight, but an incomplete one, so none is read) — never 0
--    for "unknown". The existing grants on the table cover the new column.
alter table public.kb_import_obs add column if not exists kg numeric;
alter table public.kb_import_obs drop constraint if exists kb_import_obs_kg_check;
alter table public.kb_import_obs add  constraint kb_import_obs_kg_check
  check (kg is null or kg >= 0);

-- 2. Australia: source 'nfdh', reporter 'AU', currency 'AUD'.
alter table public.kb_import_obs  drop constraint if exists kb_import_obs_source_check;
alter table public.kb_import_obs  add  constraint kb_import_obs_source_check
  check (source in ('estat', 'comext', 'census', 'nfdh'));

alter table public.kb_import_obs  drop constraint if exists kb_import_obs_reporter_check;
alter table public.kb_import_obs  add  constraint kb_import_obs_reporter_check
  check (reporter in ('JP', 'EU27', 'US', 'AU'));

alter table public.kb_import_obs  drop constraint if exists kb_import_obs_currency_check;
alter table public.kb_import_obs  add  constraint kb_import_obs_currency_check
  check (currency in ('JPY', 'EUR', 'USD', 'AUD'));

alter table public.kb_import_runs drop constraint if exists kb_import_runs_source_check;
alter table public.kb_import_runs add  constraint kb_import_runs_source_check
  check (source in ('estat', 'comext', 'census', 'nfdh'));

-- 3. Australia's quarterly history (Jul 2005 – Jun 2020), kept apart from the
--    monthly table so no monthly reader can mistake a quarter for a month.
--    About 3,600 rows.
create table if not exists public.kb_import_qtr (
  source     text        not null check (source = 'nfdh'),
  reporter   text        not null check (reporter = 'AU'),
  partner    text        not null check (partner <> ''),
  hs         text        not null default '3304' check (hs = '3304'),
  quarter    text        not null check (quarter ~ '^[0-9]{4}-Q[1-4]$'),
  value      numeric     not null check (value >= 0),
  currency   text        not null check (currency = 'AUD'),
  updated_at timestamptz not null default now(),
  primary key (source, reporter, partner, hs, quarter)
);

-- Server-only, as for kb_import_obs: RLS off, access granted explicitly
-- (projects whose default privileges do not auto-grant new tables answer
-- "permission denied" otherwise). Upserted — insert plus update, never delete.
alter table public.kb_import_qtr disable row level security;
revoke all on public.kb_import_qtr from anon, authenticated;
grant select, insert, update on public.kb_import_qtr to service_role;

-- Check: this should list six rows — the kg check, the four widened checks
-- (each naming 'nfdh', 'AU' or 'AUD') and the new table's primary key.
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as def
from pg_constraint
where conname in ('kb_import_obs_kg_check', 'kb_import_obs_source_check',
                  'kb_import_obs_reporter_check', 'kb_import_obs_currency_check',
                  'kb_import_runs_source_check', 'kb_import_qtr_pkey')
order by 1, 2;
