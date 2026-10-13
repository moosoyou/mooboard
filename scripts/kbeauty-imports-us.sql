-- K-beauty Exports · Share of imports — add the United States (US Census
-- Bureau, monthly imports by HS code and country of origin, in USD).
-- Run ONCE in the Supabase SQL editor, in a NEW query, after
-- scripts/kbeauty-imports.sql. Safe to re-run: each statement drops the old
-- check (if present) and adds the widened one. No row is read, changed or
-- deleted; only the allowed values grow.

alter table public.kb_import_obs  drop constraint if exists kb_import_obs_source_check;
alter table public.kb_import_obs  add  constraint kb_import_obs_source_check
  check (source in ('estat', 'comext', 'census'));

alter table public.kb_import_obs  drop constraint if exists kb_import_obs_reporter_check;
alter table public.kb_import_obs  add  constraint kb_import_obs_reporter_check
  check (reporter in ('JP', 'EU27', 'US'));

alter table public.kb_import_obs  drop constraint if exists kb_import_obs_currency_check;
alter table public.kb_import_obs  add  constraint kb_import_obs_currency_check
  check (currency in ('JPY', 'EUR', 'USD'));

alter table public.kb_import_runs drop constraint if exists kb_import_runs_source_check;
alter table public.kb_import_runs add  constraint kb_import_runs_source_check
  check (source in ('estat', 'comext', 'census'));

-- Check: these four should list the new values.
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as def
from pg_constraint
where conname in ('kb_import_obs_source_check', 'kb_import_obs_reporter_check',
                  'kb_import_obs_currency_check', 'kb_import_runs_source_check')
order by 1, 2;
