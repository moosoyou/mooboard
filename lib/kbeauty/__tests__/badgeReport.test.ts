import { describe, expect, it } from "vitest";
import { badgeFloorText, classifyResponse, isoWeek, type BadgeMarket, type FetchedPage } from "../badge";
import type { AttemptRow, MorningRun } from "../badgeGate";
import {
  BESIDE_SCOPE,
  buildBadgeReport,
  comparable,
  FLOOR_NOTE,
  jpThin,
  MARKET_SCOPE,
  MATCHED_TEXT_NOTE,
  NO_REVENUE,
  pairLabel,
  PARSER_NOTE,
  recheck,
  RECORD_NOTE,
  recordLine,
  REQUEST_NOTE,
  runLabel,
  type ObsRecord,
  type ReportInput,
  type RunRecord,
} from "../badgeReport";
import { BADGE_USER_AGENT } from "../badgeFetch";
import { obsRow, endRow, startRow } from "../badgeRun";
import type { MarketEvent } from "../history";
import { attribute } from "./shelfFixtures";
import { botCheckFixture, fetched, productPage } from "./badgeFixtures";

/**
 * The private maintainer report (badgeReport.ts; the build spec's §8 and
 * §10), on a synthetic pilot: the parts at market-wide turnovers, the safety
 * and reach facts, the per-listing tables, the parser check (from each row
 * alone: no page is kept) — and the framing: floors with the matched badge
 * text, no US and Japanese figure in one column or one count, no revenue.
 */

const event = (date: string): MarketEvent => ({ kind: "market_event", date, from: date, markets: ["US", "UK", "ES"], churn: { US: 0.4, UK: 0.4, ES: 0.4 } });
const OCT8 = [event("2026-10-08")];
const WITH_BF = [event("2026-10-08"), event("2026-11-27")];

describe("parts at market-wide turnovers (US)", () => {
  it("compares two runs only when no turnover falls from R₁ − 29 to R₂: W45 | W46–W47 | W49 with a Black Friday turnover, W45 | W46–W49 without", () => {
    expect(comparable("2026-11-04", "2026-11-11", OCT8, "US")).toBe(false);
    expect(comparable("2026-11-11", "2026-11-18", OCT8, "US")).toBe(true);
    expect(comparable("2026-11-18", "2026-12-02", OCT8, "US")).toBe(true);
    expect(comparable("2026-11-18", "2026-12-02", WITH_BF, "US")).toBe(false);
    // Japan is never labelled, and its runs are compared as they are.
    expect(comparable("2026-11-04", "2026-11-11", OCT8, "JP")).toBe(true);
    expect(runLabel("2026-11-04", OCT8, "JP")).toBeNull();
  });

  it("labels each run as the board labels a reading of its 30 days, and a change across a turnover over both windows", () => {
    expect(runLabel("2026-11-04", OCT8, "US")).toBe("the run spans the market-wide turnover of 8 Oct");
    expect(runLabel("2026-11-11", OCT8, "US")).toBe("the run includes days within 5 weeks after the market-wide turnover of 8 Oct");
    // 2 Dec's 30 days open on 3 Nov, within 5 weeks of 8 Oct: still labelled. 16 Dec's open on 17 Nov: not.
    expect(runLabel("2026-12-02", OCT8, "US")).toBe("the run includes days within 5 weeks after the market-wide turnover of 8 Oct");
    expect(runLabel("2026-12-16", OCT8, "US")).toBeNull();
    expect(pairLabel("2026-11-04", "2026-11-11", OCT8)).toBe("the change spans the market-wide turnover of 8 Oct");
  });
});

/* ── A synthetic pilot ───────────────────────────────────────────────── */

const ASINS = (m: string) => Array.from({ length: 20 }, (_, i) => `B0${m}${String(i + 1).padStart(6, "0")}`);
const key = (market: BadgeMarket, date: string) => ({ market, date, isoWeek: isoWeek(date), slot: (new Date(`${date}T00:00:00Z`).getUTCDay() === 3 ? "wed" : "sat") as "wed" | "sat" });

function pilot(): ReportInput {
  const runs: RunRecord[] = [];
  const attempts: AttemptRow[] = [];
  const obs: ObsRecord[] = [];
  const add = (market: BadgeMarket, date: string, week: number, cap: number, answer: (asin: string, n: number) => FetchedPage, reads = 30) => {
    const k = key(market, date);
    runs.push({ ...startRow(k, "icn1"), written_at: `${date}T10:05:00Z` } as unknown as RunRecord);
    let requested = 0;
    let pagesOk = 0;
    let shown = 0;
    let stop: string | null = null;
    for (const [i, asin] of ASINS(market).slice(0, cap).entries()) {
      const seq = i + 1;
      attempts.push({ marketplace: market, run_date: date, iso_week: isoWeek(date), seq, asin, attempted_at: `${date}T10:05:${String(seq).padStart(2, "0")}Z` });
      requested++;
      const page = answer(asin, seq);
      const c = classifyResponse(page, market, asin);
      const okPage = c.page_state === "product" || c.page_state === "other_asin";
      obs.push({ ...obsRow(k, seq, { asin, recordRank: seq, latestRank: seq + 2, presence: 0.9, present: 27, reads, top10Days: Math.max(0, 12 - seq), windowTo: date, title: null }, `${date}T10:05:${String(seq).padStart(2, "0")}Z`, c) });
      if (okPage) pagesOk++;
      if (c.badge_state === "shown") shown++;
      if (!okPage) {
        stop = c.page_state;
        break;
      }
    }
    runs.push({
      ...endRow(k, "icn1", { status: stop ? "stopped" : "completed", stop_state: stop as never, reason: stop ? `${stop} on request ${requested}` : null, selected: cap, requested, pages_ok: pagesOk, badges_shown: shown, pilotWeek: week, cap, gate: { mode: "own_7_days", own7: { banked: 14, expected: 14, pass: true }, refusedToday: {} } }),
      written_at: `${date}T10:07:00Z`,
    } as unknown as RunRecord);
  };
  const badge = (text: string | null) => (asin: string) => fetched(productPage({ asin, badge: text == null ? null : `<span>${text}</span>` }), { asin });
  // W45: #1 1K+, others 500+. W46: #1 2K+ (across 8 Oct: not counted). W47: #1 3K+ (within a part: counted); request 4 meets a bot check.
  add("US", "2026-11-04", 1, 5, (asin, n) => badge(n === 1 ? "1K+ bought in past month" : n === 5 ? null : "500+ bought in past month")(asin));
  add("US", "2026-11-11", 2, 10, (asin, n) => badge(n === 1 ? "2K+ bought in past month" : "500+ bought in past month")(asin));
  add("US", "2026-11-18", 3, 20, (asin, n) => (n === 4 ? fetched(botCheckFixture("JP-face-2026-10-06-p1"), { status: 503, asin }) : badge(n === 1 ? "3K+ bought in past month" : "500+ bought in past month")(asin)));
  // Japan, from 13 reads.
  add("JP", "2026-11-04", 1, 5, (asin) => fetched(productPage({ market: "JP", asin, badge: "<span>過去1か月で2000点以上購入されました</span>" }), { market: "JP", asin }), 13);
  const kbRuns: MorningRun[] = [];
  for (const d of ["2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03", "2026-11-05", "2026-11-12", "2026-11-19"])
    for (const node of ["beauty", "beauty/face"]) {
      kbRuns.push({ capture_date: d, node, marketplace: "US", status: "ok", error: null, captured_at: `${d}T00:00:00Z` });
      kbRuns.push({ capture_date: d, node, marketplace: "JP", status: d === "2026-11-05" ? "error" : "ok", error: d === "2026-11-05" ? "bot_check p1" : null, captured_at: `${d}T00:00:00Z` });
    }
  return {
    generatedAt: new Date("2026-11-20T03:00:00Z"),
    control: { enabled: true, updated_at: "2026-10-30T00:00:00Z" },
    runs, attempts, obs, kbRuns,
    events: OCT8,
    titles: { "US|B0US000001": "medicube Zero Pore Pad", "US|B0US000002": "Filler product", "JP|B0JP000001": "メディキューブ ゼロ毛穴パッド" },
    attribute,
  };
}

