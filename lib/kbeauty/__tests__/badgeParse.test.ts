import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import {
  answerFacts,
  badgeRegion,
  BADGE_LADDERS,
  badgeVerdict,
  bucketSeen,
  classifyResponse,
  normalizeText,
  parseBadge,
  productTitleText,
  REGION_CAP,
  rereadBadgeText,
  stripScripts,
  TITLE_MAX,
  type BadgeMarket,
} from "../badge";
import { ASIN, fetched, JP_ASIN, PRIVATE_TEXT, privatePages, productPage, type PageOpts } from "./badgeFixtures";

/**
 * B1–B3 — the badge's patterns, the product block, and the record kept of a
 * product page (badge.ts; build spec §4.2–4.4). §4.5's evidence copy is gone:
 * no page text is kept (the record's own tests are below and in
 * badgeRecord.test.ts). Synthetic pages written from the public descriptions
 * of a product page; no live page was ever requested.
 */

const us = (badge: string | null, o: PageOpts = {}) => parseBadge(productPage({ badge, ...o }), "US", o.asin ?? ASIN);
const jp = (badge: string | null, o: PageOpts = {}) => parseBadge(productPage({ market: "JP", badge, ...o }), "JP", o.asin ?? JP_ASIN);
const line = (text: string) => `<div id="socialProofingAsinFaceout_feature_div"><span>${text}</span></div>`;

describe("B1 — the US pattern: the minimum Amazon's text gives", () => {
  it.each([
    ["50+ bought in past month", 50],
    ["900+ bought in past month", 900],
    ["1K+ bought in past month", 1_000],
    ["9K+ bought in past month", 9_000],
    ["10K+ bought in past month", 10_000],
    ["100K+ bought in past month", 100_000],
    ["1,000+ bought in past month", 1_000],
    ["1k+ bought in past month", 1_000],
    ["1M+ bought in past month", 1_000_000],
  ])("%s → %d", (text, floor) => {
    const p = us(line(text));
    expect(p).toMatchObject({ page_state: "product", badge_state: "shown", badge_floor: floor, badge_text: text, region_hits: 1 });
  });

  it("reads the text split across spans and joined by &nbsp;, and 'in the past month'", () => {
    expect(us(line(`<span class="a-text-bold">1K+&nbsp;bought</span>&nbsp;in&nbsp;past month`))).toMatchObject({ badge_state: "shown", badge_floor: 1_000 });
    expect(us(line(`<span>2K</span><span>+</span> <span>bought</span> in past month`))).toMatchObject({ badge_state: "shown", badge_floor: 2_000 });
    expect(us(line("300+ bought in the past month"))).toMatchObject({ badge_state: "shown", badge_floor: 300, badge_text: "300+ bought in the past month" });
    // Entities, decimal and hex.
    expect(us(line("5K&#43; bought in past&#x20;month"))).toMatchObject({ badge_state: "shown", badge_floor: 5_000 });
  });

  it("never guesses: text the pattern does not read exactly is unparsed, never a number and never absent", () => {
    for (const text of ["Bought in past month: 1K+", "1K bought in past month", "many bought in last month", "1.5+ bought in past month"]) {
      const p = us(line(text));
      expect(p.badge_state, text).toBe("unparsed");
      expect(p.badge_floor).toBeNull();
    }
  });
});

describe("B2 — the Japanese pattern", () => {
  it.each([
    ["過去1か月で2000点以上購入されました", 2_000],
    ["過去1ヶ月で2000点以上購入されました", 2_000],
    ["過去1ヵ月で2000点以上購入されました", 2_000],
    ["過去１か月で２０００点以上購入されました", 2_000],
    ["過去1か月で2万点以上購入されました", 20_000],
    ["過去1か月で10点以上購入されました", 10],
    ["過去1か月で300点以上お買い上げ", 300],
    ["過去1か月で1,000点以上購入されました", 1_000],
    ["過去 1 か月 で 50 点以上 購入されました", 50],
  ])("%s → %d", (text, floor) => {
    expect(jp(line(text))).toMatchObject({ page_state: "product", badge_state: "shown", badge_floor: floor, region_hits: 1 });
  });

  it("uses plain digits and 万, never K; an unread variant is unparsed", () => {
    expect(jp(line("過去1か月で2K点以上購入されました")).badge_state).toBe("unparsed");
    expect(jp(line("過去1か月で多数購入されました")).badge_state).toBe("unparsed");
  });

  it("never reads Japan's text on a US page, nor the US text on a Japanese one: unparsed", () => {
    expect(us(line("過去1か月で2000点以上購入されました")).badge_state).toBe("unparsed");
    expect(jp(line("1K+ bought in past month")).badge_state).toBe("unparsed");
  });
});

