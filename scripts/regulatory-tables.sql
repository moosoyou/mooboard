-- Regulatory tracker tables — run ONCE in the Supabase SQL editor.
-- (Repo convention: snapshot tables are created out-of-band; see
-- lib/biopharma/snapshotStore.supabase.ts header.)
--
-- Verified ingestion working pre-migration on 2026-07-18: cron fetched
-- 32 openFDA + 6 FDA-press + 3 EMA events; only the writes failed.

create table if not exists public.regulatory_events (
  id uuid primary key default gen_random_uuid(),
  natural_key text not null unique,
  agency text not null,
  action_type text not null,
  severity text not null,
  drug_name text,
  generic_name text,
  sponsor text,
  ticker text,
  label text not null,
  indication_text text,
  decision_date date not null,
  source_name text not null,
  source_url text,
  raw jsonb,
  banked_at timestamptz not null default now()
);

create index if not exists regulatory_events_decision_date_idx
  on public.regulatory_events (decision_date desc);

create index if not exists regulatory_events_severity_idx
  on public.regulatory_events (severity);

create table if not exists public.regulatory_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  ran_at timestamptz not null default now(),
  status text not null,
  fetched int not null default 0,
  new int not null default 0,
  error text
);

create index if not exists regulatory_runs_source_ran_at_idx
  on public.regulatory_runs (source, ran_at desc);
