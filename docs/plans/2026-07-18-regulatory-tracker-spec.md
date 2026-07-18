# Regulatory Tracker — Phase 1 Spec

> **Status:** Spec for implementation. No code yet.
> **Product rule:** Facts only, official sources only, honest states. Beginner-readable surface, PM-grade plumbing.

**Goal:** A continuously-updating regulatory decisions feed (FDA + EMA) inside the Biopharma workspace — approvals, label expansions, CHMP opinions — banked server-side so it stays current even when nobody has the page open.

---

## 1. Scope

**In scope (Phase 1):**
- FDA new approvals (NDA/BLA originals, NME-flagged)
- FDA label expansions / efficacy supplements (sNDA/sBLA)
- FDA press-level events captured from the official press RSS (approvals, EUAs, safety actions)
- EMA CHMP opinions + major committee highlights (from EMA news RSS)
- Ticker tagging via existing sponsor→ticker resolution (`lib/biopharma/nctTicker.ts`)
- Watchlist/holdings cross **read-time only**, client-side (same privacy rule as the holdings tile)

**Out of scope (Phase 1, honest gaps — say so in UI footer):**
- **CRLs / Complete Response Letters.** FDA does not disclose them; companies do via PR/8-K. These stay in the existing news event feed with entity tagging. The tracker must never imply "no CRL happened" — only "no FDA-published action banked."
- **Breakthrough / Fast Track / Orphan designations.** No stable real-time official feed exists (BTD lists are published with lag). Phase 1.5 via FDA press-RSS keyword detection, clearly labeled as "press-sighted, not registry-complete."
- **AdCom outcomes** beyond what appears in the press RSS. Phase 2 with the conference/AdCom calendar.
- PMDA / NMPA / other agencies. Phase 2+.

---

## 2. Data sources (verified 2026-07-18)

| Source | Endpoint | Role | Access |
| --- | --- | --- | --- |
| openFDA drugsfda | `https://api.fda.gov/drug/drugsfda.json` | Structured approvals: application_number, sponsor_name, products[].brand_name, submissions[] (type ORIG/SUPPL, status AP, status_date, review_priority, submission_class_code e.g. "Type 1 - New Molecular Entity"), application_docs (approval-letter PDF URLs) | free, keyless (240 req/min) |
| FDA Press Releases RSS | `https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/press-releases/rss.xml` | Narrative-level events: approvals, EUAs, safety actions, first-of-class framing | free, keyless |
| EMA News RSS | `https://www.ema.europa.eu/en/news.xml` | CHMP meeting highlights, PRAC, fast-track announcements, opinions | free, keyless |

**Verification notes (2026-07-18):**
- openFDA: `search=submissions.submission_status_date:[20260601 TO 20260630]` returns records (`meta.results.total` > 0; `meta.last_updated` = 2026-07-17). NOTE: date-range search matches the parent record if ANY submission is in range — each record returns ALL its submissions, so date filtering must be applied per-submission client-side at ingest.
- FDA press RSS: live, includes drug approvals same-day (verified: PCSK9 approval headline present).
- EMA RSS: the working feed is `/en/news.xml` (the `/news-events/rss-feeds` page is an HTML index, not a feed). CHMP highlights appear as titled items.
- openFDA disclaimer applies: data is "unvalidated" — treat as official-mirror, link out to approval letters as the citable source.

**Noise filters (both feeds):**
- Skip ANDAs (generics) except `submission_class_code` = first-generic equivalents — generic approvals are noise for a biopharma lens.
- Skip veterinary items (EMA CVMP items, FDA press items tagged animal/screwworm-style) via keyword blocklist.
- Skip FDA manufacturing-rule / tobacco / device items via keyword blocklist (non-therapeutic).
- Skip openFDA submissions with status other than `AP` (approved) for Phase 1 — tentative approvals (`TA`) are excluded, with a code comment noting the honest-gap rationale.

---

## 3. Event taxonomy

```ts
type RegulatoryAgency = "FDA" | "EMA";
type RegulatoryActionType =
  | "new-approval"        // ORIG + AP, NME/new BLA
  | "label-expansion"     // SUPPL + AP with efficacy class
  | "first-generic"       // rare, high-signal ANDA
  | "safety-action"       // press RSS only
  | "chmp-opinion"        // EMA
  | "committee-highlight";// EMA PRAC/other, medium/low only
type RegulatorySeverity = "high" | "medium" | "low";
```