describe("B3 — the product block, never the whole page", () => {
  it("does not count a carousel hit after the price block (it is recorded as a page hit only)", () => {
    const p = us(line("1K+ bought in past month"), { carousel: true });
    expect(p).toMatchObject({ badge_state: "shown", badge_floor: 1_000, region_hits: 1, page_hits: 3 });
    const none = us(null, { carousel: true });
    expect(none).toMatchObject({ badge_state: "absent", region_hits: 0, page_hits: 2 });
  });

  it("two equal hits → shown; two different → unparsed", () => {
    expect(us(line("1K+ bought in past month"), { badge2: line("1K+ bought in past month") })).toMatchObject({ badge_state: "shown", badge_floor: 1_000, region_hits: 2 });
    expect(us(line("1K+ bought in past month"), { badge2: line("2K+ bought in past month") })).toMatchObject({ badge_state: "unparsed", badge_floor: null, region_hits: 2 });
  });

  it("no hit with the ratings anchor → absent; without it → unparsed (missing is not low)", () => {
    expect(us(null)).toMatchObject({ badge_state: "absent", badge_floor: null, badge_text: null, region_hits: 0 });
    expect(us(null, { ratings: false })).toMatchObject({ badge_state: "unparsed", region_hits: 0 });
  });

  it("a period other than the month in the block → unparsed, never absent (an archived page prints \"10K+ bought in past week\" in its quick view)", () => {
    for (const t of ["10K+ bought in past week", "500+ bought in the last week", "1K+ bought in past 30 days", "50+ bought in past 7 day"]) {
      expect(us(null, { extraBlock: line(t) }), t).toMatchObject({ badge_state: "unparsed", badge_floor: null, region_hits: 0 });
      // Beside a month's badge it is still a text the pattern does not read: unparsed, not shown.
      expect(us(line("1K+ bought in past month"), { extraBlock: line(t) }), t).toMatchObject({ badge_state: "unparsed", badge_floor: null, region_hits: 1 });
    }
    // The month's own wording is unchanged: shown, its minimum read.
    expect(us(line("1K+ bought in past month"))).toMatchObject({ badge_state: "shown", badge_floor: 1_000 });
    expect(us(line("1K+ bought in the past month"))).toMatchObject({ badge_state: "shown", badge_floor: 1_000 });
  });

  it("another locale's badge text in the block → unparsed", () => {
    for (const t of ["Más de 1000 comprados el mes pasado", "Über 1000 im letzten Monat gekauft", "plus de 1000 achetés au cours du mois dernier", "1000+ gekocht in de afgelopen maand"]) {
      expect(us(line(t)).badge_state, t).toBe("unparsed");
      expect(us(null, { extraBlock: line(t) }).badge_state, t).toBe("unparsed");
    }
  });

  it("ends the block at each price-block marker, else 60,000 characters on; never in the reviews", () => {
    for (const id of ["corePriceDisplay_desktop_feature_div", "corePrice_desktop", "corePrice_feature_div", "apex_desktop"]) {
      const html = productPage({ priceId: id, carousel: true });
      const r = badgeRegion(html)!;
      expect(r.how, id).toBe("price");
      expect(html.slice(r.end)).toContain(`id="${id}"`);
      expect(parseBadge(html, "US", ASIN)).toMatchObject({ badge_state: "shown", region_hits: 1 });
    }
    const capped = productPage({ priceId: null, filler: 70_000 });
    const r = badgeRegion(capped)!;
    expect(r).toMatchObject({ how: "cap" });
    expect(r.end - r.start).toBe(REGION_CAP);
    // No price block and reviews before the cap: the block stops at the review markup, and with no hit it is unparsed, never absent.
    const toReviews = productPage({ priceId: null, badge: null, reviews: true });
    expect(badgeRegion(toReviews)!.how).toBe("reviews");
    expect(parseBadge(toReviews, "US", ASIN).badge_state).toBe("unparsed");
  });

  it("text normalisation: scripts and styles out, tags to spaces, entities decoded, NFKC, whitespace collapsed", () => {
    expect(normalizeText(`<p>a<script>var b = "1K+ bought in past month";</script>c&amp;d&nbsp;&#x41;</p><style>x{}</style>　ＡＢ１`)).toBe("a c&d A AB1");
  });
});

