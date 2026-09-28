-- Pipeline-diff tables — run ONCE in the Supabase SQL editor.
-- (Repo convention: snapshot tables are created out-of-band; see
-- lib/biopharma/pipelineStore.supabase.ts header.)
--
-- pipeline_program  the raw asset x indication x phase matrix per company per
--                   capture day. Only the ladder is stored; the diff runs at
--                   bank time and again at read time, never pre-baked.
-- pipeline_change   what moved between a company's two most recent captures.
-- pipeline_run      one row per (symbol, capture) — the freshness index and
--                   the honest record of reads that failed or collapsed.

create table if not exists public.pipeline_program (
  symbol       text not null,
  capture_date date not null,
  asset_key    text not null,
  asset        text not null,
  indication   text not null,
  phase        text not null,
  nct_ids      text[] not null default '{}',
  banked_at    timestamptz not null default now(),
  primary key (symbol, capture_date, asset_key, indication)
);

create index if not exists pipeline_program_symbol_date_idx
  on public.pipeline_program (symbol, capture_date desc);

create table if not exists public.pipeline_change (
  id           bigserial primary key,
  symbol       text not null,
  capture_date date not null,
  detected_at  timestamptz not null default now(),
  kind         text not null,
  asset_key    text not null,
  asset        text not null,
  indication   text,
  prev_phase   text,
  next_phase   text,
  severity     text not null,
  nct_ids      text[] not null default '{}'
);

create index if not exists pipeline_change_detected_idx
  on public.pipeline_change (detected_at desc);

create index if not exists pipeline_change_symbol_idx
  on public.pipeline_change (symbol, detected_at desc);

create table if not exists public.pipeline_run (
  id           bigserial primary key,
  symbol       text not null,
  capture_date date not null,
  ran_at       timestamptz not null default now(),
  status       text not null,          -- ok | error | collapsed | empty | baseline | rebaseline | reparse | truncated (free text: no constraint to migrate)
                                       -- | rebaseline | truncated (paged reader;
                                       -- plain text, so no migration needed —
                                       -- see lib/biopharma/pipelineCapture.ts)
  programs     int not null default 0,
  changes      int not null default 0,
  error        text
);

create index if not exists pipeline_run_symbol_date_idx
  on public.pipeline_run (symbol, capture_date desc);

-- Server-only tables: the service_role key never reaches the browser, so RLS
-- stays off and access is granted explicitly. `update` is needed because the
-- program bank is an upsert (a re-run on the same day overwrites, never dupes).
alter table public.pipeline_program disable row level security;
alter table public.pipeline_change  disable row level security;
alter table public.pipeline_run     disable row level security;

grant select, insert, update on public.pipeline_program to service_role;
grant select, insert         on public.pipeline_change  to service_role;
grant select, insert         on public.pipeline_run     to service_role;
grant usage, select on sequence public.pipeline_change_id_seq to service_role;
grant usage, select on sequence public.pipeline_run_id_seq    to service_role;