**Severity mapping (deterministic, no editorializing):**
- `high`: NME/new-BLA approvals, first-in-class framing in FDA press title, CHMP positive opinions on new medicines
- `medium`: label expansions (efficacy supplements), CHMP opinions on extensions, first generics
- `low`: labeling-only supplements, committee highlights without a named-medicine action

---

## 4. Architecture

Mirrors the existing trial-snapshot / macro-snapshot pattern exactly.

```
Vercel Cron (every 6h, staggered :15)
  → app/api/cron/regulatory-snapshots/route.ts   (shared-secret guarded, bounded runtime)
      → fetch openFDA window (last 7d rolling, dedupe by application_number+submission)
      → fetch FDA press RSS + EMA news RSS (parse, filter, classify)
      → normalize → RegulatoryEvent[]
  → Supabase: regulatory_events (append-only, upsert on natural key)
      → diff vs prior bank = "new events since last run"
  → app/api/biopharma/regulatory/route.ts        (public read route, cached)
  → Biopharma workspace: new "Regulatory" tab
```

**Cron addition (`vercel.json`):**
```json
{ "path": "/api/cron/regulatory-snapshots", "schedule": "15 */6 * * *" }
```
Staggered 15 minutes off the trial-snapshot cron to avoid concurrent provider load.

**Runtime bounds (learned from the trial-cron 504 fix):**
- Hard time budget per source (~40s); each source fails independently.
- Partial success is banked as partial + recorded in the run log; never block the whole run on one feed.
- Run log row per execution: `started_at, source, fetched, new, status, error`.

---

## 5. Storage (Supabase)

**Table `regulatory_events`** (append-only; natural-key upsert makes reruns idempotent):

| column | type | notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `natural_key` | text unique | `fda:drugsfda:{application_number}:{submission_type}{submission_number}` / `fda:press:{guid}` / `ema:news:{guid}` |
| `agency` | text | FDA / EMA |
| `action_type` | text | taxonomy above |
| `severity` | text | high / medium / low |
| `drug_name` | text | brand name or press-derived name |
| `generic_name` | text null | openFDA products[].active_ingredients when present |
| `sponsor` | text | sponsor_name / press-derived company |
| `ticker` | text null | resolved at ingest via `nctTicker.ts`; null = unresolved, shown honestly |
| `indication_text` | text null | openFDA labeling docs / press blurb; never inferred |
| `decision_date` | date | submission_status_date / pubDate |
| `source_name` | text | "openFDA drugsfda" / "FDA Press" / "EMA News" |
| `source_url` | text | approval-letter PDF or press item link |
| `raw` | jsonb | original payload for auditability |
| `banked_at` | timestamptz | |

**Table `regulatory_runs`** — ingestion run log (source, counts, status, error) powering the honest "checked Xh ago" states.

---

## 6. Diff logic (`lib/biopharma/regulatoryDiff.ts`)

Deliberately simpler than `trialDiff.ts` — events are append-only:
- "New since last run" = rows whose `natural_key` was absent from the bank before this run.
- No field-level diffs in Phase 1 (label text changes, etc. are Phase 2).
- A rerun re-ingesting the same window produces zero new rows (idempotent — proven by test).

---

## 7. API routes

| Route | Auth | Purpose |
| --- | --- | --- |
| `POST/GET /api/cron/regulatory-snapshots` | shared secret header (same guard as existing crons) | ingest + bank + run-log; returns per-source counts |
| `GET /api/biopharma/regulatory?window=30d&agency=&severity=` | public | normalized events, newest first, cache `s-maxage=900, stale-while-revalidate` |
| `GET /api/biopharma/regulatory/meta` | public | last-run status per source (freshness for honest states) |

---

## 8. UI — Biopharma "Regulatory" tab

New tab alongside the existing biopharma tabs (`app/biopharma/[tab]/page.tsx` registry). Home tile is **explicitly deferred** — it earns a home slot only after the tab proves its signal density in use.

