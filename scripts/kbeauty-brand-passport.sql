-- K-beauty Reference · "First seen in Amazon's top 100s" (the brand passport) —
-- run ONCE in the Supabase SQL editor as `postgres`, then send the one row it
-- shows. Safe to re-run: every statement is idempotent. (Repo convention:
-- tables and views are created out-of-band; see the header of
-- lib/kbeauty/passportStore.supabase.ts.)
--
-- IF THE EDITOR SHOWS AN ERROR instead of the row, nothing was created: the
-- editor runs the whole file as one transaction, so an error anywhere — the
-- final check included — rolls every statement back. Send the error as it is;
-- do not re-run the file in pieces.
--
-- WHEN. Outside 06:55–07:40 KST (21:55–22:40 UTC), when the two shelf runs
-- write kb_slot: building the index below holds kb_slot inserts for about a
-- second (51,794 rows on 19 Oct 2026). Reads are never blocked.
-- Not CONCURRENTLY: the SQL editor runs a script as one transaction, where
-- CREATE INDEX CONCURRENTLY is refused.
--
-- NOTHING IS STORED but one index. No table is created, so there is nothing to
-- fill, refresh or backfill, and no cron. Two views read kb_slot as it is, on
-- every request, back to its first banked day (26 Jul 2026) — never History's
-- 180-day window. (This replaces the kb_brand_first_seen cache table once
-- foreseen: a stored brand date freezes the matcher, the universe map and the
-- title cache of the day it was written, and a rebuildable copy would need a
-- DELETE grant that no kb_ table has.)
--
-- STORAGE. The index is the only thing that takes space: about 3 MB at
-- 52,000 kb_slot rows (~56 bytes an entry), growing about 26–38 MB a year at
-- 1,300–1,900 kb_slot rows a day.
--
-- kb_listing_span  one row per listing (ASIN) per ladder (node) per market:
--                  the first and the last banked day it held a slot. No title,
--                  no brand, no company. The app names each listing from the
--                  kb_asin title cache under the CURRENT universe map when it
--                  reads, exactly as Shelf · History does — so a brand mapped
--                  later, a name the matcher stops matching, or a listing first
--                  read untitled and titled later moves the dates on the next
--                  read, with no rebuild.
-- kb_lane_day      one row per banked ladder (market × node × Seoul day): its
--                  slots, distinct ranks and distinct listings; the ladder's
--                  previous banked day there and that day's distinct listings;
--                  and how many of those listings are gone from this day's
--                  ladder (shelf.ts churnOf = gone / prev_listings). The app
--                  decides from these counts, with the board's own TypeScript
--                  rules, which days were read (validateCapture), which were
--                  read in full (all 100 slots, as the passport needs for a day
--                  read without the brand), which pairs were a market-wide
--                  turnover (marketWideGroups) and which a reshuffle. No
--                  threshold, quorum or label is written here.
--
-- Until this file is run, /api/kbeauty/passport answers 200
-- {"provisioned": false} and every Reference profile keeps the Amazon line it
-- shows today: the code and this file can land in either order (this file
-- first is preferred). There is no second run: the views' speed is measured by
-- the app's read-only verify script (scripts/verify-kb-passport.mjs).

-- One index serves both views: a listing's days on one ladder in one market
-- (kb_listing_span), and "is this listing on that day's ladder?" (kb_lane_day's
-- count of listings gone). The existing unique key (marketplace, node,
-- capture_date, rank) — the collector's upsert key — serves the per-day reads.
create index if not exists kb_slot_listing_idx
  on public.kb_slot (marketplace, node, asin, capture_date);

create or replace view public.kb_listing_span
  with (security_invoker = true) as
select marketplace, node, asin,
       min(capture_date) as first_date,
       max(capture_date) as last_date
from public.kb_slot
group by marketplace, node, asin;

create or replace view public.kb_lane_day
  with (security_invoker = true) as
select d.marketplace, d.node, d.capture_date,
       d.slots, d.ranks, d.listings,
       d.prev_date, d.prev_listings,
       case when d.prev_date is null then null else (
         select count(distinct y.asin)::int
         from public.kb_slot y
         where y.marketplace = d.marketplace and y.node = d.node
           and y.capture_date = d.prev_date
           and not exists (
             select 1 from public.kb_slot t
             where t.marketplace = d.marketplace and t.node = d.node
               and t.asin = y.asin and t.capture_date = d.capture_date)
       ) end as gone
from (
  select g.marketplace, g.node, g.capture_date, g.slots, g.ranks, g.listings,
         lag(g.capture_date) over w as prev_date,
         lag(g.listings)     over w as prev_listings
  from (
    select marketplace, node, capture_date,
           count(*)::int             as slots,
           count(distinct rank)::int as ranks,
           count(distinct asin)::int as listings
    from public.kb_slot
    group by marketplace, node, capture_date
  ) g
  -- Partitioned by (marketplace, node): a filter on both is pushed below the
  -- window, so the app's per-lane read touches only that lane's rows.
  window w as (partition by g.marketplace, g.node order by g.capture_date)
) d;

-- Server-only, as every kb_ table: the service_role key never reaches the
-- browser and RLS stays off. Everything is revoked first — from PUBLIC, the
-- browser roles AND service_role, because a project whose default privileges
-- auto-grant new objects would otherwise leave service_role holding insert,
-- update, delete and truncate on the views — then SELECT alone is granted to
-- service_role (the grant gotcha: projects whose defaults grant nothing answer
-- "permission denied" without it). No sequence exists, so none is granted.
-- security_invoker: a read runs with the caller's own rights on kb_slot, which
-- service_role already reads (as for kb_trade_packed) — the final check
-- confirms it, since without it every read of the views is refused. anon and
-- authenticated get nothing: the app never uses them.
revoke all on public.kb_listing_span, public.kb_lane_day from public, anon, authenticated, service_role;
grant select on public.kb_listing_span, public.kb_lane_day to service_role;

