-- K-beauty Exports — serving speed: a stored copy behind kb_trade_packed.
-- Run ONCE in the Supabase SQL editor as `postgres`, while no trade cron or
-- backfill is running (the cron runs 01:10 UTC on the 15th-28th), at a quiet
-- hour. Safe to re-run. Repo convention: tables are created out-of-band (see
-- the header of lib/kbeauty/tradeStore.supabase.ts); no app deploy is needed
-- before or after.
--
-- LOCKS. The transaction holds SHARE on kb_trade_obs throughout (inserts wait;
-- reads do not). Its two exclusive steps — replacing the trigger, which takes
-- ACCESS EXCLUSIVE on kb_trade_obs, and re-pointing kb_trade_packed — come
-- after the initial fill, so the 2-3 s aggregate runs with app reads flowing
-- and those reads wait only for the short tail to COMMIT. A read that does
-- wait stalls (well inside the 15 s Supabase fetch timeout); it does not fail.
--
-- WHY. kb_trade_packed is a view that aggregates ALL of kb_trade_obs on every
-- page request, and offset paging makes it do so once per page: measured
-- 2026-10-05, 2.3-2.9 s a page for ten years, 33 s for the Exports tab cold.
-- The long run (2002 on, /api/kbeauty/trade-history) reads ~18,000 packed rows.
-- Here a trigger keeps a stored copy current in the same transaction as each
-- insert, and the view is re-pointed at the copy: same columns, same rows, the
-- same cell shape [latest value, latest kg, first value, vintages]. No bucket,
-- region or sum is added — every definition stays in TypeScript.
-- kb_trade_obs keeps its append-only grants; the trigger (security definer,
-- owned by postgres) is the copy's only writer.
--
-- THE APP DOES NOT DEPEND ON IT. Every reader goes through kb_trade_packed
-- either way: before this runs, reads are correct and slower (the read routes
-- read partner groups side by side, readTradeCellsPooled); after, the same
-- reads are fast. Re-running scripts/kbeauty-trade.sql re-points
-- kb_trade_packed at the live aggregate again (correct, slow) — run this file
-- again after it.
--
-- AFTER RUNNING: the checks in section 2 (2a expects 0; 2b expects obs =
-- folded). Re-run them after any backfill. Section 3 is the rollback.
--
-- Drafted from the serving research of 2026-10-05 (estimates there: ~50-150 ms
-- a page instead of 2.3-2.9 s; ~0.1 s more per 500-row insert chunk). Not run
-- by any agent. A one-statement RPC over the copy (one round trip, no
-- 1,000-row page cap) is a later step, not part of this file.

begin;

-- 0. Block inserts into kb_trade_obs until COMMIT, so no row can land between
--    the initial fill and the trigger.
lock table public.kb_trade_obs in share mode;

-- 1a. Keep the original aggregate under a new name. It is the reference
--     definition for the parity check and the rollback.
create or replace view public.kb_trade_packed_live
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

-- 1b. The stored copy: one row per (source, flow, partner, month).
create table if not exists public.kb_trade_packed_mat (
  source   text  not null,
  flow     text  not null,
  partner  text  not null,
  period   text  not null,
  cells    jsonb not null,  -- exactly kb_trade_packed_live.cells
  obs_rows int   not null,  -- kb_trade_obs rows folded in (= sum of vintages), for the parity check
  primary key (source, flow, partner, period)
);

-- 1c. Recompute only the (partner, month) rows that an INSERT statement touched,
--     inside that statement's transaction. The aggregate must stay identical to
--     kb_trade_packed_live; check 2a proves it.
create or replace function public.kb_trade_packed_mat_sync()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Writers take turns, so two concurrent inserts into the same month cannot
  -- each write a recompute that misses the other's rows. In READ COMMITTED the
  -- next statement takes a fresh snapshot after the wait. Readers are not blocked.
  lock table public.kb_trade_packed_mat in share row exclusive mode;

  insert into public.kb_trade_packed_mat as m (source, flow, partner, period, cells, obs_rows)
  select c.source, c.flow, c.partner, c.period,
         jsonb_object_agg(c.hs10, jsonb_build_array(c.value_usd, c.qty_kg, c.first_value_usd, c.vintages)),
         sum(c.vintages)::int
  from (
    select o.source, o.flow, o.hs10, o.partner, o.period,
           (array_agg(o.value_usd order by o.first_seen desc))[1] as value_usd,
           (array_agg(o.qty_kg    order by o.first_seen desc))[1] as qty_kg,
           (array_agg(o.value_usd order by o.first_seen asc))[1]  as first_value_usd,
           count(*)::int                                          as vintages
    from public.kb_trade_obs o
    join (select distinct source, flow, partner, period from new_rows) k
      on k.source = o.source and k.flow = o.flow and k.partner = o.partner and k.period = o.period
    group by o.source, o.flow, o.hs10, o.partner, o.period
  ) c
  group by c.source, c.flow, c.partner, c.period
  on conflict (source, flow, partner, period)
  do update set cells = excluded.cells, obs_rows = excluded.obs_rows;

  return null;