describe("the report's facts", () => {
  const { facts, html } = buildBadgeReport(pilot());

  it("safety: one stop is one halt, however many events recorded it — grouped by its slot, the raw events kept as detail", () => {
    expect(facts.halts.map((h) => h.kind)).toEqual(["h2", "h2"]);
    expect(facts.haltGroups).toHaveLength(1);
    expect(facts.haltGroups[0]).toMatchObject({ cause: "stop", where: "US 2026-11-18, bot_check", resumed: false });
    expect(facts.haltGroups[0].events).toHaveLength(2);
    expect(html).toContain("<li><b>Safety.</b> 1 halt: 1 stop (US 2026-11-18, bot_check) (2 halt events in all, each under Halts).");
    expect(html).toContain("<h3>Halt events (detail)</h3>");
    // A missing morning and a refusal the morning after are their own causes.
    const p = pilot();
    p.kbRuns = p.kbRuns.filter((r) => !(r.marketplace === "US" && r.capture_date === "2026-11-12" && r.node === "beauty/face"));
    p.kbRuns = p.kbRuns.map((r) => (r.marketplace === "US" && r.capture_date === "2026-11-05" && r.node === "beauty" ? { ...r, status: "error", error: "bot_check p1" } : r));
    const r = buildBadgeReport(p);
    expect(r.facts.haltGroups.map((g) => [g.cause, g.where])).toEqual([
      ["refusal the morning after", "the morning after 2026-11-04"],
      ["missing morning", "2026-11-12, the morning after 2026-11-11"],
      ["stop", "US 2026-11-18, bot_check"],
    ]);
    expect(r.html).toContain("3 halts: 1 refusal the morning after (the morning after 2026-11-04), 1 missing morning (2026-11-12, the morning after 2026-11-11), 1 stop (US 2026-11-18, bot_check)");
  });

  it("safety: a slot whose end row another invocation wrote while its run was asking (h2 vi) is a stop, named by that end row — never 'its end row missing'", () => {
    const p = pilot();
    // US 11 Nov: the slot's only end row is a lost-claim close (stood down, 0 requested), though its 10 attempts were asked.
    p.runs = p.runs.map((r) =>
      r.phase === "end" && r.marketplace === "US" && r.run_date === "2026-11-11"
        ? { ...r, status: "stood_down", reason: "the claim could not be confirmed (its start row may exist); nothing was asked", selected: 0, requested: 0, pages_ok: 0, badges_shown: 0, pilot_week: null, week_cap: null, written_at: "2026-11-11T10:05:02Z" }
        : r,
    );
    const r = buildBadgeReport(p);
    const vi = r.facts.halts.filter((h) => h.part === "vi");
    expect(vi.map((h) => [h.slot?.run_date, h.at])).toEqual([["2026-11-11", "2026-11-11T10:05:10.000Z"]]);
    expect(r.facts.haltGroups.map((g) => [g.cause, g.where])).toContainEqual(["stop", "US 2026-11-11, its end row stood_down"]);
    expect(r.html).toContain("the US slot of 2026-11-11 holds 10 attempt rows, but its end row (stood_down) says 0 requested");
    // The slot asked: its answers stay in Separation and beside the badge, as with its own end row (final round 1 fixes).
    expect(r.facts.separation).toEqual(facts.separation);
    const beside = (h: string) => h.slice(h.indexOf("<h2>Track record and latest rank beside the badge</h2>"), h.indexOf("<h2>Parser check</h2>"));
    expect(beside(r.html)).toContain("<h3>US 2026-11-11");
    expect(beside(r.html)).toBe(beside(html));
    // And among Coverage's run days (final round 2).
    expect(r.facts.reach.US.runDays).toBe(facts.reach.US.runDays);
  });

  it("coverage: a run whose requests have no recorded answer and no end row still counts as a run day, and Separation says no answer was recorded, not that nothing was asked (final round 2)", () => {
    const p = pilot();
    p.obs = p.obs.filter((o) => o.marketplace !== "JP");
    p.runs = p.runs.filter((r) => !(r.marketplace === "JP" && r.phase === "end"));
    const r = buildBadgeReport(p);
    expect(r.facts.reach.JP).toMatchObject({ runDays: 1, weeks: 1, requested: 5 });
    expect(r.html).toContain("<p>No JP run has a recorded answer.</p>");
    expect(r.html).not.toContain("No JP run made a request.");
  });

  it("safety: the stop is a halt not yet resumed; the stopped run is listed with its answer as recorded (no page); the mornings after against the 7 days before", () => {
    expect(facts.stops.map((r) => [r.marketplace, r.run_date, r.stop_state])).toEqual([["US", "2026-11-18", "bot_check"]]);
    expect(facts.halts.length).toBeGreaterThan(0);
    expect(facts.halts.every((h) => !h.resumed)).toBe(true);
    expect(facts.attemptsWithoutObs).toEqual([]);
    const jp = facts.mornings.find((m) => m.day === "2026-11-04" && m.market === "JP")!;
    expect(jp).toMatchObject({ read: 2, skipped: 0, banked: 0, refused: 2, late: [], before: { days: 7, read: 14, banked: 14, refusedDays: 0 } });
    expect(facts.mornings.find((m) => m.day === "2026-11-04" && m.market === "US")).toMatchObject({ read: 2, skipped: 0, banked: 2, refused: 0, late: [] });
    expect(html).toMatch(/request 4 \(B0US000004\): bot_check \(status_marker\), HTTP 503 from www\.amazon\.com\/dp\/B0US000004, [0-9,]+ bytes, sha256 [0-9a-f]{12}…/);
  });

  it("reach and fill per market; Japan apart", () => {
    expect(facts.reach.US).toMatchObject({ runDays: 3, weeks: 3, requested: 5 + 10 + 4, stops: { bot_check: 1 } });
    expect(facts.reach.JP).toMatchObject({ runDays: 1, weeks: 1, requested: 5 });
    expect(facts.fill.US).toMatchObject({ pages: 18, shown: 17, absent: 1, unparsed: 0, notReached: 16 });
    expect(facts.fill.JP).toMatchObject({ pages: 5, shown: 5 });
  });

  it("stability: a change of bucket is counted within a part only — W45 → W46 spans 8 Oct and is shown under its label; W46 → W47 counts", () => {
    expect(facts.changes.map((c) => [c.asin, c.from, c.to, c.before, c.after, c.withinPart])).toEqual([
      ["B0US000001", "2026-11-04", "2026-11-11", 1_000, 2_000, false],
      ["B0US000001", "2026-11-11", "2026-11-18", 2_000, 3_000, true],
    ]);
    expect(facts.changes[0].label).toBe("the change spans the market-wide turnover of 8 Oct");
  });

  it("separation is per run, never pooled: #1–5 against #16–20, each cell a floor with its matched text (Japan's with 点)", () => {
    const w47 = facts.separation.find((x) => x.market === "US" && x.date === "2026-11-18")!;
    expect(w47.top).toEqual(['≥3,000 ("3K+ bought in past month")', '≥500 ("500+ bought in past month")', '≥500 ("500+ bought in past month")', "bot_check (HTTP 503)"]);
    expect(w47.bottom).toEqual([]);
    expect(facts.separation.find((x) => x.market === "US" && x.date === "2026-11-04")!.label).toBe("the run spans the market-wide turnover of 8 Oct");
    const jp = facts.separation.find((x) => x.market === "JP")!;
    expect(jp).toMatchObject({ label: null, reads: 13 });
    expect(jp.top[0]).toBe('≥2,000 ("過去1か月で2000点以上購入")');
  });

  it("the parser check re-reads every product page's row and agrees; no bucket outside the ladders", () => {
    expect(facts.parser.length).toBe(18 + 5);
    expect(facts.parser.every((p) => p.agrees)).toBe(true);
    expect(facts.unseenBuckets).toEqual([]);
  });

  it("prints floors with Amazon's text, the scope note, Japan's thin history, the K mark — and no revenue, no units, no external resource", () => {
    expect(html).toContain(badgeFloorText(1_000, "1K+ bought in past month").replace(/"/g, "&quot;"));
    expect(html).toContain("≥2,000 (&quot;過去1か月で2000点以上購入&quot;)");
    expect(html).toContain(BESIDE_SCOPE.replace(/'/g, "&#39;"));
    expect(html).toContain(jpThin(13));
    expect(html).toContain("K: medicube");
    expect(html).toContain(NO_REVENUE.replace(/'/g, "&#39;"));
    expect(html).toContain(MATCHED_TEXT_NOTE.replace(/'/g, "&#39;"));
    // Japan's scope note says what the figure is NOT ("never a count of units sold"); nothing else names units.
    expect(html.replaceAll("never a count of units sold", "")).not.toMatch(/units? sold|\bunits\b|revenue (?!floor)/i);
    // The one address in the report is the pilot's own name as it is sent (REQUEST_NOTE), text and never a link.
    expect(html.replaceAll(BADGE_USER_AGENT, "")).not.toMatch(/<(img|script|link|iframe)\b|src=|https?:\/\//i);
  });

  it("never sets a US and a Japanese figure in one table or one count: per listing, beside the badge, separation, and what the pilot found", () => {
    const section = (h2: string) => {
      const from = html.indexOf(h2);
      expect(from, h2).toBeGreaterThan(0);
      const to = html.indexOf("<h2>", from + 5);
      return html.slice(from, to < 0 ? undefined : to);
    };
    /** Each table, with the market its own heading names. */
    const tablesOf = (part: string) =>
      [...part.matchAll(/<h[23]>(US|JP)\b[^<]*<\/h[23]>(?:<p[^>]*>[^]*?<\/p>)?\s*(<table>[^]*?<\/table>)/g)].map((m) => ({ market: m[1], table: m[2] }));
    const pure = (part: string, want: number) => {
      const tables = tablesOf(part);
      expect(tables.length).toBeGreaterThanOrEqual(want);
      // Every table in the section sits under one market's heading.
      expect(tables.length).toBe((part.match(/<table>/g) ?? []).length);
      for (const t of tables) {
        if (t.market === "US") expect(t.table).not.toMatch(/点|過去/);
        else expect(t.table).not.toMatch(/bought/);
      }
      return tables;
    };
    pure(section("<h2>US: per listing</h2>"), 2);
    // The parser check: one table per market, each minimum a floor with its matched text — never a bare count.
    const parserCheck = section("<h2>Parser check</h2>");
    expect(pure(parserCheck, 2).map((t) => t.market)).toEqual(["US", "JP"]);
    expect(parserCheck).toContain("<h3>US: parser check</h3>");
    expect(parserCheck).toContain("<h3>JP: parser check</h3>");
    expect(parserCheck).not.toMatch(/shown \d/);
    expect(parserCheck).toContain("shown ≥2,000 (&quot;過去1か月で2000点以上購入&quot;)");
    pure(section("<h2>JP: per listing</h2>"), 1);
    const beside = pure(section("<h2>Track record and latest rank beside the badge</h2>"), 4);
    expect(beside.map((t) => t.market)).toEqual(["US", "US", "US", "JP"]);
    const found = section("<h2>What the pilot found</h2>");
    const sep = pure(found, 2);
    expect(sep.map((t) => t.market)).toEqual(["US", "JP"]);
    expect(found).toContain("<h3>US: separation</h3>");
    expect(found).toContain("<h3>JP: separation</h3>");
    // Japan's thin history is named wherever its rows are: per listing, beside the badge, separation.
    expect(section("<h2>JP: per listing</h2>")).toContain(jpThin(13));
    expect(section("<h2>Track record and latest rank beside the badge</h2>")).toContain(`<h3>JP 2026-11-04 — ${jpThin(13)}</h3>`);
    expect(found.slice(found.indexOf("<h3>JP: separation</h3>"))).toContain(jpThin(13));
    // Stability counts each market on its own.
    expect(found).toContain("US: 1 change of bucket within a part; 1 across a turnover, shown under its label and not counted; JP: 0 changes of bucket");
  });

  it("states the badge's scope without settling what Amazon has not said: per variation and all sellers as third parties report it; 'a broad estimate' for the US only; Japan's a rounded figure in 点, never units", () => {
    expect(BESIDE_SCOPE).toContain("third parties report it as per variation (child ASIN) and across all sellers, and Amazon does not say whether it covers the variation or its family");
    expect(BESIDE_SCOPE).not.toMatch(/broad estimate|, all sellers/);
    expect(MARKET_SCOPE.US).toContain("Amazon calls a broad estimate");
    expect(MARKET_SCOPE.JP).toBe(
      "Japan: Amazon Japan's own rounded figure, worded in 点 (items) bought or sold in the past month, the lowest value of its bucket, never a count of units sold; no Amazon word on how it is estimated was found.",
    );
    expect(MARKET_SCOPE.JP).not.toMatch(/broad estimate|counts items/);
    // The no-revenue note keeps the hedge: one variation's page, its scope not settled.
    expect(NO_REVENUE).toBe(
      "No revenue floor: the badge is Amazon's own rounded figure shown on one variation's page (Amazon does not say whether it covers that variation or its family; in the US, a figure Amazon calls a broad estimate), over an undefined month, and prices are not read.",
    );
    // "A broad estimate" appears only inside the US scope note and the no-revenue note (which says "in the US").
    const rest = html.replaceAll(MARKET_SCOPE.US.replace(/"/g, "&quot;"), "").replaceAll(NO_REVENUE.replace(/'/g, "&#39;"), "");
    expect(rest).not.toMatch(/broad estimate/);
    expect(NO_REVENUE).toContain("in the US, a figure Amazon calls a broad estimate");
    // Each market's per-listing note carries its own scope, and only its own.
    const jp = html.slice(html.indexOf("<h2>JP: per listing</h2>"), html.indexOf("<h2>Track record and latest rank beside the badge</h2>"));
    expect(jp).toContain(MARKET_SCOPE.JP.replace(/'/g, "&#39;"));
    expect(jp).not.toMatch(/broad estimate|bought in past month/);
    expect(html).toContain("A US figure and a Japanese figure are never compared: every table of badge figures, and every count of them, is per market.");
  });

  it("counts one product page as one ('of 1 product page')", () => {
    const p = pilot();
    const firstJp = p.obs.find((o) => o.marketplace === "JP")!;
    p.obs = p.obs.filter((o) => o.marketplace !== "JP" || o === firstJp);
    expect(buildBadgeReport(p).html).toContain("JP: of 1 product page, shown 1 (100%)");
  });

  it("Fill counts the listing's own pages: another variation's page is given apart, never counted as the listing's badge", () => {
    const p = pilot();
    const w46 = p.obs.find((o) => o.marketplace === "US" && o.run_date === "2026-11-11" && o.asin === "B0US000001")!;
    Object.assign(w46, { page_state: "other_asin", served_asin: "B0OTHERVAR", served_from: "buy_box", canonical_asin: "B0OTHERVAR" });
    const r = buildBadgeReport(p);
    expect(r.facts.fill.US).toMatchObject({ pages: 18, own: 17, otherAsin: 1, shown: 16, absent: 1, unparsed: 0 });
    expect(r.html).toContain("US: of 17 product pages of the listing's own variation (and 1 of another variation's, not counted), shown 16 (94%), absent 1 (6%), unparsed 0 (0%)");
  });

  it("says what the ≥ is: the lowest value of Amazon's bucket, a floor of Amazon's figure, not of purchases — per listing and in the parser check", () => {
    expect(FLOOR_NOTE).toBe('≥ is the lowest value of Amazon\'s bucket (its "+" or 以上), a floor of Amazon\'s figure, not of purchases.');
    const note = FLOOR_NOTE.replace(/'/g, "&#39;").replace(/"/g, "&quot;");
    for (const h2 of ["<h2>US: per listing</h2>", "<h2>JP: per listing</h2>", "<h2>Parser check</h2>"]) {
      const from = html.indexOf(h2);
      expect(html.slice(from, html.indexOf("</p>", from)), h2).toContain(note);
    }
  });

  it("an attempt row written whose confirmation was lost: 'no request made', apart from requests never recorded, and not counted in Reach", () => {
    const p = pilot();
    const date = "2026-11-11";
    const k = key("JP", date);
    const a1 = { marketplace: "JP", run_date: date, iso_week: isoWeek(date), seq: 1, asin: "B0JP000001", attempted_at: `${date}T10:30:01Z` };
    const a2 = { ...a1, seq: 2, asin: "B0JP000002", attempted_at: `${date}T10:30:08Z` };
    const product = classifyResponse(fetched(productPage({ market: "JP", asin: a1.asin }), { market: "JP", asin: a1.asin }), "JP", a1.asin);
    p.attempts = [...p.attempts, a1, a2];
    p.obs = [...p.obs, obsRow(k, 1, { asin: a1.asin, recordRank: 1, latestRank: 1, presence: 0.9, present: 27, reads: 13, top10Days: 3, windowTo: date, title: null }, a1.attempted_at, product) as unknown as ObsRecord];
    const reason = "attempt 2 (B0JP000002) could not be confirmed (its row may exist); no request was made: TimeoutError: The operation was aborted due to timeout";
    p.runs = [
      ...p.runs,
      { ...(startRow(k, null) as unknown as RunRecord), written_at: `${date}T10:30:00Z` },
      { ...(endRow(k, null, { status: "stopped", stop_state: "attempt_refused", reason, selected: 5, requested: 1, pages_ok: 1, pilotWeek: 1, cap: 5 }) as unknown as RunRecord), written_at: `${date}T10:30:30Z` },
    ];
    const r = buildBadgeReport(p);
    expect(r.facts.attemptsNotRequested.map((a) => [a.marketplace, a.seq])).toEqual([["JP", 2]]);
    expect(r.facts.attemptsWithoutObs).toEqual([]);
    expect(r.facts.reach.JP.requested).toBe(5 + 1);
    expect(r.facts.reach.JP.weeks).toBe(2);
    // An attempt row alone (its first request's confirmation lost): no request, so no week with a request in Reach.
    const alone = pilot();
    const k2 = key("JP", "2026-11-18");
    const b1 = { marketplace: "JP", run_date: "2026-11-18", iso_week: isoWeek("2026-11-18"), seq: 1, asin: "B0JP000001", attempted_at: "2026-11-18T10:30:01Z" };
    alone.attempts = [...alone.attempts, b1];
    alone.runs = [
      ...alone.runs,
      { ...(startRow(k2, null) as unknown as RunRecord), written_at: "2026-11-18T10:30:00Z" },
      { ...(endRow(k2, null, { status: "stopped", stop_state: "attempt_refused", reason: "attempt 1 (B0JP000001) could not be confirmed (its row may exist); no request was made: x", selected: 5, requested: 0, pilotWeek: 2, cap: 5 }) as unknown as RunRecord), written_at: "2026-11-18T10:30:20Z" },
    ];
    const ra = buildBadgeReport(alone);
    expect(ra.facts.attemptsNotRequested.map((a) => [a.run_date, a.seq])).toEqual([["2026-11-18", 1]]);
    expect(ra.facts.reach.JP).toMatchObject({ weeks: 1, requested: 5 });
    expect(ra.html).toContain("though the row counts toward the pilot's 4 weeks and the ramp's step; after its halt the cap never rises above that of the last week, up to its own, that made a request");
    expect(r.html).toContain("Attempt rows written, no request made");
    expect(r.html).not.toContain("Requests allowed and never recorded");
    expect(r.html).toContain("no request: attempt 2 (B0JP000002)'s row was written but never confirmed to the app, which made no request (see the reason)");
    expect(r.facts.halts.map((h) => h.text)).toContain("JP attempt 2 (B0JP000002) of 2026-11-11: its row was written but never confirmed to the app, which made no request");
  });

  it("a run that ended partial (the time budget ran out) is flagged for review — not a stop, not a halt", () => {
    const p = pilot();
    p.runs = p.runs.map((r) => (r.marketplace === "US" && r.run_date === "2026-11-11" && r.phase === "end" ? { ...r, status: "partial", reason: "time budget: 7 of 10 requested", selected: 10, requested: 7 } : r));
    p.obs = p.obs.filter((o) => !(o.marketplace === "US" && o.run_date === "2026-11-11" && o.seq > 7));
    p.attempts = p.attempts.filter((a) => !(a.marketplace === "US" && a.run_date === "2026-11-11" && a.seq > 7));
    const r = buildBadgeReport(p);
    expect(r.facts.partial).toEqual([{ marketplace: "US", run_date: "2026-11-11", selected: 10, requested: 7, started: "2026-11-11T10:05:00Z", first: "2026-11-11T10:05:01Z", last: "2026-11-11T10:05:07Z" }]);
    // The budget counts from the slot's start, not from slow answers; a partial run gates nothing, so the owner is told how to review first.
    expect(r.html).toContain("Runs that ended partial — the 180 s time budget, counted from the slot's start (the gates' and the selection's reads included), ran out.");
    expect(r.html).toContain("a partial run neither halts nor holds the ramp, and the next slot runs on its own at its week's cap (the ramp's next step, unless an earlier halt has frozen it). To review first, switch off outside the slot window.");
    expect(r.html).not.toMatch(/answers were slow|before the next switch-on/);
    expect(r.html).toContain("US 2026-11-11, 7 of 10 requested, the slot started at 2026-11-11T10:05:00Z, the first request at 2026-11-11T10:05:01Z and the last at 2026-11-11T10:05:07Z");
    expect(r.facts.haltGroups.map((g) => g.where)).toEqual(["US 2026-11-18, bot_check"]);
  });

  it("no page is kept, so none is linked or read: the report says what each answer's record holds, and the parser check works from the row alone", () => {
    expect(html).toContain(RECORD_NOTE.replace(/'/g, "&#39;"));
    expect(html).toContain(PARSER_NOTE.replace(/'/g, "&#39;"));
    // Who asks (owner decision, 27 Oct): the pilot's own name, and a refusal halts it as before.
    expect(html).toContain(REQUEST_NOTE.replace(/'/g, "&#39;"));
    expect(REQUEST_NOTE).toContain(`User-Agent ${BADGE_USER_AGENT},`);
    expect(REQUEST_NOTE).toContain("every refusal (a bot check, a WAF answer, HTTP 403, 429 or 503) stops the run and halts the pilot");
    expect(html).not.toMatch(/stored page|evidence|\.txt|<a\b/i);
    expect(facts.parser[0]).toEqual({
      asin: "B0US000001", market: "US", date: "2026-11-04",
      atRun: 'shown ≥1,000 ("1K+ bought in past month") (one_floor) · 1 in the block / 1 on the page · 0 unread',
      now: 'shown (one_floor) · the kept text re-reads ≥1,000 ("1K+ bought in past month")',
      agrees: true, why: [],
    });
    const jp = facts.parser.find((x) => x.market === "JP")!;
    expect(jp.now).toBe('shown (one_floor) · the kept text re-reads ≥2,000 ("過去1か月で2000点以上購入")');
    const absent = facts.parser.find((x) => x.date === "2026-11-04" && x.asin === "B0US000005")!;
    expect(absent).toMatchObject({ atRun: "absent (no_hit) · 0 in the block / 0 on the page · 0 unread", now: "absent (no_hit)", agrees: true });
  });

  it("the parser check disagrees, and says why, when today's rules read a row otherwise", () => {
    const p = pilot();
    const o = p.obs.find((x) => x.marketplace === "US" && x.run_date === "2026-11-04" && x.seq === 1)!;
    // A minimum the kept text does not give; a count today's rules read as unparsed; more hits in the block than on the page.
    expect(recheck({ ...o, badge_floor: 2_000 })).toMatchObject({ agrees: false, why: ["the kept text now reads ≥1,000"] });
    expect(recheck({ ...o, unread_hits: 1 })).toMatchObject({ agrees: false, why: ["the counts now give unparsed", "the counts now give the reason unread_text"] });
    expect(recheck({ ...o, region_hits: 2, page_hits: 1 }).why).toEqual(["more hits in the block than on the page"]);
    expect(recheck({ ...o, badge_text: "1K+ bought in past month, said Jane" })).toMatchObject({ agrees: false, why: ["today's pattern does not read the kept text whole"] });
    const absent = p.obs.find((x) => x.marketplace === "US" && x.run_date === "2026-11-04" && x.seq === 5)!;
    expect(recheck({ ...absent, badge_text: "1K+ bought in past month" }).why).toEqual(["a badge text or minimum kept with no shown badge"]);
    expect(recheck({ ...o, region_end: null })).toMatchObject({ agrees: false, why: ["the row holds no parse counts"] });
    // The report prints the disagreement with its reason.
    Object.assign(o, { badge_floor: 2_000 });
    const r = buildBadgeReport(p);
    expect(r.facts.parser.filter((x) => !x.agrees)).toHaveLength(1);
    expect(r.html).toContain("<b>no</b> — the kept text now reads ≥1,000");
  });

  it("an unfinished slot and a request never recorded are named, each with whether its own halt has been resumed (a list over the whole pilot, in the past tense)", () => {
    const p = pilot();
    p.runs = [...p.runs, { ...(startRow(key("JP", "2026-11-11"), null) as unknown as RunRecord), written_at: "2026-11-11T10:30:00Z" }];
    p.attempts = [...p.attempts, { marketplace: "JP", run_date: "2026-11-11", iso_week: "2026-W46", seq: 1, asin: "B0JP000001", attempted_at: "2026-11-11T10:30:01Z" }];
    const r = buildBadgeReport(p);
    expect(r.facts.unfinished.map((x) => [x.marketplace, x.run_date])).toEqual([["JP", "2026-11-11"]]);
    expect(r.facts.attemptsWithoutObs.map((a) => [a.marketplace, a.seq])).toEqual([["JP", 1]]);
    expect(r.html).toContain("Started and never ended (each halted the pilot until the switch was next changed after it; the Resumed column under Halts): JP 2026-11-11 — <b>not resumed</b>.");
    expect(r.html).toContain("Requests allowed and never recorded (each halted the pilot until the switch was next changed after it; the Resumed column under Halts): JP 2026-11-11 #1 (B0JP000001) — <b>not resumed</b>.");
    expect(r.html).not.toContain("each halts the pilot");
    expect(r.facts.inProgress).toEqual([]);
    // Switched on after both (a later slot's end row recorded it): each now reads as resumed, and nothing is pending.
    p.runs = [
      ...p.runs,
      { ...(startRow(key("US", "2026-11-21"), null) as unknown as RunRecord), written_at: "2026-11-21T10:05:00Z" },
      { ...(endRow(key("US", "2026-11-21"), null, { status: "stood_down", reason: "stopped this week", gate: { mode: "own_7_days", control: { enabled: true, updated_at: "2026-11-20T02:00:00Z" } } }) as unknown as RunRecord), written_at: "2026-11-21T10:05:05Z" },
    ];
    p.control = { enabled: true, updated_at: "2026-11-20T02:00:00Z" };
    p.generatedAt = new Date("2026-11-21T11:00:00Z");
    const r2 = buildBadgeReport(p);
    expect(r2.html).toContain("JP 2026-11-11 — resumed 2026-11-20T02:00:00.000Z.");
    expect(r2.html).toContain("JP 2026-11-11 #1 (B0JP000001) — resumed 2026-11-20T02:00:00.000Z.");
    expect(r2.facts.pendingHalts).toEqual([]);
    expect(r2.html).toContain("No halt event is newer than the switch's last change.");
  });

  it("the lede says how many halt events wait for the switch: any switch-on lifts all of them", () => {
    const { facts: f0, html: h0 } = buildBadgeReport(pilot());
    expect(f0.pendingHalts.map((h) => h.kind)).toEqual(["h2", "h2"]);
    expect(h0).toMatch(/<p class="warn">Halt events newer than the switch's last change: 2 \(newest: [^)]*the US run of 2026-11-18 stopped \(bot_check\), 2026-11-18T[0-9:.]+Z\)\. Switching on lifts all of them; review each under Halts first\.<\/p>/);
    // Each per-listing table says what a blank cell is.
    expect(h0).toContain("A blank cell: not requested that run (beyond its cap, after a stop, not selected that day, or not reached by a partial run); a request with no recorded answer is listed under Safety.");
    const off = pilot();
    off.control = null;
    expect(buildBadgeReport(off).html).toContain("The switch could not be read: every halt event below is taken as pending.");
  });

  it("switched off after a stop, the lede still warns: the switch-off lifted it, and the next switch-on resumes past it (final review round 1)", () => {
    const p = pilot();
    // The bot-check stop of 18 Nov, then a reflex switch-off on 19 Nov: nothing is newer than the switch's last change.
    p.control = { enabled: false, updated_at: "2026-11-19T01:00:00Z" };
    p.generatedAt = new Date("2026-11-19T02:00:00Z");
    const r = buildBadgeReport(p);
    expect(r.facts.pendingHalts).toEqual([]);
    expect(r.facts.offHeld.map((h) => h.kind)).toEqual(["h2", "h2"]);
    expect(r.html).not.toContain("No halt event is newer than the switch's last change.");
    expect(r.html).toMatch(
      /<p class="warn">The switch is off\. Halt events with no switch-on on record after them: 2 \(newest: [^)]*the US run of 2026-11-18 stopped \(bot_check\), 2026-11-18T[0-9:.]+Z\)\. A switch-off lifts a halt as any change does, so the next switch-on resumes the pilot past all of them; review each under Halts first\.<\/p>/,
    );
    // Switched on after it (a later slot's end row recorded it), then off again: nothing is held any more.
    p.runs = [
      ...p.runs,
      { ...(startRow(key("US", "2026-12-02"), null) as unknown as RunRecord), written_at: "2026-12-02T10:05:00Z" },
      { ...(endRow(key("US", "2026-12-02"), null, { status: "stood_down", reason: "today's 07:00 KST US beauty rows are missing", gate: { mode: "own_7_days", control: { enabled: true, updated_at: "2026-12-01T02:00:00Z" } } }) as unknown as RunRecord), written_at: "2026-12-02T10:05:05Z" },
    ];
    p.control = { enabled: false, updated_at: "2026-12-03T01:00:00Z" };
    p.generatedAt = new Date("2026-12-03T02:00:00Z");
    const r2 = buildBadgeReport(p);
    expect(r2.facts.offHeld).toEqual([]);
    expect(r2.html).toContain('<p class="note">No halt event is newer than the switch\'s last change.</p>');
    // Switched on, nothing changes: the pending events alone are counted.
    const on = pilot();
    expect(buildBadgeReport(on).facts.offHeld).toEqual([]);
  });

  it("the mornings table counts the lists read, a 'skipped:' row apart (it asked nothing), and marks a list whose first row came after 09:00 KST", () => {
    const p = pilot();
    // The morning after 11 Nov: the 07:20 run's pause guard skipped two US category lists; Facial skin care came from a rerun at 12:00 KST.
    p.kbRuns = [
      ...p.kbRuns.map((r) => (r.marketplace === "US" && r.capture_date === "2026-11-12" && r.node === "beauty/face" ? { ...r, captured_at: "2026-11-12T03:00:00Z" } : r)),
      ...["beauty/face-moisturisers", "beauty/face-treatments"].map((node) => ({ capture_date: "2026-11-12", node, marketplace: "US", status: "error", error: "skipped: the 07:00 KST run banked 43 of 70 Western lane-days over the last 7 days, under 90%", captured_at: "2026-11-11T22:20:40Z" })),
    ];
    const r = buildBadgeReport(p);
    expect(r.facts.mornings.find((m) => m.day === "2026-11-11" && m.market === "US")).toMatchObject({ read: 2, skipped: 2, banked: 2, refused: 0, late: ["beauty/face"] });
    expect(r.html).toContain("Next morning: lists read");
    expect(r.html).toContain("<td><b>beauty/face</b></td>");
    // The late row is still a missing morning: the halt stands at 09:00 KST.
    expect(r.facts.haltGroups.map((g) => [g.cause, g.where])).toContainEqual(["missing morning", "2026-11-12, the morning after 2026-11-11"]);
    expect(r.facts.halts.find((h) => h.kind === "h3")!.text).toContain("the beauty/face row came only after 09:00 KST, which does not lift the halt)");
  });

  it("a report made while a slot is running lists it as in progress — not as a halt, not as a request never recorded", () => {
    const p = pilot();
    p.generatedAt = new Date("2026-11-18T10:05:40Z");
    // The W47 US run, as it stood 40 s in: its start row, 3 requests, 2 answered, no end row yet.
    p.runs = p.runs.filter((r) => !(r.marketplace === "US" && r.run_date === "2026-11-18" && r.phase === "end"));
    p.attempts = p.attempts.filter((a) => !(a.marketplace === "US" && a.run_date === "2026-11-18" && a.seq > 3));
    p.obs = p.obs.filter((o) => !(o.marketplace === "US" && o.run_date === "2026-11-18" && o.seq > 2));
    const r = buildBadgeReport(p);
    expect(r.facts.inProgress).toEqual([{ marketplace: "US", run_date: "2026-11-18", written_at: "2026-11-18T10:05:00Z", attempts: 3, answered: 2 }]);
    expect(r.facts.unfinished).toEqual([]);
    expect(r.facts.attemptsWithoutObs).toEqual([]);
    expect(r.facts.halts.filter((h) => h.date === "2026-11-18")).toEqual([]);
    expect(r.html).toContain("In progress as this report was made");
    expect(r.html).not.toContain("Requests allowed and never recorded");
    // Seven minutes later the same rows are a halt: the slot started and never finished.
    const late = buildBadgeReport({ ...p, generatedAt: new Date("2026-11-18T10:12:00Z") });
    expect(late.facts.inProgress).toEqual([]);
    expect(late.facts.unfinished.map((x) => [x.marketplace, x.run_date])).toEqual([["US", "2026-11-18"]]);
    expect(late.facts.attemptsWithoutObs.map((a) => a.seq)).toEqual([3]);
  });

  it("resume times come from the switch as each slot recorded it; a switch-off after a halt is never read as a resume", () => {
    // The stop of 18 Nov, then the switch turned OFF on 19 Nov (the report's own read).
    const off = pilot();
    off.control = { enabled: false, updated_at: "2026-11-19T01:00:00Z" };
    const r1 = buildBadgeReport(off);
    const stop = r1.facts.halts.find((h) => h.text.startsWith("the US run of 2026-11-18 stopped"))!;
    expect(stop).toMatchObject({ resumed: false, resumedAt: null, offSince: "2026-11-19T01:00:00.000Z" });
    // A stop keeps its own ISO week stopped: the next switch-on resumes from a later week, never the stop's.
    expect(r1.html).toContain("the switch was changed after it and is off (2026-11-19T01:00:00.000Z); the next switch-on resumes the pilot, from the ISO week after the stop's at the earliest");
    expect(r1.html).not.toMatch(/yes — the switch was changed/);
    expect(r1.html).toContain("The switch is <b>off</b>, last changed 2026-11-19T01:00:00Z");
    // Switched on again on 20 Nov, as a later slot's end row recorded it: that is the resume, though the switch is off now.
    const on = pilot();
    on.control = { enabled: false, updated_at: "2026-11-22T00:00:00Z" };
    on.runs = [
      ...on.runs,
      { ...(startRow(key("JP", "2026-11-21"), null) as unknown as RunRecord), written_at: "2026-11-21T10:30:00Z" },
      {
        ...(endRow(key("JP", "2026-11-21"), null, { status: "stood_down", reason: "stopped this week", gate: { mode: "own_7_days", control: { enabled: true, updated_at: "2026-11-20T02:00:00Z" } } }) as unknown as RunRecord),
        written_at: "2026-11-21T10:30:05Z",
      },
    ];
    const r2 = buildBadgeReport(on);
    expect(r2.facts.switchStamps).toEqual([
      { at: "2026-11-20T02:00:00.000Z", enabled: true },
      { at: "2026-11-22T00:00:00.000Z", enabled: false },
    ]);
    expect(r2.facts.halts.find((h) => h.text.startsWith("the US run of 2026-11-18 stopped"))).toMatchObject({ resumed: true, resumedAt: "2026-11-20T02:00:00.000Z", offSince: null });
    expect(r2.html).toContain("yes — the switch was changed (on) at 2026-11-20T02:00:00.000Z; the rest of the stop's ISO week stays stopped");
    expect(r2.html).not.toContain("Only the switch's latest stamp is stored");
  });
});

describe("bucket changes are one variation's: another variation served is never compared, and always says so", () => {
  it("product ≥1,000, then another variation's ≥3,000 for the same request: no change counted, the other variation noted", () => {
    const p = pilot();
    const w46 = p.obs.find((o) => o.marketplace === "US" && o.run_date === "2026-11-11" && o.asin === "B0US000001")!;
    Object.assign(w46, { page_state: "other_asin", served_asin: "B0OTHERVAR", served_from: "buy_box", canonical_asin: "B0OTHERVAR", badge_state: "shown", badge_floor: 3_000, badge_text: "3K+ bought in past month" });
    const w47 = p.obs.find((o) => o.marketplace === "US" && o.run_date === "2026-11-18" && o.asin === "B0US000001")!;
    Object.assign(w47, { badge_floor: 3_000, badge_text: "3K+ bought in past month" });
    const r = buildBadgeReport(p);
    // W45 → W47 is the listing's own page both times (1K → 3K), across 8 Oct: shown, not counted. W46 is never compared.
    expect(r.facts.changes.map((c) => [c.asin, c.from, c.to, c.before, c.after, c.withinPart])).toEqual([["B0US000001", "2026-11-04", "2026-11-18", 1_000, 3_000, false]]);
    expect(r.facts.otherVariation).toEqual([{ market: "US", asin: "B0US000001", date: "2026-11-11", served: "B0OTHERVAR", cell: 'another variation (B0OTHERVAR): ≥3,000 ("3K+ bought in past month")' }]);
    expect(r.html).toContain("Another variation served; not compared: B0US000001 on 2026-11-11");
    expect(r.html).toContain("US: 0 changes of bucket within a part; 1 across a turnover, shown under its label and not counted; 1 run that served another variation, not compared");
    // Separation's cell says whose floor it is.
    expect(r.facts.separation.find((x) => x.market === "US" && x.date === "2026-11-11")!.top[0]).toBe('another variation (B0OTHERVAR): ≥3,000 ("3K+ bought in past month")');
  });
});

describe("the stops table names what stopped the run, from its record alone (no page is kept)", () => {
  const stopRow = (market: BadgeMarket, date: string, stop_state: string, reason: string, requested: number, extra: Record<string, unknown> = {}) => [
    { ...(startRow(key(market, date), null) as unknown as RunRecord), written_at: `${date}T10:05:00Z` },
    {
      ...(endRow(key(market, date), null, { status: "stopped", stop_state: stop_state as never, reason, selected: 5, requested, pages_ok: Math.max(0, requested - 1), pilotWeek: 1, cap: 5 }) as unknown as RunRecord),
      written_at: `${date}T10:06:00Z`,
      ...extra,
    },
  ];
  const stopsTable = (html: string) => html.slice(html.indexOf("<h3>Stops</h3>"), html.indexOf("<h2>Coverage</h2>"));

  it("a refused attempt made no request", () => {
    const p = pilot();
    p.runs = [...p.runs, ...stopRow("JP", "2026-11-11", "attempt_refused", "attempt 1 (B0JP000001) refused: kb_badge: switched off", 0)];
    const t = stopsTable(buildBadgeReport(p).html);
    expect(t).toContain("no request (the database refused the attempt; see the reason)");
  });

  it("an observation that could not be written: named as never written — never the previous request's record", () => {
    const p = pilot();
    const date = "2026-11-11";
    const k = key("JP", date);
    const sel = (asin: string, seq: number) => ({ asin, recordRank: seq, latestRank: seq, presence: 0.9, present: 27, reads: 13, top10Days: 3, windowTo: date, title: null });
    const a1 = { marketplace: "JP", run_date: date, iso_week: isoWeek(date), seq: 1, asin: "B0JP000001", attempted_at: `${date}T10:30:01Z` };
    const a2 = { ...a1, seq: 2, asin: "B0JP000002", attempted_at: `${date}T10:30:08Z` };
    const product = classifyResponse(fetched(productPage({ market: "JP", asin: a1.asin }), { market: "JP", asin: a1.asin }), "JP", a1.asin);
    p.attempts = [...p.attempts, a1, a2];
    p.obs = [...p.obs, obsRow(k, 1, sel(a1.asin, 1), a1.attempted_at, product) as unknown as ObsRecord];
    p.runs = [...p.runs, ...stopRow("JP", date, "store_write", "the observation of request 2 (B0JP000002, bot_check) could not be written: timeout", 2)];
    const t = stopsTable(buildBadgeReport(p).html);
    expect(t).toContain("request 2 (B0JP000002): its observation was never written, so nothing of its answer is on record (see the reason)");
    expect(t).not.toContain("request 1 (B0JP000001)");
  });

  it("the stopping answer, as its row records it: state and reason code, status, address, the body's length and hash — no page, no text of it", () => {
    const o = { page_state: "http_refusal", reason_code: "refusal_status", http_status: 503, final_host: "www.amazon.co.jp", final_path: "/dp/B0JP000003", body_length: 2_345, body_sha256: "0123456789abcdef".repeat(4) };
    expect(recordLine(o)).toBe("http_refusal (refusal_status), HTTP 503 from www.amazon.co.jp/dp/B0JP000003, 2,345 bytes, sha256 0123456789ab…");
    expect(recordLine({ ...o, page_state: "timeout", reason_code: "no_response", http_status: null, final_host: null, final_path: null, body_length: null, body_sha256: null })).toBe("timeout (no_response), no status, no body read");
    expect(recordLine({ ...o, page_state: "redirect", reason_code: "redirect", http_status: 301, body_length: null, body_sha256: null })).toBe("redirect (redirect), HTTP 301 from www.amazon.co.jp/dp/B0JP000003, no body read");
  });
});