describe("served ASIN and the verdict's variation", () => {
  it("reads the buy-box input first (id, else name), the canonical link only without it, and records the canonical ASIN", () => {
    expect(us(null, { buyBoxBy: "name" })).toMatchObject({ served_asin: ASIN, served_from: "buy_box", canonical_asin: ASIN });
    expect(us(line("1K+ bought in past month"), { buyBox: null })).toMatchObject({ page_state: "product", served_from: "canonical", badge_state: "unparsed" });
    expect(us(line("1K+ bought in past month"), { canonical: "B0CANONIC1" })).toMatchObject({ page_state: "product", served_from: "buy_box", canonical_asin: "B0CANONIC1", badge_state: "unparsed" });
    expect(us(line("1K+ bought in past month"), { canonical: null })).toMatchObject({ badge_state: "shown", canonical_asin: null });
  });
});

describe("buckets", () => {
  it("flags a minimum outside Amazon's observed ladders (it is stored as read)", () => {
    expect(BADGE_LADDERS.US.slice(0, 3)).toEqual([50, 100, 200]);
    expect(bucketSeen("US", 1_000)).toBe(true);
    expect(bucketSeen("US", 1_500)).toBe(false);
    expect(bucketSeen("JP", 10)).toBe(true);
    expect(bucketSeen("JP", 20_000)).toBe(true);
    expect(bucketSeen("JP", 1_100)).toBe(false);
  });
});

/** Every product page shape the tests build. */
function fixtures(): { name: string; html: string; market: BadgeMarket; asin: string }[] {
  const out: { name: string; html: string; market: BadgeMarket; asin: string }[] = [];
  const add = (name: string, o: PageOpts) => out.push({ name, html: productPage(o), market: o.market ?? "US", asin: o.market === "JP" ? JP_ASIN : ASIN });
  add("US shown", {});
  add("US shown, carousel, reviews", { carousel: true, reviews: true });
  add("US absent, carousel", { badge: null, carousel: true });
  add("US unparsed, no anchor", { badge: null, ratings: false });
  add("US two different", { badge2: line("2K+ bought in past month") });
  add("US a week's badge beside the month's", { badge2: line("10K+ bought in past week") });
  add("US not a whole number", { badge: line("1.5+ bought in past month") });
  add("US script marker", { scriptMarker: true });
  add("US canonical only", { buyBox: null });
  add("US canonical differs", { canonical: "B0CANONIC1" });
  add("US another variation", { buyBox: "B0OTHERVAR" });
  add("US capped block", { priceId: null, filler: 70_000, carousel: true });
  add("US block cut at reviews", { priceId: null, badge: null, reviews: true });
  add("US block cut at a reviewer's name, no price marker", { priceId: null, extraBlock: `<div class="a-section"><span class="a-profile-name">Jane Q. Reviewer</span><span>Top review from the United States</span></div>` });
  add("US star link to #customerReviews in the block", { extraBlock: `<a id="acrCustomerReviewLink" href="#customerReviews">32,392 ratings</a>` });
  add("US other locale", { extraBlock: line("comprados el mes pasado") });
  add("US 100K+", { badge: line("100K+ bought in past month") });
  add("US 1,000+", { badge: line("1,000+ bought in the past month") });
  for (const id of ["corePrice_desktop", "corePrice_feature_div", "apex_desktop"]) add(`US ends at ${id}`, { priceId: id, carousel: true });
  add("JP shown", { market: "JP" });
  add("JP 万", { market: "JP", badge: line("過去1か月で2万点以上購入されました"), carousel: true, reviews: true });
  add("JP full-width digits", { market: "JP", badge: line("過去１か月で２０００点以上購入されました") });
  add("JP spaced, お買い上げ", { market: "JP", badge: line("過去 1 か月 で 50 点以上 お買い上げ") });
  add("JP absent", { market: "JP", badge: null });
  return out;
}