-- Optional checks (read-only; nothing to send unless asked). Copy one out
-- WITHOUT its leading "-- " to run it.
-- a. The October sale read. Expect, as read live on 19 Oct 2026: beauty US
--    0.47, UK 0.42, DE 0.35, FR 0.28, ES 0.38; beauty/face US 0.35, UK 0.33,
--    DE 0.26, ES 0.29, each from 2026-10-07 (France's Facial skin care was
--    not read on 7 or 8 Oct):
--   select node, marketplace, prev_date, round(gone::numeric / nullif(prev_listings, 0), 2) as churn
--   from public.kb_lane_day
--   where capture_date = '2026-10-08' and node in ('beauty', 'beauty/face')
--   order by node, marketplace;
-- b. The market-wide turnovers on the passport's ladders: pairs of reads on
--    which 3 or more Western markets each turned over by more than 25%. As of
--    19 Oct 2026 expect exactly two rows, both 2026-10-07 → 2026-10-08:
--    beauty (5 markets) and beauty/face (4):
--   select node, prev_date, capture_date, count(*) as markets,
--          string_agg(marketplace || ' ' || round(gone::numeric / prev_listings, 2), ', ' order by marketplace) as churn
--   from public.kb_lane_day
--   where node in ('beauty', 'beauty/face', 'beauty/makeup')
--     and marketplace in ('US', 'UK', 'DE', 'FR', 'ES') and prev_listings > 0
--     and gone::numeric / prev_listings > 0.25
--   group by node, prev_date, capture_date
--   having count(*) >= 3
--   order by capture_date, node;
-- c. One listing's span — COSRX on Amazon US: Beauty 2026-10-08 → 2026-10-12
--    (5 days banked), Facial skin care 2026-09-20 → its newest read:
--   select * from public.kb_listing_span where marketplace = 'US' and asin = 'B00PBX3L7K' order by node;
--
-- Rollback (if ever needed), as postgres — nothing else depends on these, and
-- the app falls back to today's Amazon line on its next read:
--   drop view if exists public.kb_lane_day, public.kb_listing_span;
--   drop index if exists public.kb_slot_listing_idx;

-- The API (PostgREST) learns of the two views when it reloads its schema
-- cache. Ask it to now (delivered when this file commits), so the app's first
-- read after the run finds them instead of "could not find the table".
notify pgrst, 'reload schema';

-- FINAL CHECK — the one row the SQL editor shows. Expect:
--   lane_days               518 or more (518 on 19 Oct 2026; lately 4 to 13
--                              more a day, as the markets read vary): every
--                              banked Beauty, Facial skin care and Makeup
--                              ladder, any market, any day
--   lane_days_to_oct16      504 exactly (the same, to 16 Oct 2026: a fixed
--                              count, whatever day this is run)
--   short_ladders           0  (one of those ladders banked with under 95
--                              slots; the collector validates before it writes)
--   oct8_turnover_pairs     9  (Beauty US, UK, DE, FR, ES and Facial skin care
--                              US, UK, DE, ES: each turned over by more than
--                              25% from its 7 Oct read — exercises prev_date
--                              and gone, which the rest of the row does not)
--   first_banked_day        2026-07-26
--   service_role_reads      true  (both views, and kb_slot under them)
--   service_role_writes_nothing  true
--   browser_roles_denied    true
--   listing_index           true
select
  (select count(*) from public.kb_lane_day
    where node in ('beauty', 'beauty/face', 'beauty/makeup'))                                   as lane_days,
  (select count(*) from public.kb_lane_day
    where node in ('beauty', 'beauty/face', 'beauty/makeup') and capture_date <= '2026-10-16')  as lane_days_to_oct16,
  (select count(*) from public.kb_lane_day
    where node in ('beauty', 'beauty/face', 'beauty/makeup') and slots < 95)                    as short_ladders,
  (select count(*) from public.kb_lane_day
    where capture_date = '2026-10-08' and prev_date = '2026-10-07'
      and node in ('beauty', 'beauty/face')
      and marketplace in ('US', 'UK', 'DE', 'FR', 'ES')
      and prev_listings > 0 and gone::numeric / prev_listings > 0.25)                           as oct8_turnover_pairs,
  (select min(first_date) from public.kb_listing_span
    where node in ('beauty', 'beauty/face', 'beauty/makeup'))                                   as first_banked_day,
  has_table_privilege('service_role', 'public.kb_listing_span', 'select')
    and has_table_privilege('service_role', 'public.kb_lane_day', 'select')
    and has_table_privilege('service_role', 'public.kb_slot', 'select')                        as service_role_reads,
  not has_table_privilege('service_role', 'public.kb_listing_span', 'insert, update, delete, truncate, references, trigger')
    and not has_table_privilege('service_role', 'public.kb_lane_day', 'insert, update, delete, truncate, references, trigger') as service_role_writes_nothing,
  not has_table_privilege('anon', 'public.kb_listing_span', 'select')
    and not has_table_privilege('anon', 'public.kb_lane_day', 'select')
    and not has_table_privilege('authenticated', 'public.kb_listing_span', 'select')
    and not has_table_privilege('authenticated', 'public.kb_lane_day', 'select')               as browser_roles_denied,
  exists (select 1 from pg_indexes
          where schemaname = 'public' and tablename = 'kb_slot' and indexname = 'kb_slot_listing_idx') as listing_index;
