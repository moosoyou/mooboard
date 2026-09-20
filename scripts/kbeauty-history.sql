-- K-beauty shelf history — run ONCE in the Supabase SQL editor.
-- (Repo convention: snapshot tables are created out-of-band; see
-- lib/kbeauty/shelfStore.supabase.ts header.)
--
-- kb_asin_obs        append-only, one row per SIGHTING of a ranked listing: the
--                    rating, ratings count and title as server-rendered that
--                    day. kb_asin is overwritten on every sighting and so holds
--                    no series; this table is the ratings-velocity clock and
--                    the title log. Every day it is not written is lost — it
--                    cannot be reconstructed from kb_slot.
-- kb_run.node        the collector now reads more than one browse node per
--                    marketplace. Every existing row was the root 'beauty' node.
-- kb_run.captured_at when the row was written; capture_date is the Seoul
--                    calendar day, so a same-day re-run was indistinguishable.

create table if not exists public.kb_asin_obs (
  asin         text not null,
  marketplace  text not null,
  node         text not null,
  capture_date date not null,
  rank         int  not null,
  title        text,
  rating       numeric(3,1),
  reviews      int,
  observed_at  timestamptz not null default now(),
  primary key (asin, marketplace, node, capture_date)
);

create index if not exists kb_asin_obs_asin_date_idx
  on public.kb_asin_obs (asin, capture_date);

alter table public.kb_run add column if not exists node text not null default 'beauty';
alter table public.kb_run add column if not exists captured_at timestamptz not null default now();

-- Server-only: the service_role key never reaches the browser, so RLS stays off
-- and access is granted explicitly. NO update grant on kb_asin_obs — the table
-- is append-only by grant; a same-day re-run inserts with ON CONFLICT DO NOTHING.
alter table public.kb_asin_obs disable row level security;
grant select, insert on public.kb_asin_obs to service_role;