describe("probe P-D — a block with no price marker ends at a reviewer's name", () => {
  // Review round 2: productTitle, the buy-box ASIN, the ratings anchor, no price marker, then a review's profile name.
  const html = `<html><head><title>T</title><link rel="canonical" href="https://www.amazon.com/dp/B0ASIN0001"></head><body>
<input type="hidden" id="ASIN" value="B0ASIN0001">
<span id="productTitle">Snail Mucin</span>
<div id="averageCustomerReviews">4.5</div>
<div class="a-section"><span class="a-profile-name">Jane Q. Reviewer</span><span>Top review from the United States</span></div>
</body></html>`;
  const page = fetched(html, { asin: "B0ASIN0001" });

  it("reads the page as the product, its verdict unparsed — never absent past review markup — and records no name", () => {
    expect(badgeRegion(html)?.how).toBe("reviews");
    const c = classifyResponse(page, "US", "B0ASIN0001");
    expect(c).toMatchObject({ page_state: "product", badge_state: "unparsed", reason_code: "cut_at_reviews", region_hits: 0, region_end: "reviews", page_title: "Snail Mucin", badge_text: null });
    expect(JSON.stringify(c)).not.toContain("Jane Q. Reviewer");
  });

  it("a badge before the name is still read; the star summary's own #customerReviews link does not end the block", () => {
    const withBadge = html.replace('<div class="a-section">', `<div><span>1K+ bought in past month</span></div><div class="a-section">`);
    expect(parseBadge(withBadge, "US", "B0ASIN0001")).toMatchObject({ badge_state: "shown", badge_floor: 1000 });
    const link = productPage({ extraBlock: `<a id="acrCustomerReviewLink" href="#customerReviews">32,392 ratings</a>`, badge: null, badge2: `<span>2K+ bought in past month</span>` });
    expect(badgeRegion(link)?.how).toBe("price");
    expect(parseBadge(link, "US", ASIN)).toMatchObject({ badge_state: "shown", badge_floor: 2000 });
  });

  it("re-parses the repo's banked best-seller pages as no product page at all (no title): never a badge", () => {
    const dir = path.resolve(__dirname, "../fixtures/amazon");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html.gz") && !x.includes("trimmed"))) {
      const html = gunzipSync(fs.readFileSync(path.join(dir, f))).toString("utf8");
      expect(parseBadge(html, "US", ASIN).page_state, f).toMatch(/short_page|bot_check/);
    }
  });

  it("a script the block's end cuts in half is read as code to the end, never as text", () => {
    expect(stripScripts(`<p>a</p><script>var secret = "PAGE-CODE"; <div>`)).not.toContain("PAGE-CODE");
    expect(stripScripts(`<p>a</p><STYLE>.x{}`)).toBe("<p>a</p> ");
    expect(stripScripts(stripScripts(`<p>a</p><script>x</script><p>b</p>`))).toBe(stripScripts(`<p>a</p><script>x</script><p>b</p>`));
  });
});

