import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { CLASSIFIER_REASONS, classifyResponse, VERDICT_REASONS, type BadgeMarket, type Classified, type FetchedPage } from "../badge";
import { obsRow, runSlot, type ObsInsert, type RunDeps, type SlotKey } from "../badgeRun";
import type { SelectedAsin } from "../badgeSelect";
import { ASIN, BOT_CHECK_FIXTURES, botCheckFixture, fetched, JP_ASIN, PRIVATE_TEXT, privatePages, productPage } from "./badgeFixtures";

/**
 * No page text is kept (owner SQL v3.8). Four review rounds each found a
 * markup shape in which the trimmed evidence copy of a product page could
 * still hold a person's words or name, so the copy is gone: the pilot uploads
 * nothing, and an answer's whole record is its observation row — whose only
 * fields that can hold text of the page are the product title and, on a
 * shown badge only, the strict pattern's match. The database holds the same
 * (badgeSql.test.ts, "v3.8").
 */

const ROOT = path.resolve(__dirname, "../../..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const PILOT_SOURCES = [
  ...fs
    .readdirSync(path.join(ROOT, "lib/kbeauty"))
    .filter((f) => /^badge.*\.ts$/.test(f))
    .map((f) => `lib/kbeauty/${f}`),
  "app/api/cron/kbeauty-badge/route.ts",
  "scripts/kbeauty-badge-report.mjs",
];

const KEY: SlotKey = { market: "US", date: "2026-11-04", isoWeek: "2026-W45", slot: "wed" };
const pick = (asin: string, seq = 1): SelectedAsin => ({ asin, recordRank: seq, latestRank: seq, presence: 0.9, present: 27, reads: 30, top10Days: 3, windowTo: "2026-11-04", title: null });

/** Every kind of answer the classifier sees, the private page shapes of four review rounds among them. */
function answers(): { name: string; market: BadgeMarket; asin: string; page: FetchedPage }[] {
  const us = (name: string, page: FetchedPage) => ({ name, market: "US" as const, asin: ASIN, page });
  return [
    us("no response", { requestUrl: `https://www.amazon.com/dp/${ASIN}`, failed: "error", failedDetail: "TypeError" }),
    us("timeout", { requestUrl: `https://www.amazon.com/dp/${ASIN}`, failed: "timeout" }),
    us("waf", fetched("", { status: 202, headers: { "x-amzn-waf-action": "challenge" } })),
    us("redirect", fetched(undefined, { status: 301, headers: { location: "/Slug/dp/B0TESTUS01?ref=PRIVATE" } })),
    us("body unread", fetched(undefined, { status: 200, bodyFailed: "error" })),
    ...BOT_CHECK_FIXTURES.map((n) => us(`bot check ${n}`, fetched(botCheckFixture(n), { status: 503 }))),
    us("refusal", fetched("Service Unavailable PRIVATE-", { status: 503 })),
    us("not found", fetched("Not Found PRIVATE-", { status: 404 })),
    us("other status, a review on it", fetched(productPage({ title: false, reviews: true }), { status: 500 })),
    us("off site", fetched(productPage({ reviews: true }), { url: "https://smile.amazon.com/dp/B0TESTUS01" })),
    us("short page, a review on it", fetched(productPage({ title: false, reviews: true }))),
    us("no served ASIN, a review on it", fetched(productPage({ buyBox: null, canonical: null, reviews: true }))),
    us("another variation", fetched(productPage({ buyBox: "B0OTHERVAR", canonical: "B0OTHERVAR", reviews: true }))),
    us("product, reviews", fetched(productPage({ carousel: true, reviews: true }))),
    us("product absent", fetched(productPage({ badge: null, reviews: true }))),
    us("product unparsed", fetched(productPage({ badge: null, ratings: false, reviews: true }))),
    { name: "JP product", market: "JP", asin: JP_ASIN, page: fetched(productPage({ market: "JP", reviews: true }), { market: "JP" }) },
    ...privatePages().map((f) => us(`private: ${f.name}`, fetched(f.html))),
  ];
}