**Layout (progressive disclosure):**
- **Top strip:** freshness line — "FDA checked 2h ago · EMA checked 2h ago · N decisions banked (30d)". A failed source says "couldn't check since {date}" in the warn tone, never hidden.
- **Lanes:** `New approvals` · `Label expansions` · `EMA opinions` — grouped by ISO week, matching the digest's week grouping.
- **Row:** severity dot · date · drug (generic) · sponsor (ticker chip if resolved) · one-line indication_text · source link-out (approval-letter PDF / press item). No interpretation sentences in Phase 1.
- **Filters:** agency, severity, ticker (typeahead), "in my watchlist/holdings" toggle — the cross runs client-side from localStorage, same privacy rule as `HoldingsChangeTile`.
- **Empty states:** distinct copy for "no decisions banked in window" vs "couldn't check" vs "filters exclude everything" — mirroring `HomeTrialChangeTile` state discipline.

---

## 9. Honest-state matrix

| State | Surface |
| --- | --- |
| fresh, events exist | normal lanes + "checked {n}h ago" |
| fresh, zero events in window | "No FDA-published actions banked in this window." (+ footer: CRLs are company-disclosed and live in the news feed) |
| one source failed | affected lane shows "couldn't check since {date}"; other lanes unaffected |
| all sources failed | whole tab warn state; never render stale data as fresh |
| ticker unresolved | sponsor shown without ticker chip — no guessing |

---

## 10. Tasks

**Task 1 — Types + classifier + tests**
- `lib/biopharma/regulatoryTypes.ts`, `regulatoryClassify.ts` (openFDA submission → action_type/severity; RSS item → accept/reject via blocklists)
- Unit tests: NME→high, efficacy supplement→medium, ANDA skipped, veterinary skipped, tobacco-rule skipped, TA excluded, idempotent natural keys.

**Task 2 — Ingestion + store + run log**
- `lib/biopharma/regulatoryStore.supabase.ts` (mirror `snapshotStore.supabase.ts` conventions), SQL migration for both tables.
- `app/api/cron/regulatory-snapshots/route.ts` with per-source time budgets and partial-success semantics.
- `vercel.json` cron entry.

**Task 3 — Read routes**
- `/api/biopharma/regulatory` + `/meta`; cache headers; tests on window/severity filtering.

**Task 4 — Regulatory tab**
- Tab registration, lanes, freshness strip, filters, client-side watchlist/holdings cross, empty/warn states.

**Task 5 — QA gate**
```bash
npx tsc --noEmit && npm test && npm run build && git status --short --branch
```
Browser smoke: tab loads with live banked data; kill network → warn state; light/dark; mobile viewport; console clean.

---

## 11. Decision rules

- **No interpretation layer in Phase 1.** A "So What" treatment may come later, only if it can stay inside the sowhat.ts no-new-facts rule.
- **No home tile** until the tab demonstrates signal density in real use.
- **No LLM anywhere in the pipeline.** Classification is deterministic keyword/class-code logic. If a headline can't be classified deterministically, it lands in `low` with its raw title — never an inferred one.
- If openFDA's drugsfda proves too lossy for same-week approvals in practice (mirror lag), FDA press RSS becomes primary for approvals and openFDA remains the structured backfill — decide after 2 weeks of banked data.

---

## 12. Build log (2026-07-18)

**Delivered:** all 5 tasks. `npx tsc --noEmit` ✓ · `npm test` 503/503 ✓ (34 new) · `npm run build` ✓ · smoke: read/meta routes honest-empty, cron 401 unauth, `/biopharma/regulatory` 200.

**Live-fire verified:** manual cron trigger fetched **32 openFDA + 6 FDA-press (post-dedupe) + 3 EMA events** from real sources; only the DB writes failed pre-migration (expected).

**Spec deviation (1):** the tracker merged into the EXISTING `/biopharma/regulatory` tab as an "Agency decisions" band above the regulatory news lane — not a separate tab. One regulatory home; the two sources (official bank vs company news) fail independently.

**Remaining manual step:** run `scripts/regulatory-tables.sql` once in the Supabase SQL editor (PostgREST can't DDL; repo convention is out-of-band table creation). Next cron run (or a guarded manual trigger) then banks the backlog automatically.