describe("no page text is kept: what a product page's record holds", () => {
  it("the verdict and its reason come from the counts alone: badgeVerdict over the parse's own counts gives the parse's verdict, on every fixture", () => {
    const reasons = new Set<string>();
    for (const f of fixtures()) {
      const p = parseBadge(f.html, f.market, f.asin);
      expect(p.page_state, f.name).toMatch(/^(product|other_asin)$/);
      reasons.add(p.reason_code);
      const floors = p.reason_code === "one_floor" ? "one" : p.reason_code === "floors_differ" ? "differ" : p.reason_code === "not_whole" ? "not_whole" : null;
      const v = badgeVerdict({ ...p, other_locale: p.other_locale!, unread_hits: p.unread_hits!, region_hits: p.region_hits!, ratings_anchor: p.ratings_anchor!, region_end: p.region_end!, floors });
      expect(v, f.name).toEqual({ badge_state: p.badge_state, reason: p.reason_code });
    }
    // The fixtures reach every branch of the verdict.
    expect([...reasons].sort()).toEqual(["canonical_differs", "canonical_only", "cut_at_reviews", "floors_differ", "no_hit", "no_ratings_anchor", "not_whole", "one_floor", "other_locale", "unread_text"]);
  });

  it("a shown badge keeps the strict match only, and today's pattern reads it whole to the same minimum; no other verdict keeps any badge text", () => {
    for (const f of fixtures()) {
      const p = parseBadge(f.html, f.market, f.asin);
      if (p.badge_state === "shown") {
        expect(rereadBadgeText(p.badge_text!, f.market), f.name).toBe(p.badge_floor);
        // The badge's own words, start to end: nothing before the number, nothing after "month" or the verb.
        expect(p.badge_text, f.name).toMatch(f.market === "US" ? /^[0-9][0-9,.]*[KkM]?\+ bought in (the )?past month$/ : /^過去 ?1 ?か ?月 ?で? ?[0-9][0-9,]* ?万? ?点以上 ?(購入|お買い上げ|売れ)$/);
      } else {
        expect(p.badge_text, f.name).toBeNull();
        expect(p.badge_floor, f.name).toBeNull();
      }
    }
    expect(rereadBadgeText("過去1か月で2万点以上購入", "JP")).toBe(20_000);
    expect(rereadBadgeText("1K+ bought in past month", "US")).toBe(1_000);
    // Anything but the whole match is not read: a longer string, a shorter one, another market's.
    expect(rereadBadgeText("Jane: 1K+ bought in past month", "US")).toBeNull();
    expect(rereadBadgeText("1K+ bought in past month!", "US")).toBeNull();
    expect(rereadBadgeText("1K+ bought in past month", "JP")).toBeNull();
  });

  it("a review-like text is never kept: badge-like words beside the badge make it unparsed, and the matched string is then not stored", () => {
    const review = `<div class="a-section"><span>PRIVATE-REVIEWER said: 500+ bought in past week, I bought it too</span></div>`;
    const p = parseBadge(productPage({ extraBlock: review }), "US", ASIN);
    expect(p).toMatchObject({ badge_state: "unparsed", reason_code: "unread_text", badge_text: null, badge_floor: null, region_hits: 1, unread_hits: 1 });
    // A strict hit inside a review below the block: not the block's, never stored, and with no badge in the block the verdict is absent.
    const below = productPage({ badge: null, reviews: true }).replace("I bought this in past month", "PRIVATE-REVIEW 2K+ bought in past month");
    const q = parseBadge(below, "US", ASIN);
    expect(q).toMatchObject({ badge_state: "absent", badge_text: null, region_hits: 0, page_hits: 1 });
    expect(JSON.stringify(q)).not.toMatch(/PRIVATE-|Jane/);
  });

  it("the product title: the text right after the productTitle tag, up to the next tag, normalised, at most 400 characters", () => {
    expect(productTitleText(productPage())).toBe("Test Brand Snail Mucin 96% Power Repairing Essence");
    expect(productTitleText(`<span id="productTitle"> Snail &amp; Ceramide&nbsp;Cream ＡＢ </span>`)).toBe("Snail & Ceramide Cream AB");
    // Only the text node: an element inside the title (or after it) is never read into it.
    expect(productTitleText(`<span id="productTitle">Cream<span class="a-profile-name">PRIVATE-NAME</span></span>`)).toBe("Cream");
    expect(productTitleText(`<span id="productTitle"><span>nested</span></span>`)).toBeNull();
    expect(productTitleText(`<span id="productTitle">   </span>`)).toBeNull();
    expect(productTitleText("<p>no title</p>")).toBeNull();
    const long = productTitleText(`<span id="productTitle">${"가".repeat(1_000)}</span>`)!;
    expect(Array.from(long)).toHaveLength(TITLE_MAX);
  });

  it("an answer's address and body are kept as host, path, length and sha256 only", () => {
    const html = productPage();
    const c = classifyResponse(fetched(html), "US", ASIN);
    expect(c).toMatchObject({ final_host: "www.amazon.com", final_path: `/dp/${ASIN}`, body_length: Buffer.byteLength(html, "utf8") });
    expect(c.body_sha256).toBe(createHash("sha256").update(html, "utf8").digest("hex"));
    // badgeFetch's own count of the bytes as received is taken as given.
    expect(answerFacts(fetched(html, { bodyBytes: 12, bodySha256: "a".repeat(64) }))).toMatchObject({ body_length: 12, body_sha256: "a".repeat(64) });
    // A 3xx's body is never read; no response has no address.
    expect(answerFacts(fetched(undefined, { status: 301, headers: { location: "/x" } }))).toEqual({ final_host: "www.amazon.com", final_path: `/dp/${ASIN}`, body_length: null, body_sha256: null });
    expect(answerFacts({ requestUrl: `https://www.amazon.com/dp/${ASIN}`, failed: "timeout" })).toEqual({ final_host: null, final_path: null, body_length: null, body_sha256: null });
    // An address the database would not take (a query cannot reach it: only host and path are read) is not kept at all.
    expect(answerFacts(fetched("x", { url: "https://www.amazon.com/dp/A|B?q=PRIVATE" }))).toMatchObject({ final_host: null, final_path: null, body_length: 1 });
  });

  it("every private page shape of four review rounds: the parse is unchanged, and nothing it returns holds a person's words or name", () => {
    for (const f of privatePages()) {
      const p = classifyResponse(fetched(f.html), "US", ASIN);
      expect(p.page_state, f.name).toBe("product");
      if (f.shown != null) expect(p, f.name).toMatchObject({ badge_state: "shown", badge_floor: f.shown });
      else expect(p.badge_state, f.name).toBe("unparsed");
      expect(JSON.stringify(p), f.name).not.toMatch(PRIVATE_TEXT);
    }
  });
});
