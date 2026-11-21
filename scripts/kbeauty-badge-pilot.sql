-- K-beauty · "bought in past month" badge pilot (PRIVATE), v3.8 — run ONCE in
-- the Supabase SQL editor as `postgres`, then send the one row it shows. Safe
-- to re-run: every statement is idempotent, and if any earlier version
-- (v1–v3.7) of this file was run, this one upgrades it in place (the pilot has
-- never run, so there are no rows for the new rules to reject). (Repo
-- convention: tables are created out-of-band; the repo copy is
-- scripts/kbeauty-badge-pilot.sql. The pilot's build spec, v3, is kept with
-- the owner, not in the repo.)
--
-- v3.1 (23 Oct, the build): two rules let a NULL through and now say `is
-- true` — kb_badge_run_ramp (an end row with requests but no pilot week) and
-- kb_badge_obs_floor (a minimum on a page with no verdict). The build's
-- in-process Postgres test found both.
-- v3.2 (23 Oct, the build's review): the attempt gate also refuses while a
-- stop — a run that ended 'stopped', or an answer that was not a product
-- page — or a run that lost an evidence page is newer than the switch's last
-- change. So a stop in one market stops the other market's run too, even one
-- already in progress, before its next request.
-- v3.3 (23 Oct, the build's second review): (1) a week with a stop asks
-- nothing more, in either market, whatever the switch says — the attempt
-- gate also refuses any attempt in an ISO week that holds a stop of any kind,
-- however it was recorded (a stopped run, a lost evidence page, an answer
-- that was not a product page, or — older than 6 minutes — a request with no
-- recorded answer or a slot that never finished); (2) the times the halt is
-- measured by are the database's own: two new triggers stamp `written_at` on
-- every run and observation row, and the switch's `updated_at`, from the
-- clock the attempt gate reads, so no inserted row can carry a time of its
-- choosing. No table, column or named rule changed (still 41).
-- v3.4 (23 Oct, the build's third review): (1) a request with no recorded
-- answer, or a slot that started and never finished — each older than 6
-- minutes — now halts the pilot as a stop does, in both markets and across
-- ISO weeks, until the switch's row changes (v3.3 held these for their own
-- ISO week only): a function killed mid-request stops every later slot until
-- you have reviewed it; (2) the switch's note is read-only — an update that
-- changes it is refused — so every update of the row is one of the two
-- statements below, and only they move the time a halt is measured by. No
-- table, column or named rule changed (still 41).
-- v3.5 (23 Oct, the build's fourth review): a request with no recorded
-- answer, or a slot that never finished, is set against the switch's last
-- change from the moment it BECAME unfinished — 6 minutes after it began —
-- not from when it began. Under v3.4, a switch statement run while a slot was
-- still going forgave that slot if its function was then killed; now it does
-- not. The header now says what Amazon's own terms say, that a Wednesday
-- stood down while switched off opens that week's Saturday, to pause outside
-- the slot window, and splits query (c) in two (c: today's, c2: a slot that
-- never finished). No table, column or named rule changed (still 41).
-- v3.6 (23 Oct, the build's fifth review): wording only — no table, column,
-- rule, trigger or function changed (still 41), and the final-check row is
-- unchanged. The header now says that a missing US morning is fixed at 09:00
-- KST (a later rerun of the collector does not lift that halt), what the
-- daily collector does with prices (it keeps pages that show them; it parses
-- none), that an emergency stop freezes the cap only from the pilot's first
-- request on, and that an attempt row written without a request still counts
-- toward the pilot's weeks; the optional queries list past halts in the past
-- tense, and query (e) is named for what it counts: attempt rows.
-- v3.7 (23 Oct, the build's final review): wording only — no table, column,
-- rule, trigger or function changed (still 41), and the final-check row is
-- unchanged. The header no longer lists "no request without an accepted
-- attempt row" as the database's own guarantee: it is the app's rule (it now
-- asks for a page only after the API's own answer to the insert, HTTP 201;
-- any other answer is a stop). It also lists the cap's freeze after a halt
-- and the Saturday rule among the app's own gates, calls the badge's minimum
-- Amazon's rounded figure (an estimate in Amazon's word for the US only), and
-- says that a switch-off in the slot window while no slot is running stops
-- nothing: the next slot stands down, and that market's Saturday can still
-- run.
-- v3.8 (27 Oct, no page text is kept): the pilot no longer keeps any copy of
-- a page — no HTML, no part of one — and uploads nothing to Storage. Four
-- reviews in a row found a page shape in which a trimmed copy could still
-- hold a person's words or name (a review, a Q&A answer and its answerer, a
-- video's creator); so the copy is gone. Each answer is its observation row
-- alone, and kb_badge_obs gains the columns that hold it: the final host and
-- path, the body's length and sha256, the reason code, the product title, and
-- the parse's counts. Its rules now hold that row to it: no evidence path
-- (kb_badge_obs_evidence: always null), a badge text only on a shown badge
-- and only in the badge's own words (kb_badge_obs_floor, kb_badge_obs_text),
-- and four new rules (kb_badge_obs_answer, _title, _reason, _parse): 45 named
-- rules, was 41. The final check's last column is now no_page_kept (was
-- evidence_bucket_private: the pilot no longer uses the kb-raw bucket). No
-- gate, halt or limit changed.
--
-- IF THE EDITOR SHOWS AN ERROR instead of the row, nothing was created: the
-- editor runs the whole file as one transaction, so an error anywhere — the
-- final check included — rolls every statement back. Send the error as it is;
-- do not re-run the file in pieces.
-- IF THE EDITOR ASKS YOU TO CONFIRM A DESTRUCTIVE OPERATION: the only drops in
-- this file are its own rules and triggers on the four kb_badge tables
-- (`drop constraint if exists`, `drop trigger if exists`), each added back in
-- the same run. Confirm. (The rollback at the foot is commented out.)
-- AFTERWARDS the Security Advisor will list the four kb_badge tables as "RLS
-- enabled, no policy". That is intended: they are server-only (see below).
--
-- WHEN. Any time. Nothing here touches kb_slot, kb_asin, kb_asin_obs or
-- kb_run, and nothing locks a table the 07:00 / 07:20 KST shelf runs write.
--
-- WHAT IT CREATES — four small tables, four triggers and four functions, all
-- server-only:
--
--   kb_badge_control  ONE row (id = 1). `enabled` starts FALSE: the pilot
--                     makes no Amazon request until you switch it on (below).
--                     The app can only READ it — it is your switch, flipped
--                     here in the SQL editor, with no deploy. A trigger stamps
--                     `updated_at` on EVERY update of the row, and refuses an
--                     update that changes its note (v3.4): a halt holds only
--                     while its event is newer than that stamp (see RESUME
--                     below).
--   kb_badge_run      two rows per pilot slot that gets past the app's clock
--                     checks: `start` (written first: a second invocation the
--                     same day finds it and asks Amazon nothing) and `end`
--                     (completed / partial / stopped / stood_down, what stopped
--                     it, the reason, the counts, the week's cap, what the
--                     gates read). Append-only; its time stamped by a trigger.
--   kb_badge_attempt  one row per product page, written BEFORE the page is
--                     requested. The app requests a page only if this row is
--                     accepted (the API's own answer to the insert, HTTP 201;
--                     any other answer stops the run), and a trigger refuses
--                     it unless every limit below holds AT THAT MOMENT — so
--                     switching the pilot off also stops a run that is
--                     already going, before its next request. Append-only.
--   kb_badge_obs      one row per page requested, and the ONLY record of it
--                     (v3.8: no page is kept anywhere): what came back (a
--                     product page, a bot check, a redirect, …) and why (a
--                     reason code), the status, the final host and path, the
--                     body's length and sha256, the parse's counts, the
--                     product title on a product page, the badge text and its
--                     minimum when shown ("1K+ bought in past month" → 1000,
--                     Amazon's own rounded figure — in the US, one Amazon
--                     calls a broad estimate — never a count of units), and
--                     the board's own track-record figures the ASIN was
--                     selected on. No other text of the page: the rules below
--                     hold the badge text to the badge's own words. It must
--                     point at its attempt. Append-only; its time stamped by
--                     a trigger.
--
-- WHAT THE DATABASE ITSELF GUARANTEES (a bug in the app cannot pass these):
--   * no attempt row outside the limits below, and every observation points
--     at an accepted attempt row (the app requests a page only after its
--     attempt row is accepted, so these limits bound its requests — that
--     part is the app's, see "What it cannot guarantee");
--   * an attempt only while the switch is ON, only on today's Seoul date, only
--     between 10:00 and 11:29 UTC (19:00–20:29 KST), only on a Wednesday or
--     Saturday, never 23 Nov–1 Dec 2026 (the Black Friday blackout) or after
--     31 Dec 2026, only one run day per market per ISO week, never in a fifth
--     pilot week, and only within that pilot week's cap: 5 requests per market
--     in the first pilot week, 10 in the second, 20 in the third and fourth;
--   * no attempt, in either market, while a stop (a run that ended
--     'stopped', or an answer that was not a product page), a run that lost
--     an evidence page (none can since v3.8: no page is kept; the rule
--     stays), or — older than 6 minutes — a request with no recorded answer
--     or a slot that never finished, is newer than the switch's last change
--     (in any ISO week);
--   * no attempt, in either market, in an ISO week that holds a stop of any
--     kind, however it was recorded, even once you have switched on again;
--   * every time those rules compare is the database's own (written_at,
--     attempted_at, updated_at are stamped by triggers, never sent by the app);
--   * at most 20 attempts per market per ISO week, whatever the day;
--   * observations only for stayers on that day's read, a "shown" badge only
--     from a page whose displayed variation is confirmed, a status and a
--     reason code that fit what came back (each checked against the values
--     the app sends), and a stopped run always says what stopped it (its
--     stop_state; the app writes a reason with it, which the database does
--     not require);
--   * no page kept (v3.8): no observation names an evidence path; of a
--     page's text, an observation holds only the product title (on a product
--     page or another variation's, at most 400 characters) and, on a shown
--     badge only, the badge text in the badge's own words (the US's "1K+
--     bought in past month", Japan's 過去1か月で…点以上 up to its verb) —
--     every other column is a status, a code, a count, a flag, an ASIN, a
--     host and path, or a hash.
-- What it cannot guarantee: that the app makes no request without an
-- accepted attempt row (the app's own rule: it asks for a page only after
-- the API answers its insert with HTTP 201), that an accepted attempt's page
-- was answered as recorded (the app writes the observation after the
-- answer), or the app's own gates (health, today's refusals, the halt's
-- next-morning checks, the cap's freeze after a halt, the Saturday rule's
-- stood-down Wednesday, the selection).
--
-- The app may INSERT and SELECT on the last three and only SELECT the switch:
-- no UPDATE, DELETE or TRUNCATE anywhere, so nothing it wrote can be changed
-- or removed by it, and it cannot run or replace the functions. The browser
-- roles (anon, authenticated) get nothing, and row-level security is ON with
-- no policies as a second lock (service_role bypasses RLS by design; the
-- final check confirms it). No sequence exists, so none is granted. Nothing
-- goes to Storage (v3.8): the pilot keeps no page, and the final check
-- confirms the observation table cannot name one.
--
-- STORAGE. At most 110 requests over the 4 pilot weeks (5 + 10 + 20 + 20 per
-- market, two markets): at most 110 attempt and observation rows and a few
-- dozen run rows — a few hundred KB at most.
--
-- AFTER RUNNING IT, the pilot is still OFF. Before you start it, the app must
-- be deployed with KB_BADGE_PILOT=on, and Amazon's terms are your decision:
--   * amazon.com's own Conditions of Use — the copy the US Supreme Court
--     archived, "Last updated: May 30, 2017" — exclude from the licence BOTH
--     "any collection and use of any product listings, descriptions, or
--     prices" AND "any use of data mining, robots, or similar data gathering
--     and extraction tools". The live text very likely still says so. The
--     daily collector already runs under both clauses, as your accepted risk:
--     it requests best-seller pages, which show prices, and keeps them raw in
--     kb-raw; it parses ranks, titles and ratings, never prices.
--   * Switching the pilot on extends that same accepted risk to product
--     pages (at most 110 over 4 weeks). It is your explicit decision,
--     recorded with its date where you keep the collector's; no reading of
--     the terms can clear it. (amazon.co.jp's terms were not read for this
--     build; reading them is part of the same decision.)
--   * Read https://www.amazon.com/robots.txt and
--     https://www.amazon.co.jp/robots.txt, the two hosts the pilot asks. If
--     the group for `User-agent: *` has any Disallow rule that matches the
--     pilot's path, /dp/ followed by the ASIN (rules match by prefix, `*`
--     standing for any characters: `Disallow: /dp/`, `/dp` or `/` match it;
--     `/dp/shipping/` does not), leave the switch off.
-- Nothing runs while the switch is off. To start it:
--   update public.kb_badge_control set enabled = true  where id = 1;
-- To stop it at once, any day, no deploy needed:
--   update public.kb_badge_control set enabled = false where id = 1;
-- A slot may be running from 19:00 to 20:25 KST on a Wednesday or Saturday
-- (the US cron at 19:00, Japan's at 19:30; a late cron may start until 20:19
-- and runs up to 5 minutes).
--   * To PAUSE, switch off OUTSIDE that window: between slots it only pauses.
--   * Switched off INSIDE that window, it is an emergency stop: a running
--     slot stops before its next request, and that is a stop like any other —
--     a halt, no more slots that ISO week, and, from the pilot's first
--     request on, the cap never rises again.
--     If no slot is running at that moment (or the running one has made its
--     last request), nothing is stopped: the next slot only stands down
--     "switched off" — no halt, no week stop, no freeze — and, as with any
--     switched-off Wednesday, that market's Saturday can still run if you
--     switch on before it.
--     Query (c) below cannot make a switch-off in the window safe: a slot can
--     start the second after it shows none.
--   * A Wednesday that stood down because the switch was off lets that week's
--     Saturday run if you switch on before it (a Saturday runs only after its
--     market's Wednesday stood down) — so the first requests can come on a
--     Saturday.
-- RESUME AFTER A HALT. The app halts the pilot (both markets) after ANY stop
-- (a redirect, a bot check, a refusal, a 404, a short page, a timeout, an
-- error, an answer from another host (off_site), a failed write — an
-- observation that could not be written, which is the whole record of its
-- answer (v3.8) — or a refused attempt, your own switch-off during a run
-- included), a slot that started and never finished, a request with no
-- recorded answer, a US refusal the morning after a pilot day, or missing US
-- rows that morning; the private report says which (from the rows alone: no
-- page is kept to look at). The database refuses every attempt after a stop,
-- a request with no recorded answer or a slot that never finished (v3.4;
-- v3.5 dates these two from when they became unfinished) too. After you have
-- reviewed it, run the start statement above again. Know these first:
--   * ANY update of kb_badge_control lifts a halt — switching off included:
--     the trigger moves updated_at past the event on every update (and
--     refuses one that changes the note, v3.4). So switch it on only after
--     you have reviewed the halt. (Switched off, the pilot still asks
--     nothing.)
--   * after a stop, nothing runs again until the NEXT ISO week's Wednesday,
--     in either market: the rest of that week stands down, its Saturday
--     included, even once you have switched on again (the database holds this
--     too, v3.3);
--   * after any halt from the pilot's first request day on, resumed or not,
--     the weekly cap never rises above the cap of the pilot week the first
--     such halt fell in (5, 10 or 20), for the rest of the pilot — whatever
--     caused it: a collector outage, or a slot (even one stood down while
--     switched off) that could not write its end row. A halt before the
--     first request day still halts, but does not hold the ramp;
--   * a slot that never finished, and a request with no recorded answer, are
--     dated 6 minutes after they began (v3.5): a switch statement run while
--     the slot was still going does not lift a crash that comes after it;
--   * missing US rows the morning after a pilot day are fixed at 09:00 KST
--     that morning: a later rerun of the collector writes rows for that date
--     but does not lift the halt — only the switch statement does — and the
--     cap stays frozen as after any halt;
--   * an attempt row written whose confirmation was lost (query f) made no
--     request, but it still counts toward the pilot's 4 weeks and the ramp,
--     here and in the app: an ISO week holding any attempt row is a pilot
--     week.

-- ─── Tables (columns and keys; every rule is added below, by name) ──────────

create table if not exists public.kb_badge_control (
  id          smallint    primary key,
  enabled     boolean     not null default false,
  note        text,
  updated_at  timestamptz not null default now()
);

-- The one row, OFF. Re-running never switches a pilot you turned on back off.
insert into public.kb_badge_control (id, enabled, note)
values (1, false, 'Badge pilot switch. Off until the owner turns it on in the SQL editor.')
on conflict (id) do nothing;

create table if not exists public.kb_badge_run (
  marketplace   text        not null,
  run_date      date        not null,                 -- Seoul calendar day of the slot
  phase         text        not null,                 -- 'start' (the claim) | 'end'
  iso_week      text        not null,                 -- ISO week of run_date, e.g. 2026-W45
  slot          text        not null,                 -- 'wed' | 'sat', matching run_date
  status        text,                                 -- end rows only
  reason        text,
  node          text        not null default 'beauty',
  selected      int         not null default 0,
  requested     int         not null default 0,       -- attempts accepted (= pages requested)
  pages_ok      int         not null default 0,       -- product or other_asin pages
  badges_shown  int         not null default 0,
  gate          jsonb,                                -- what the gates read, incl. the health mode (no keys, nothing personal)
  selection     jsonb,                                -- window from/to, reads, minimum reads, stayers available before the cap
  region        text,                                 -- the function's VERCEL_REGION
  written_at    timestamptz not null default now(),   -- stamped by the database on insert (v3.3), never the app's
  primary key (marketplace, run_date, phase)
);
-- v2 and v3 columns (no-ops on a fresh run).
alter table public.kb_badge_run
  add column if not exists evidence_missing int not null default 0,
  add column if not exists stop_state       text,      -- what stopped a 'stopped' run (a page state, 'store_write' or 'attempt_refused')
  add column if not exists pilot_week       smallint,  -- 1–4, on end rows of runs that passed the ramp gate (null otherwise)
  add column if not exists week_cap         smallint;  -- that week's cap for this market: 5, 10 or 20

create table if not exists public.kb_badge_attempt (
  marketplace   text        not null,
  run_date      date        not null,                 -- Seoul calendar day
  iso_week      text        not null,
  seq           int         not null,                 -- request order in the run, 1-based
  asin          text        not null,
  attempted_at  timestamptz not null default now(),   -- set by the trigger from the database clock
  primary key (marketplace, run_date, seq)
);

create table if not exists public.kb_badge_obs (
  marketplace   text         not null,
  asin          text         not null,
  run_date      date         not null,                -- Seoul calendar day
  seq           int          not null,                -- request order in the run, 1-based
  requested_at  timestamptz  not null,
  http_status   int,                                  -- null when no response, or its body could not be read
  page_state    text         not null,
  served_asin   text,                                 -- the displayed variation's ASIN
  badge_state   text,                                 -- product / other_asin pages only
  badge_text    text,                                 -- the matched text, normalised (NFKC): the whole US badge; Japan's up to its verb (購入, お買い上げ or 売れ)
  badge_floor   int,                                  -- '1K+' → 1000, '2万点以上' → 20000: the minimum Amazon's text gives, never a count
  region_hits   int,                                  -- matches inside the product block
  page_hits     int,                                  -- matches anywhere on the page (diagnostic only)
  record_rank   int          not null,                -- track record #n at selection
  latest_rank   int,                                  -- rank on that day's read (required, below)
  presence      numeric(4,3) not null,                -- presence over the 30 days of reads at selection (3 decimals: the stayer rule below holds to them)
  reads         int          not null,                -- reads in the 30 days
  top10_days    int          not null,
  window_to     date         not null,                -- the window's last read
  evidence_path text,                                 -- v3.8: always null (no page is kept; kb_badge_obs_evidence)
  written_at    timestamptz  not null default now(),  -- stamped by the database on insert (v3.3), never the app's
  primary key (marketplace, asin, run_date)
);
-- v2 columns (no-ops on a fresh run).
alter table public.kb_badge_obs
  add column if not exists served_from    text,      -- 'buy_box' (the add-to-cart input) | 'canonical' (fallback)
  add column if not exists canonical_asin text,      -- the canonical link's ASIN, whenever present
  add column if not exists redirect_to    text,      -- a 3xx's Location, resolved: host and path only
  add column if not exists bot_marker     text;      -- which bot-check marker matched, if any ('waf' for an AWS WAF answer)
-- v3.8 columns: the whole record of an answer, no page text (no-ops on a re-run).
alter table public.kb_badge_obs
  add column if not exists reason_code    text,      -- why it is what it is: the classifier's row, or the verdict's branch (kb_badge_obs_reason)
  add column if not exists final_host     text,      -- the answer's address, host only (redirects are never followed: the request's)
  add column if not exists final_path     text,      -- and its path, no query or fragment
  add column if not exists body_length    int,       -- the body's length in bytes, as received; null when no body was read
  add column if not exists body_sha256    text,      -- its sha256 (hex): the body itself is never kept
  add column if not exists page_title     text,      -- the product title (the seller's), product / other_asin pages only
  add column if not exists unread_hits    int,       -- badge-like texts in the block the strict pattern did not read
  add column if not exists other_locale   boolean,   -- another locale's badge text in the block
  add column if not exists ratings_anchor boolean,   -- the ratings anchor in the block
  add column if not exists region_end     text;      -- how the block ended: 'price' | 'cap' | 'reviews'

-- ─── Rules (dropped and re-added by name, so a re-run or an upgrade ends with
--     exactly these). A CHECK passes when it evaluates to NULL, so every rule
--     that needs a value says `is not null` or `is true` explicitly. ─────────

-- The observation → attempt link depends on the attempt key below, so it is
-- dropped first and re-added with the observation rules.
alter table public.kb_badge_obs drop constraint if exists kb_badge_obs_attempt;

alter table public.kb_badge_control
  drop constraint if exists kb_badge_control_one_row,
  add  constraint kb_badge_control_one_row check (id = 1);

alter table public.kb_badge_run
  drop constraint if exists kb_badge_run_market,
  drop constraint if exists kb_badge_run_phase,
  drop constraint if exists kb_badge_run_slot,
  drop constraint if exists kb_badge_run_week,
  drop constraint if exists kb_badge_run_calendar,
  drop constraint if exists kb_badge_run_node,
  drop constraint if exists kb_badge_run_status,
  drop constraint if exists kb_badge_run_counts,
  drop constraint if exists kb_badge_run_stood_down,
  drop constraint if exists kb_badge_run_stop,
  drop constraint if exists kb_badge_run_ramp,
  add constraint kb_badge_run_market check (marketplace in ('US', 'JP')),
  add constraint kb_badge_run_phase  check (phase in ('start', 'end')),
  -- Wednesdays and Saturdays only, and the slot names its own weekday.
  add constraint kb_badge_run_slot   check (
    extract(isodow from run_date) in (3, 6)
    and slot = case extract(isodow from run_date) when 3 then 'wed' when 6 then 'sat' end),
  -- The ISO week is the run date's own (e.g. 2026-W45; 30 Dec 2026 is 2026-W53).
  add constraint kb_badge_run_week   check (
    iso_week = (extract(isoyear from run_date)::int)::text || '-W' || lpad((extract(week from run_date)::int)::text, 2, '0')),
  -- No slot in the Black Friday blackout, none after the pilot's last day.
  add constraint kb_badge_run_calendar check (
    run_date not between date '2026-11-23' and date '2026-12-01'
    and run_date <= date '2026-12-31'),
  add constraint kb_badge_run_node   check (node = 'beauty'),
  add constraint kb_badge_run_status check (
    (phase = 'start' and status is null)
    or (phase = 'end' and status is not null and status in ('completed', 'partial', 'stopped', 'stood_down'))),
  -- At most 20 product pages per market per run.
  add constraint kb_badge_run_counts check (
    selected between 0 and 20
    and requested between 0 and selected
    and pages_ok between 0 and requested
    and badges_shown between 0 and pages_ok
    and evidence_missing between 0 and requested),
  -- A slot that stood down asked Amazon nothing.
  add constraint kb_badge_run_stood_down check (status is distinct from 'stood_down' or requested = 0),
  -- A stopped run always names what stopped it; no other row names anything.
  add constraint kb_badge_run_stop check (
    ((status is not distinct from 'stopped') = (stop_state is not null))
    and (stop_state is null or stop_state in (
      'redirect', 'bot_check', 'http_refusal', 'not_found', 'short_page', 'timeout', 'error', 'off_site',
      'store_write', 'attempt_refused'))),
  -- A run that requested anything records its pilot week and cap, and stayed within it.
  -- (v3.1: `is true`, so a row with requests and no pilot week is refused, not let through as NULL.)
  add constraint kb_badge_run_ramp check ((
    (pilot_week is null and week_cap is null and requested = 0)
    or (phase = 'end' and pilot_week between 1 and 4 and week_cap in (5, 10, 20)
        and week_cap <= (array[5, 10, 20, 20])[pilot_week]
        and selected <= week_cap and requested <= week_cap)) is true);

alter table public.kb_badge_attempt
  drop constraint if exists kb_badge_attempt_market,
  drop constraint if exists kb_badge_attempt_asin,
  drop constraint if exists kb_badge_attempt_seq,
  drop constraint if exists kb_badge_attempt_week_seq,
  drop constraint if exists kb_badge_attempt_key,
  drop constraint if exists kb_badge_attempt_day,
  drop constraint if exists kb_badge_attempt_week,
  drop constraint if exists kb_badge_attempt_calendar,
  add constraint kb_badge_attempt_market   check (marketplace in ('US', 'JP')),
  add constraint kb_badge_attempt_asin     check (asin ~ '^[A-Z0-9]{10}$'),
  add constraint kb_badge_attempt_seq      check (seq between 1 and 20),
  -- One sequence number per market per ISO week: at most 20 a week, whatever the day.
  add constraint kb_badge_attempt_week_seq unique (marketplace, iso_week, seq),
  -- The key each observation points at.
  add constraint kb_badge_attempt_key      unique (marketplace, run_date, seq, asin),
  add constraint kb_badge_attempt_day      check (extract(isodow from run_date) in (3, 6)),
  add constraint kb_badge_attempt_week     check (
    iso_week = (extract(isoyear from run_date)::int)::text || '-W' || lpad((extract(week from run_date)::int)::text, 2, '0')),
  add constraint kb_badge_attempt_calendar check (
    run_date not between date '2026-11-23' and date '2026-12-01'
    and run_date <= date '2026-12-31');

alter table public.kb_badge_obs
  drop constraint if exists kb_badge_obs_market,
  drop constraint if exists kb_badge_obs_asin,
  drop constraint if exists kb_badge_obs_seq,
  drop constraint if exists kb_badge_obs_seq_once,
  drop constraint if exists kb_badge_obs_day,
  drop constraint if exists kb_badge_obs_calendar,
  drop constraint if exists kb_badge_obs_page,
  drop constraint if exists kb_badge_obs_status,
  drop constraint if exists kb_badge_obs_served,
  drop constraint if exists kb_badge_obs_served_from,
  drop constraint if exists kb_badge_obs_canonical,
  drop constraint if exists kb_badge_obs_redirect,
  drop constraint if exists kb_badge_obs_marker,
  drop constraint if exists kb_badge_obs_badge,
  drop constraint if exists kb_badge_obs_shown_variation,
  drop constraint if exists kb_badge_obs_floor,
  drop constraint if exists kb_badge_obs_text,
  drop constraint if exists kb_badge_obs_hits,
  drop constraint if exists kb_badge_obs_select,
  drop constraint if exists kb_badge_obs_evidence,
  drop constraint if exists kb_badge_obs_answer,
  drop constraint if exists kb_badge_obs_title,
  drop constraint if exists kb_badge_obs_reason,
  drop constraint if exists kb_badge_obs_parse,
  add constraint kb_badge_obs_market  check (marketplace in ('US', 'JP')),
  add constraint kb_badge_obs_asin    check (asin ~ '^[A-Z0-9]{10}$'),
  add constraint kb_badge_obs_seq     check (seq between 1 and 20),
  add constraint kb_badge_obs_seq_once unique (marketplace, run_date, seq),
  add constraint kb_badge_obs_day     check (extract(isodow from run_date) in (3, 6)),
  add constraint kb_badge_obs_calendar check (
    run_date not between date '2026-11-23' and date '2026-12-01'
    and run_date <= date '2026-12-31'),
  add constraint kb_badge_obs_page    check (page_state in (
    'product', 'other_asin', 'redirect', 'bot_check', 'http_refusal', 'not_found',
    'short_page', 'timeout', 'error', 'off_site')),
  -- The HTTP status fits what came back (redirects are never followed; a body
  -- that could not be read leaves the status null). An AWS WAF challenge (202)
  -- or CAPTCHA (405), or a refusal page carrying a bot-check marker, is a
  -- bot_check with whatever status it came with.
  add constraint kb_badge_obs_status  check ((case page_state
      when 'product'      then http_status between 200 and 299
      when 'other_asin'   then http_status between 200 and 299
      when 'short_page'   then http_status between 200 and 299
      when 'redirect'     then http_status between 300 and 399
      when 'not_found'    then http_status = 404
      when 'bot_check'    then http_status is not null
      when 'http_refusal' then http_status >= 400 and http_status <> 404
      when 'error'        then http_status is null or (http_status >= 400 and http_status <> 404)
      when 'timeout'      then http_status is null
      when 'off_site'     then true
      else false
    end) is true),
  add constraint kb_badge_obs_served  check (
    (page_state = 'product' and served_asin is not null and served_asin = asin)
    or (page_state = 'other_asin' and served_asin is not null and served_asin ~ '^[A-Z0-9]{10}$' and served_asin <> asin)
    or (page_state not in ('product', 'other_asin') and (served_asin is null or served_asin ~ '^[A-Z0-9]{10}$'))),
  add constraint kb_badge_obs_served_from check (
    (served_asin is null and served_from is null)
    or (served_asin is not null and served_from is not null and served_from in ('buy_box', 'canonical'))),
  add constraint kb_badge_obs_canonical check (canonical_asin is null or canonical_asin ~ '^[A-Z0-9]{10}$'),
  add constraint kb_badge_obs_redirect check (
    redirect_to is null
    or (page_state = 'redirect' and length(redirect_to) <= 300
        and position('?' in redirect_to) = 0 and position('#' in redirect_to) = 0)),
  -- A bot check always names its marker; a marker appears only on a bot check
  -- or, as a diagnostic, on a real product page; 'waf' only on a bot check.
  add constraint kb_badge_obs_marker  check (
    (bot_marker is null or (bot_marker in ('validateCaptcha', 'automated-access', 'waf')
                            and page_state in ('bot_check', 'product', 'other_asin')))
    and (page_state <> 'bot_check' or bot_marker is not null)
    and (bot_marker is distinct from 'waf' or page_state = 'bot_check')),
  add constraint kb_badge_obs_badge   check (
    (page_state in ('product', 'other_asin') and badge_state is not null and badge_state in ('shown', 'absent', 'unparsed'))
    or (page_state not in ('product', 'other_asin') and badge_state is null)),
  -- A badge counts as shown only when the page's displayed variation is
  -- confirmed: served from the buy-box input, and the canonical link agrees.
  add constraint kb_badge_obs_shown_variation check (
    badge_state is distinct from 'shown'
    or (served_from is not null and served_from = 'buy_box'
        and (canonical_asin is null or (served_asin is not null and canonical_asin = served_asin)))),
  -- (v3.1: `is true`, so a page with no verdict can never carry a minimum.
  -- v3.8: nor a badge text: no verdict but "shown" keeps any.)
  add constraint kb_badge_obs_floor   check ((
    (badge_state = 'shown' and badge_floor is not null and badge_floor >= 1 and badge_text is not null)
    or (badge_state is distinct from 'shown' and badge_floor is null and badge_text is null)) is true),
  -- v3.8: the badge text is the badge's own words, whole — the strict pattern's
  -- match, normalised — and nothing else of the page.
  add constraint kb_badge_obs_text    check (
    badge_text is null
    or (length(badge_text) <= 200
        and ((marketplace = 'US' and badge_text ~ '^([0-9]{1,3}(,[0-9]{3})+|[0-9]+([.][0-9]+)?) ?[KkMm]? ?[+] ?bought in (the )?past month$')
          or (marketplace = 'JP' and badge_text ~ '^過去 ?1 ?[かヶヵカケ] ?月 ?で? ?([0-9]{1,3}(,[0-9]{3})+|[0-9]+([.][0-9]+)?) ?万? ?点以上 ?(購入|お買い上げ|売れ)$')))),
  add constraint kb_badge_obs_hits    check ((region_hits is null or region_hits >= 0) and (page_hits is null or page_hits >= 0)),
  -- Stayers only, from the track-record top 20, and on that day's read — the
  -- selection rule, held here too. (presence is numeric(4,3), rounded before
  -- this check: the 0.8 rule holds to 3 decimals; the app floors to them.)
  add constraint kb_badge_obs_select  check (
    record_rank between 1 and 20
    and latest_rank is not null and latest_rank between 1 and 100
    and presence between 0.8 and 1
    and reads >= 1
    and top10_days between 0 and reads),
  -- v3.8: no page is kept, so no observation names one.
  add constraint kb_badge_obs_evidence check (evidence_path is null),
  -- v3.8: what is kept of an answer besides its verdict — its address (host
  -- and path only) once a response arrived, and its body's length and sha256
  -- once a body was read: never the body.
  add constraint kb_badge_obs_answer  check ((
    (final_host is null) = (final_path is null)
    and (final_host is null or (length(final_host) <= 255 and final_host ~ '^[a-z0-9.-]+(:[0-9]{1,5})?$'))
    and (final_path is null or (length(final_path) <= 300 and final_path ~ '^/[A-Za-z0-9/._~%!$&''()*+,;=:@-]*$'))
    and (body_length is null) = (body_sha256 is null)
    and (body_length is null or (body_length >= 0 and final_host is not null))
    and (body_sha256 is null or body_sha256 ~ '^[0-9a-f]{64}$')) is true),
  -- v3.8: the product title (the seller's, as the board keeps a listing's), on
  -- a product page or another variation's only.
  add constraint kb_badge_obs_title   check (
    page_title is null
    or (page_state in ('product', 'other_asin') and length(page_title) between 1 and 400)),
  -- v3.8: every answer says why it is what it is, in a code that fits its
  -- state: the classifier's row, or — on a product page — the verdict's
  -- branch ('one_floor' is "shown", 'no_hit' is "absent", the rest "unparsed").
  add constraint kb_badge_obs_reason  check ((case
      when page_state in ('product', 'other_asin') then
        (badge_state = 'shown' and reason_code = 'one_floor')
        or (badge_state = 'absent' and reason_code = 'no_hit')
        or (badge_state = 'unparsed' and reason_code in (
          'canonical_only', 'canonical_differs', 'other_locale', 'unread_text', 'not_whole', 'floors_differ',
          'no_ratings_anchor', 'cut_at_reviews'))
      when page_state = 'error'        then reason_code in ('no_response', 'body_unread', 'other_status')
      when page_state = 'timeout'      then reason_code in ('no_response', 'body_unread')
      when page_state = 'bot_check'    then reason_code in ('waf', 'status_marker', 'body_marker')
      when page_state = 'redirect'     then reason_code = 'redirect'
      when page_state = 'http_refusal' then reason_code = 'refusal_status'
      when page_state = 'not_found'    then reason_code = 'not_found'
      when page_state = 'off_site'     then reason_code = 'off_site'
      when page_state = 'short_page'   then reason_code in ('no_product_title', 'no_served_asin')
      else false
    end) is true),
  -- v3.8: the parse's counts — what the report's parser check reads instead of
  -- a page — on every product page (or another variation's), and on no other.
  add constraint kb_badge_obs_parse   check ((case
      when page_state in ('product', 'other_asin') then
        region_hits is not null and page_hits is not null
        and unread_hits is not null and unread_hits >= 0
        and other_locale is not null and ratings_anchor is not null
        and region_end is not null and region_end in ('price', 'cap', 'reviews')
      else region_hits is null and page_hits is null and unread_hits is null
        and other_locale is null and ratings_anchor is null and region_end is null
    end) is true),
  -- Every observation points at the attempt that allowed its request.
  add constraint kb_badge_obs_attempt foreign key (marketplace, run_date, seq, asin)
    references public.kb_badge_attempt (marketplace, run_date, seq, asin);

create index if not exists kb_badge_obs_run_idx on public.kb_badge_obs (run_date, marketplace);
create index if not exists kb_badge_attempt_week_idx on public.kb_badge_attempt (iso_week, marketplace);

-- ─── The database's clock ───────────────────────────────────────────────────
-- One function, so the test suite (an in-process Postgres) can set the time;
-- in this database it is now(), and only its owner could replace it. Every
-- time the rules below compare is read from it.
create or replace function public.kb_badge_clock()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select pg_catalog.now() $$;

-- ─── The switch's clock: every update stamps updated_at ─────────────────────
-- A halt lifts only when updated_at is later than the event that caused it, so
-- the stamp must not depend on remembering to set it by hand. v3.4: the note
-- is read-only, so an update is always one of the two switch statements — a
-- note edit can no longer lift a halt that nobody has reviewed.
create or replace function public.kb_badge_control_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.note is distinct from old.note then
    raise exception 'kb_badge: the switch''s note is read-only; change only enabled, with the on/off statements in this file''s header';
  end if;
  new.updated_at := public.kb_badge_clock();
  return new;
end
$$;

drop trigger if exists kb_badge_control_touch on public.kb_badge_control;
create trigger kb_badge_control_touch
  before update on public.kb_badge_control
  for each row execute function public.kb_badge_control_touch();

-- ─── Row times: stamped by the database (v3.3) ──────────────────────────────
-- written_at on run and observation rows is what a halt is measured by (newer
-- than the switch's last change), so it comes from the database's clock on
-- every insert — whatever the inserting role sent. No row can be backdated to
-- slip under a switch-on, or dated ahead to outlast one.
create or replace function public.kb_badge_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.written_at := public.kb_badge_clock();
  return new;
end
$$;

drop trigger if exists kb_badge_run_stamp on public.kb_badge_run;
create trigger kb_badge_run_stamp
  before insert on public.kb_badge_run
  for each row execute function public.kb_badge_stamp();

drop trigger if exists kb_badge_obs_stamp on public.kb_badge_obs;
create trigger kb_badge_obs_stamp
  before insert on public.kb_badge_obs
  for each row execute function public.kb_badge_stamp();

-- ─── The gate in front of every request ─────────────────────────────────────

-- Refuses an attempt — and so the request it would allow — unless every limit
-- holds at that moment. Runs as its owner, so it reads the switch and the
-- earlier attempts whatever the inserting role may read.
create or replace function public.kb_badge_attempt_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now   timestamptz := public.kb_badge_clock();
  v_day   date        := (v_now at time zone 'Asia/Seoul')::date;
  v_time  time        := (v_now at time zone 'UTC')::time;
  v_on    boolean;
  v_since timestamptz;
  v_weeks integer;
  v_cap   integer;
begin
  select c.enabled, c.updated_at into v_on, v_since from public.kb_badge_control c where c.id = 1;
  if v_on is distinct from true then
    raise exception 'kb_badge: switched off';
  end if;
  if new.run_date is distinct from v_day then
    raise exception 'kb_badge: run date % is not today''s Seoul date %', new.run_date, v_day;
  end if;
  if v_time < time '10:00' or v_time >= time '11:30' then
    raise exception 'kb_badge: % UTC is outside the slot hours (10:00-11:29 UTC)', v_time;
  end if;
  if exists (select 1 from public.kb_badge_attempt a
             where a.marketplace = new.marketplace and a.iso_week = new.iso_week and a.run_date <> new.run_date) then
    raise exception 'kb_badge: % already ran on another day of %', new.marketplace, new.iso_week;
  end if;
  -- Pilot week = 1 + the ISO weeks before this one with any attempt (either
  -- market); the blackout week has none, so it is never counted.
  select count(distinct a.iso_week) into v_weeks from public.kb_badge_attempt a where a.iso_week < new.iso_week;
  if v_weeks >= 4 then
    raise exception 'kb_badge: pilot over (4 pilot weeks have run)';
  end if;
  v_cap := (array[5, 10, 20, 20])[v_weeks + 1];
  if new.seq > v_cap then
    raise exception 'kb_badge: request % is over pilot week %''s cap of %', new.seq, v_weeks + 1, v_cap;
  end if;
  -- v3.2: halted until the owner reviews. A stop (a run that ended 'stopped',
  -- or an answer that was not a product page) or a run that lost an evidence
  -- page, written after the switch's last change, refuses every attempt in
  -- both markets — a run already in progress included, before its next
  -- request. Any update of the switch's row moves updated_at past it.
  if exists (select 1 from public.kb_badge_run r
             where r.phase = 'end' and (r.status = 'stopped' or r.evidence_missing > 0)
               and r.written_at > coalesce(v_since, '-infinity'::timestamptz))
     or exists (select 1 from public.kb_badge_obs o
                where o.page_state not in ('product', 'other_asin')
                  and o.written_at > coalesce(v_since, '-infinity'::timestamptz)) then
    raise exception 'kb_badge: halted (a stop since the switch was last changed); review, then switch on again';
  end if;
  -- v3.4: so is a request with no recorded answer, or a slot that started and
  -- never ended, once older than 6 minutes (maxDuration and a minute: a run
  -- still going is neither) — the app's own halt (h2 iii, iv), held here in
  -- every later ISO week too until the switch's row changes, not only in its
  -- own week (v3.3, below). v3.5: each is set against the switch from the
  -- moment it became unfinished (6 minutes on), so a switch statement run
  -- while the slot was still going does not forgive it.
  if exists (select 1 from public.kb_badge_attempt a
             where a.attempted_at < v_now - interval '360 seconds'
               and a.attempted_at + interval '360 seconds' > coalesce(v_since, '-infinity'::timestamptz)
               and not exists (select 1 from public.kb_badge_obs o
                               where o.marketplace = a.marketplace and o.run_date = a.run_date and o.seq = a.seq))
     or exists (select 1 from public.kb_badge_run s
                where s.phase = 'start'
                  and s.written_at < v_now - interval '360 seconds'
                  and s.written_at + interval '360 seconds' > coalesce(v_since, '-infinity'::timestamptz)
                  and not exists (select 1 from public.kb_badge_run e
                                  where e.marketplace = s.marketplace and e.run_date = s.run_date and e.phase = 'end')) then
    raise exception 'kb_badge: halted (a request with no recorded answer, or a slot that never finished, since the switch was last changed); review, then switch on again';
  end if;
  -- v3.3: a week with a stop asks nothing more, in either market, whatever the
  -- switch says — however the stop was recorded: a run that ended 'stopped' or
  -- lost an evidence page; an answer that was not a product page; a request
  -- with no recorded answer, or a slot that started and never ended, once
  -- older than 6 minutes (maxDuration and a minute: a run still going is
  -- neither). The pilot resumes from the next ISO week, once switched on.
  if exists (select 1 from public.kb_badge_run r
             where r.iso_week = new.iso_week and r.phase = 'end'
               and (r.status = 'stopped' or r.evidence_missing > 0))
     or exists (select 1 from public.kb_badge_obs o
                join public.kb_badge_attempt a
                  on a.marketplace = o.marketplace and a.run_date = o.run_date and a.seq = o.seq
                where a.iso_week = new.iso_week and o.page_state not in ('product', 'other_asin'))
     or exists (select 1 from public.kb_badge_attempt a
                where a.iso_week = new.iso_week
                  and a.attempted_at < v_now - interval '360 seconds'
                  and not exists (select 1 from public.kb_badge_obs o
                                  where o.marketplace = a.marketplace and o.run_date = a.run_date and o.seq = a.seq))
     or exists (select 1 from public.kb_badge_run s
                where s.iso_week = new.iso_week and s.phase = 'start'
                  and s.written_at < v_now - interval '360 seconds'
                  and not exists (select 1 from public.kb_badge_run e
                                  where e.marketplace = s.marketplace and e.run_date = s.run_date and e.phase = 'end')) then
    raise exception 'kb_badge: % had a stop; no more requests that week, in either market (the pilot resumes the next ISO week, once switched on)', new.iso_week;
  end if;
  new.attempted_at := v_now;
  return new;
end
$$;

drop trigger if exists kb_badge_attempt_gate on public.kb_badge_attempt;
create trigger kb_badge_attempt_gate
  before insert on public.kb_badge_attempt
  for each row execute function public.kb_badge_attempt_gate();

-- Nobody but the owner runs or replaces these. (A trigger needs no EXECUTE
-- grant to fire — PostgreSQL checks it only when the trigger is created — and
-- the app's test suite confirms an insert as service_role still passes
-- through the gate.)
revoke all on function public.kb_badge_control_touch() from public, anon, authenticated, service_role;
revoke all on function public.kb_badge_clock()         from public, anon, authenticated, service_role;
revoke all on function public.kb_badge_stamp()         from public, anon, authenticated, service_role;
revoke all on function public.kb_badge_attempt_gate()  from public, anon, authenticated, service_role;

-- ─── Grants ──────────────────────────────────────────────────────────────────
-- Server-only. Everything is revoked first — from PUBLIC, the browser roles
-- AND service_role, because a project whose default privileges auto-grant new
-- tables would otherwise leave service_role holding update, delete and
-- truncate — then exactly what the app needs is granted back.
revoke all on table public.kb_badge_control, public.kb_badge_run, public.kb_badge_attempt, public.kb_badge_obs
  from public, anon, authenticated, service_role;
grant select         on table public.kb_badge_control                                        to service_role;
grant select, insert on table public.kb_badge_run, public.kb_badge_attempt, public.kb_badge_obs to service_role;

-- A second lock: row-level security on, no policies. service_role bypasses it
-- (checked below); any other role reading these tables would see no row.
-- Foreign-key checks bypass it too, so an observation still finds its attempt.
alter table public.kb_badge_control enable row level security;
alter table public.kb_badge_run     enable row level security;
alter table public.kb_badge_attempt enable row level security;
alter table public.kb_badge_obs     enable row level security;

-- Optional checks once the pilot has run (read-only; nothing to send unless asked).
-- Copy one out WITHOUT its leading "-- " to run it.
-- a. Every slot, newest first:
--   select run_date, marketplace, slot, status, stop_state, reason, pilot_week, week_cap, selected, requested, pages_ok, badges_shown, evidence_missing
--   from public.kb_badge_run where phase = 'end' order by run_date desc, marketplace;
-- b. What the pages showed, per run:
--   select run_date, marketplace, page_state, badge_state, count(*)
--   from public.kb_badge_obs group by 1, 2, 3, 4 order by 1 desc, 2, 3, 4;
-- c. A slot that started TODAY and has not ended. One whose written_at is under 6 minutes old is still running
--    (until 20:25 KST at the latest): wait, and do not change the switch. One older than that never finished (c2):
--   select s.marketplace, s.run_date, s.written_at from public.kb_badge_run s
--   where s.phase = 'start' and s.run_date = (now() at time zone 'Asia/Seoul')::date and not exists (
--     select 1 from public.kb_badge_run e
--     where e.marketplace = s.marketplace and e.run_date = s.run_date and e.phase = 'end');
-- c2. A slot that never finished: a start row more than 6 minutes old with no end row, any day (each halted the pilot
--    until the switch was next changed after it):
--   select s.marketplace, s.run_date, s.written_at from public.kb_badge_run s
--   where s.phase = 'start' and s.written_at < now() - interval '6 minutes' and not exists (
--     select 1 from public.kb_badge_run e
--     where e.marketplace = s.marketplace and e.run_date = s.run_date and e.phase = 'end');
-- d. Every answer that was not a product page (each stopped its run and halted the pilot until the switch was next
--    changed after it):
--   select run_date, marketplace, seq, asin, page_state, http_status, bot_marker, requested_at
--   from public.kb_badge_obs where page_state not in ('product', 'other_asin') order by requested_at desc;
-- d2. Every stopped run, whatever stopped it — a refused attempt or a failed write included (each halted the pilot
--     until the switch was next changed after it; an attempt refused for "outside the slot hours" is a late start,
--     not Amazon):
--   select run_date, marketplace, stop_state, reason from public.kb_badge_run where status = 'stopped' order by run_date desc;
-- e. Attempt rows per market per ISO week (the cap is 5, 10, 20, 20; a row written without a request is one too, see f):
--   select iso_week, marketplace, count(*) from public.kb_badge_attempt group by 1, 2 order by 1, 2;
-- f. An attempt with no observation (each halted the pilot until the switch was next changed after it). Most are
--    requests allowed and never recorded. One whose run ended stopped / attempt_refused with requested = seq - 1 (its
--    reason says "could not be confirmed") is a row that was written while its confirmation was lost: the app made no
--    request for it:
--   select a.*, e.status, e.stop_state, e.requested from public.kb_badge_attempt a
--   left join public.kb_badge_run e on e.marketplace = a.marketplace and e.run_date = a.run_date and e.phase = 'end'
--   where not exists (
--     select 1 from public.kb_badge_obs o
--     where o.marketplace = a.marketplace and o.run_date = a.run_date and o.seq = a.seq);
--
-- Rollback (only if you decide to end the pilot and discard its record), as
-- postgres — nothing else depends on these tables; the app then stands every
-- slot down as "not provisioned" and asks Amazon nothing:
--   drop table if exists public.kb_badge_obs, public.kb_badge_attempt, public.kb_badge_run, public.kb_badge_control;
--   drop function if exists public.kb_badge_attempt_gate(), public.kb_badge_stamp(), public.kb_badge_clock(), public.kb_badge_control_touch();
-- (No page is kept, v3.8: nothing of the pilot's is in Storage.)

-- The API (PostgREST) learns of the tables when it reloads its schema cache.
-- Ask it to now (delivered when this file commits).
notify pgrst, 'reload schema';

-- FINAL CHECK — the one row the SQL editor shows. Expect, on the first run:
--   tables_present                    4
--   control_rows                      1
--   pilot_switched_on                 false  (true only after you switch it on)
--   run_rows                          0      (more once the pilot has run)
--   attempt_rows                      0      (more once the pilot has run)
--   observation_rows                  0      (more once the pilot has run)
--   named_rules                       45     (every CHECK, UNIQUE and FOREIGN KEY rule above)
--   switch_stamps_its_time            true   (the updated_at trigger is in place)
--   attempts_gated                    true   (the gate trigger is in place and runs as its owner)
--   rows_stamp_their_time             true   (run and observation rows carry the database's time, never the app's)
--   service_role_reads_and_appends    true
--   service_role_cannot_change        true   (no update/delete/truncate anywhere;
--                                             not even insert on the switch)
--   functions_locked                  true   (no role but the owner can run the four functions)
--   browser_roles_denied              true
--   rls_on_all_four                   true
--   policies                          0
--   service_role_bypasses_rls         true
--   no_page_kept                      true   (no observation can name a stored page, v3.8)
-- has_table_privilege with several privileges is true when ANY is held, so the
-- "reads and appends" test asks for each privilege on its own, and the
-- "cannot" tests ask for the whole list at once.
select
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname in ('kb_badge_control', 'kb_badge_run', 'kb_badge_attempt', 'kb_badge_obs'))  as tables_present,
  (select count(*) from public.kb_badge_control)                                            as control_rows,
  (select enabled from public.kb_badge_control where id = 1)                                as pilot_switched_on,
  (select count(*) from public.kb_badge_run)                                                as run_rows,
  (select count(*) from public.kb_badge_attempt)                                            as attempt_rows,
  (select count(*) from public.kb_badge_obs)                                                as observation_rows,
  (select count(*) from pg_constraint
    where conrelid in ('public.kb_badge_control'::regclass, 'public.kb_badge_run'::regclass,
                       'public.kb_badge_attempt'::regclass, 'public.kb_badge_obs'::regclass)
      and contype in ('c', 'u', 'f')
      and conname like 'kb_badge_%')                                                        as named_rules,
  exists (select 1 from pg_trigger
    where tgrelid = 'public.kb_badge_control'::regclass
      and tgname = 'kb_badge_control_touch' and not tgisinternal and tgenabled <> 'D')      as switch_stamps_its_time,
  exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'public.kb_badge_attempt'::regclass
      and t.tgname = 'kb_badge_attempt_gate' and not t.tgisinternal and t.tgenabled <> 'D'
      and p.prosecdef)                                                                      as attempts_gated,
  (select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid in ('public.kb_badge_run'::regclass, 'public.kb_badge_obs'::regclass)
      and t.tgname in ('kb_badge_run_stamp', 'kb_badge_obs_stamp')
      and not t.tgisinternal and t.tgenabled <> 'D' and t.tgtype & 2 = 2 and t.tgtype & 4 = 4
      and p.proname = 'kb_badge_stamp' and p.prosecdef) = 2                                  as rows_stamp_their_time,
  has_table_privilege('service_role', 'public.kb_badge_control', 'select')
    and has_table_privilege('service_role', 'public.kb_badge_run', 'select')
    and has_table_privilege('service_role', 'public.kb_badge_run', 'insert')
    and has_table_privilege('service_role', 'public.kb_badge_attempt', 'select')
    and has_table_privilege('service_role', 'public.kb_badge_attempt', 'insert')
    and has_table_privilege('service_role', 'public.kb_badge_obs', 'select')
    and has_table_privilege('service_role', 'public.kb_badge_obs', 'insert')                as service_role_reads_and_appends,
  not has_table_privilege('service_role', 'public.kb_badge_control', 'insert, update, delete, truncate, references, trigger')
    and not has_table_privilege('service_role', 'public.kb_badge_run', 'update, delete, truncate, references, trigger')
    and not has_table_privilege('service_role', 'public.kb_badge_attempt', 'update, delete, truncate, references, trigger')
    and not has_table_privilege('service_role', 'public.kb_badge_obs', 'update, delete, truncate, references, trigger') as service_role_cannot_change,
  not has_function_privilege('service_role', 'public.kb_badge_clock()', 'execute')
    and not has_function_privilege('service_role', 'public.kb_badge_attempt_gate()', 'execute')
    and not has_function_privilege('service_role', 'public.kb_badge_control_touch()', 'execute')
    and not has_function_privilege('service_role', 'public.kb_badge_stamp()', 'execute')
    and not has_function_privilege('anon', 'public.kb_badge_stamp()', 'execute')
    and not has_function_privilege('authenticated', 'public.kb_badge_stamp()', 'execute')
    and not has_function_privilege('anon', 'public.kb_badge_clock()', 'execute')
    and not has_function_privilege('anon', 'public.kb_badge_attempt_gate()', 'execute')
    and not has_function_privilege('anon', 'public.kb_badge_control_touch()', 'execute')
    and not has_function_privilege('authenticated', 'public.kb_badge_clock()', 'execute')
    and not has_function_privilege('authenticated', 'public.kb_badge_attempt_gate()', 'execute')
    and not has_function_privilege('authenticated', 'public.kb_badge_control_touch()', 'execute') as functions_locked,
  not has_table_privilege('anon', 'public.kb_badge_control', 'select, insert, update, delete, truncate')
    and not has_table_privilege('anon', 'public.kb_badge_run', 'select, insert, update, delete, truncate')
    and not has_table_privilege('anon', 'public.kb_badge_attempt', 'select, insert, update, delete, truncate')
    and not has_table_privilege('anon', 'public.kb_badge_obs', 'select, insert, update, delete, truncate')
    and not has_table_privilege('authenticated', 'public.kb_badge_control', 'select, insert, update, delete, truncate')
    and not has_table_privilege('authenticated', 'public.kb_badge_run', 'select, insert, update, delete, truncate')
    and not has_table_privilege('authenticated', 'public.kb_badge_attempt', 'select, insert, update, delete, truncate')
    and not has_table_privilege('authenticated', 'public.kb_badge_obs', 'select, insert, update, delete, truncate') as browser_roles_denied,
  (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('kb_badge_control', 'kb_badge_run', 'kb_badge_attempt', 'kb_badge_obs'))  as rls_on_all_four,
  (select count(*) from pg_policies
    where schemaname = 'public'
      and tablename in ('kb_badge_control', 'kb_badge_run', 'kb_badge_attempt', 'kb_badge_obs'))  as policies,
  (select rolbypassrls from pg_roles where rolname = 'service_role')                        as service_role_bypasses_rls,
  coalesce((select pg_get_constraintdef(c.oid) ~ '^CHECK \(+evidence_path IS NULL\)+$' from pg_constraint c
    where c.conrelid = 'public.kb_badge_obs'::regclass and c.conname = 'kb_badge_obs_evidence'), false) as no_page_kept;