/** What every field but the two that may hold page text must look like. */
const CODES = new Set<string>([...CLASSIFIER_REASONS, ...VERDICT_REASONS]);
const SHAPE: Record<Exclude<keyof ObsInsert, "page_title" | "badge_text">, (v: unknown) => boolean> = {
  marketplace: (v) => v === "US" || v === "JP",
  asin: (v) => typeof v === "string" && /^[A-Z0-9]{10}$/.test(v),
  run_date: (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v),
  seq: Number.isInteger,
  requested_at: (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v),
  http_status: (v) => v === null || Number.isInteger(v),
  page_state: (v) => typeof v === "string" && /^(product|other_asin|redirect|bot_check|http_refusal|not_found|short_page|timeout|error|off_site)$/.test(v),
  reason_code: (v) => typeof v === "string" && CODES.has(v),
  final_host: (v) => v === null || (typeof v === "string" && /^[a-z0-9.-]+(:\d+)?$/.test(v)),
  final_path: (v) => v === null || (typeof v === "string" && /^\/dp\/[A-Z0-9]{10}$/.test(v)),
  body_length: (v) => v === null || Number.isInteger(v),
  body_sha256: (v) => v === null || (typeof v === "string" && /^[0-9a-f]{64}$/.test(v)),
  served_asin: (v) => v === null || (typeof v === "string" && /^[A-Z0-9]{10}$/.test(v)),
  served_from: (v) => v === null || v === "buy_box" || v === "canonical",
  canonical_asin: (v) => v === null || (typeof v === "string" && /^[A-Z0-9]{10}$/.test(v)),
  // A 3xx's Location, host and path only (Amazon's own address; no query, so nothing the request did not carry).
  redirect_to: (v) => v === null || (typeof v === "string" && /^[a-z0-9.-]+\/[^?#\s]*$/.test(v)),
  bot_marker: (v) => v === null || v === "validateCaptcha" || v === "automated-access" || v === "waf",
  badge_state: (v) => v === null || v === "shown" || v === "absent" || v === "unparsed",
  badge_floor: (v) => v === null || Number.isInteger(v),
  region_hits: (v) => v === null || Number.isInteger(v),
  page_hits: (v) => v === null || Number.isInteger(v),
  unread_hits: (v) => v === null || Number.isInteger(v),
  other_locale: (v) => v === null || typeof v === "boolean",
  ratings_anchor: (v) => v === null || typeof v === "boolean",
  region_end: (v) => v === null || v === "price" || v === "cap" || v === "reviews",
  record_rank: Number.isInteger,
  latest_rank: Number.isInteger,
  presence: (v) => typeof v === "number",
  reads: Number.isInteger,
  top10_days: Number.isInteger,
  window_to: (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v),
};

describe("the pilot never uploads to Storage", () => {
  it("no pilot module, the cron route or the report names Storage, a bucket or a compressed page", () => {
    expect(PILOT_SOURCES).toHaveLength(9);
    for (const f of PILOT_SOURCES) {
      const src = read(f);
      expect(src, f).not.toMatch(/\.storage\b|\.upload\(|\.download\(|RAW_BUCKET|rawStore|kb-raw|gzipSync|putBadgeEvidence|readBadgeEvidence|evidencePath|trimProductPage|evidenceDocument/);
    }
  });

  it("the run loop asks its dependencies for the attempt, the request, the observation, the clock and the pause — nothing else", async () => {
    const used = new Set<string>();
    const deps: RunDeps = {
      insertAttempt: async () => ({ ok: true }),
      fetchPage: async (_m, asin) => fetched(productPage({ asin, reviews: true }), { asin }),
      putObs: async () => ({ ok: true }),
      now: () => Date.parse("2026-11-04T10:05:00Z"),
      sleep: async () => undefined,
    };
    const watched = new Proxy(deps, {
      get(t, k) {
        used.add(String(k));
        return Reflect.get(t, k);
      },
    });
    const out = await runSlot(KEY, ["B0TESTUS01", "B0TESTUS02", "B0TESTUS03"].map((a, i) => pick(a, i + 1)), Date.parse("2026-11-04T10:05:00Z"), watched);
    expect(out).toMatchObject({ status: "completed", requested: 3, pages_ok: 3 });
    expect([...used].sort()).toEqual(["fetchPage", "insertAttempt", "now", "putObs", "sleep"]);
  });
});

describe("the stored record has no field that can hold free page text beyond the product title and the matched badge string", () => {
  const rows = answers().map((a) => {
    const c = classifyResponse(a.page, a.market, a.asin);
    return { ...a, c, row: obsRow({ ...KEY, market: a.market }, 1, pick(a.asin), "2026-11-04T10:05:01.000Z", c) };
  });

  it("the row's fields are exactly these, with no evidence path", () => {
    for (const { name, row } of rows) expect(Object.keys(row).sort(), name).toEqual([...Object.keys(SHAPE), "page_title", "badge_text"].sort());
  });

  it("every field but those two is a code, a count, a flag, an ASIN, a date, a host and path or a hash — on every kind of answer", () => {
    const states = new Set<string>();
    for (const { name, row } of rows) {
      states.add(row.page_state);
      for (const [k, ok] of Object.entries(SHAPE)) expect(ok(row[k as keyof ObsInsert]), `${name}: ${k} = ${JSON.stringify(row[k as keyof ObsInsert])}`).toBe(true);
    }
    expect(states).toEqual(new Set(["product", "other_asin", "redirect", "bot_check", "http_refusal", "not_found", "short_page", "timeout", "error", "off_site"]));
  });

  it("the two: the product title only on a product page (or another variation's), the badge string only on a shown badge, in the badge's own words", () => {
    for (const { name, row } of rows) {
      if (row.page_state === "product" || row.page_state === "other_asin") expect(row.page_title, name).toEqual(expect.any(String));
      else expect(row.page_title, name).toBeNull();
      if (row.badge_state === "shown")
        expect(row.badge_text, name).toMatch(row.marketplace === "US" ? /^[0-9][0-9,.]*[KkMm]? ?\+ ?bought in (the )?past month$/ : /^過去.*点以上 ?(購入|お買い上げ|売れ)$/);
      else expect(row.badge_text, name).toBeNull();
    }
  });

  it("no row holds a person's words or name, whatever the page held", () => {
    for (const { name, row, page } of rows) {
      if (page.body && /PRIVATE-|Jane/.test(page.body)) expect(page.body, name).toMatch(PRIVATE_TEXT);
      expect(JSON.stringify(row), name).not.toMatch(PRIVATE_TEXT);
    }
    // The planted text was there to find: most of the pages carried it.
    expect(rows.filter((r) => r.page.body && PRIVATE_TEXT.test(r.page.body)).length).toBeGreaterThan(20);
  });
});

describe("the matched string for a review-like page is never stored when the verdict is not 'shown'", () => {
  const block = (extra: string, o: Parameters<typeof productPage>[0] = {}) => classifyResponse(fetched(productPage({ extraBlock: extra, ...o })), "US", ASIN);

  it("badge-like words of a customer's beside the badge, or in place of it: unparsed or absent, and no badge string kept", () => {
    const cases: [string, Classified][] = [
      ["a customer's week beside the badge", block(`<div class="a-section"><span>PRIVATE-REVIEWER: 500+ bought in past week, I bought it too</span></div>`)],
      ["a customer's second figure beside the badge", block(`<div class="a-section"><span>PRIVATE-REVIEWER: 2K+ bought in past month by now</span></div>`)],
      ["another locale's words beside the badge", block(`<div><span>PRIVATE-REVIEWER: comprados el mes pasado</span></div>`)],
      ["a customer's figure in a block cut at review markup", block(`<div class="a-section"><span class="a-profile-name">PRIVATE-NAME</span><span>3K+ bought in past month</span></div>`, { badge: null, priceId: null })],
      ["a figure in the reviews only", classifyResponse(fetched(productPage({ badge: null, reviews: true }).replace("I bought this in past month", "PRIVATE-REVIEW 4K+ bought in past month")), "US", ASIN)],
      ["a figure on a canonical-only page", block("", { buyBox: null })],
    ];
    for (const [name, c] of cases) {
      expect(c.page_state, name).toBe("product");
      expect(c.badge_state, name).not.toBe("shown");
      const row = obsRow(KEY, 1, pick(ASIN), "2026-11-04T10:05:01.000Z", c);
      expect(row.badge_text, name).toBeNull();
      expect(row.badge_floor, name).toBeNull();
      expect(JSON.stringify(row), name).not.toMatch(PRIVATE_TEXT);
    }
    // A customer's figure under a review's own hook ends the block before it: the badge above is read, and the string kept is the badge's.
    const hooked = block(`<div data-hook="review-body"><span>PRIVATE-REVIEWER: 2K+ bought in past month by now</span></div>`);
    expect(hooked).toMatchObject({ badge_state: "shown", badge_floor: 1_000, badge_text: "1K+ bought in past month", region_end: "reviews" });
  });

  it("the row builder drops a badge string sent with any verdict but 'shown', whatever the classification carried", () => {
    const c = classifyResponse(fetched(productPage()), "US", ASIN);
    expect(c.badge_state).toBe("shown");
    for (const badge_state of ["unparsed", "absent", null] as const)
      expect(obsRow(KEY, 1, pick(ASIN), "2026-11-04T10:05:01.000Z", { ...c, badge_state, badge_text: "PRIVATE-REVIEWER said 1K+ bought in past month" }).badge_text, String(badge_state)).toBeNull();
  });
});