end
$$;

-- 1d. Initial fill from the reference definition. About 7,200 rows today; one
--     whole-table aggregate, measured at about 2-3 s per pass. App reads keep
--     flowing meanwhile: nothing so far conflicts with them.
insert into public.kb_trade_packed_mat (source, flow, partner, period, cells, obs_rows)
select l.source, l.flow, l.partner, l.period, l.cells,
       (select sum((e.value ->> 3)::int)::int from jsonb_each(l.cells) e)
from public.kb_trade_packed_live l
on conflict (source, flow, partner, period)
do update set cells = excluded.cells, obs_rows = excluded.obs_rows;

-- 1d'. The trigger, after the fill: the SHARE lock of step 0 keeps every insert
--      out until COMMIT, so no row can land between the fill and the trigger.
--      DROP TRIGGER takes ACCESS EXCLUSIVE on kb_trade_obs (even when there is
--      no trigger to drop), which blocks reads until COMMIT — hence here, in
--      the short tail, and not before the fill.
drop trigger if exists kb_trade_obs_sync_packed on public.kb_trade_obs;
create trigger kb_trade_obs_sync_packed
  after insert on public.kb_trade_obs
  referencing new table as new_rows
  for each statement
  execute function public.kb_trade_packed_mat_sync();

-- 1e. Re-point the read view at the stored copy. The columns and types are the
--     same, so every reader (trade, companies, company-history, cron, backfill)
--     gets the fast path with no deploy.
create or replace view public.kb_trade_packed
  with (security_invoker = true) as
select source, flow, partner, period, cells
from public.kb_trade_packed_mat;

-- 1f. Grants, matching scripts/kbeauty-trade.sql: server-only, RLS off,
--     anon/authenticated get nothing. service_role can only READ the copy.
--     The trigger (security definer, owned by postgres) is its only writer.
alter table public.kb_trade_packed_mat disable row level security;
revoke all on public.kb_trade_packed_mat, public.kb_trade_packed_live from anon, authenticated;
grant select on public.kb_trade_packed_mat, public.kb_trade_packed_live, public.kb_trade_packed to service_role;
revoke all on function public.kb_trade_packed_mat_sync() from public, anon, authenticated;

commit;

-- 2. Checks (read-only; run after the commit).
-- 2a. Parity: expect 0.
select count(*) as differing_rows from (
  (select source, flow, partner, period, cells from public.kb_trade_packed_live
   except
   select source, flow, partner, period, cells from public.kb_trade_packed_mat)
  union all
  (select source, flow, partner, period, cells from public.kb_trade_packed_mat
   except
   select source, flow, partner, period, cells from public.kb_trade_packed_live)
) d;
-- 2b. Every obs row is accounted for: expect obs = folded.
select (select count(*) from public.kb_trade_obs)                  as obs,
       (select coalesce(sum(obs_rows), 0) from public.kb_trade_packed_mat) as folded;
-- 2c. Timing: compare a full 10-year window both ways.
-- explain (analyze, buffers) select * from public.kb_trade_packed_live where source='kcs' and flow='export' and period >= '2015-09' order by partner, period;
-- explain (analyze, buffers) select * from public.kb_trade_packed      where source='kcs' and flow='export' and period >= '2015-09' order by partner, period;

-- 3. Rollback (if ever needed), as postgres:
-- begin;
-- drop trigger if exists kb_trade_obs_sync_packed on public.kb_trade_obs;
-- create or replace view public.kb_trade_packed with (security_invoker = true) as
--   select * from public.kb_trade_packed_live;  -- or paste the original definition from scripts/kbeauty-trade.sql
-- drop table if exists public.kb_trade_packed_mat;  -- the view no longer depends on it
-- drop function if exists public.kb_trade_packed_mat_sync();
-- commit;
