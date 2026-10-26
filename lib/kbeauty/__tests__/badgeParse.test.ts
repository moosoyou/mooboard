import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import {
  badgeRegion,
  BADGE_LADDERS,
  bucketSeen,
  classifyResponse,
  evidenceDocument,
  keptBody,
  normalizeText,
  parseBadge,
  REGION_CAP,
  stripScripts,
  TRIMMED_MARK,
  trimProductPage,
  type BadgeMarket,
} from "../badge";
import { ASIN, BOT_CHECK_FIXTURES, botCheckFixture, fetched, JP_ASIN, productPage, type PageOpts } from "./badgeFixtures";

/**
 * B1–B3, B5 — the badge's patterns, the product block, and the trimmed
 * evidence (badge.ts; build spec §4.2–4.5). Synthetic pages written from the
 * public descriptions of a product page; no live page was ever requested.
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

/** Every product page shape the tests build, for B5. */
function fixtures(): { name: string; html: string; market: BadgeMarket; asin: string }[] {
  const out: { name: string; html: string; market: BadgeMarket; asin: string }[] = [];
  const add = (name: string, o: PageOpts) => out.push({ name, html: productPage(o), market: o.market ?? "US", asin: o.market === "JP" ? JP_ASIN : ASIN });
  add("US shown", {});
  add("US shown, carousel, reviews", { carousel: true, reviews: true });
  add("US absent, carousel", { badge: null, carousel: true });
  add("US unparsed, no anchor", { badge: null, ratings: false });
  add("US two different", { badge2: line("2K+ bought in past month") });
  add("US script marker", { scriptMarker: true });
  add("US canonical only", { buyBox: null });
  add("US canonical differs", { canonical: "B0CANONIC1" });
  add("US another variation", { buyBox: "B0OTHERVAR" });
  add("US capped block", { priceId: null, filler: 70_000, carousel: true });
  add("US block cut at reviews", { priceId: null, badge: null, reviews: true });
  add("US block cut at a reviewer's name, no price marker", { priceId: null, extraBlock: `<div class="a-section"><span class="a-profile-name">Jane Q. Reviewer</span><span>Top review from the United States</span></div>` });
  add("US star link to #customerReviews in the block", { extraBlock: `<a id="acrCustomerReviewLink" href="#customerReviews">32,392 ratings</a>` });
  add("US other locale", { extraBlock: line("comprados el mes pasado") });
  for (const id of ["corePrice_desktop", "corePrice_feature_div", "apex_desktop"]) add(`US ends at ${id}`, { priceId: id, carousel: true });
  add("JP shown", { market: "JP" });
  add("JP 万", { market: "JP", badge: line("過去1か月で2万点以上購入されました"), carousel: true, reviews: true });
  add("JP absent", { market: "JP", badge: null });
  return out;
}

const B5_FIELDS = ["page_state", "served_asin", "served_from", "canonical_asin", "badge_state", "badge_text", "badge_floor", "region_hits"] as const;

describe("probe P-D — a block with no price marker ends at a reviewer's name, never keeps it", () => {
  // Review round 2: productTitle, the buy-box ASIN, the ratings anchor, no price marker, then a review's profile name.
  const html = `<html><head><title>T</title><link rel="canonical" href="https://www.amazon.com/dp/B0ASIN0001"></head><body>
<input type="hidden" id="ASIN" value="B0ASIN0001">
<span id="productTitle">Snail Mucin</span>
<div id="averageCustomerReviews">4.5</div>
<div class="a-section"><span class="a-profile-name">Jane Q. Reviewer</span><span>Top review from the United States</span></div>
</body></html>`;
  const page = fetched(html, { asin: "B0ASIN0001" });

  it("reads the page as the product, its verdict unparsed — never absent past review markup", () => {
    expect(badgeRegion(html)?.how).toBe("reviews");
    expect(classifyResponse(page, "US", "B0ASIN0001")).toMatchObject({ page_state: "product", badge_state: "unparsed", region_hits: 0 });
  });

  it("keeps no reviewer's name in the trimmed page or the evidence document", () => {
    const c = classifyResponse(page, "US", "B0ASIN0001");
    expect(trimProductPage(html)).not.toContain("Jane Q. Reviewer");
    expect(evidenceDocument(page, c)).not.toContain("Jane Q. Reviewer");
    expect(evidenceDocument(page, c)).not.toContain("a-profile-name");
  });

  it("a badge before the name is still read; the star summary's own #customerReviews link does not end the block", () => {
    const withBadge = html.replace('<div class="a-section">', `<div><span>1K+ bought in past month</span></div><div class="a-section">`);
    expect(parseBadge(withBadge, "US", "B0ASIN0001")).toMatchObject({ badge_state: "shown", badge_floor: 1000 });
    const link = productPage({ extraBlock: `<a id="acrCustomerReviewLink" href="#customerReviews">32,392 ratings</a>`, badge: null, badge2: `<span>2K+ bought in past month</span>` });
    expect(badgeRegion(link)?.how).toBe("price");
    expect(parseBadge(link, "US", ASIN)).toMatchObject({ badge_state: "shown", badge_floor: 2000 });
  });
});

describe("B5 — the trimmed evidence re-parses to the same answer", () => {
  it("agrees with the whole page on every field but page_hits and the diagnostic marker, on every fixture", () => {
    for (const f of fixtures()) {
      const whole = parseBadge(f.html, f.market, f.asin);
      const trimmed = trimProductPage(f.html);
      const again = parseBadge(trimmed, f.market, f.asin);
      for (const k of B5_FIELDS) expect(again[k], `${f.name}: ${k}`).toEqual(whole[k]);
      expect(trimmed.startsWith(TRIMMED_MARK), f.name).toBe(true);
      // Trimming a trimmed page changes nothing it reads.
      const twice = parseBadge(trimProductPage(trimmed), f.market, f.asin);
      for (const k of B5_FIELDS) expect(twice[k], `${f.name} (trimmed twice): ${k}`).toEqual(whole[k]);
    }
  });

  it("keeps no review markup and no reviewer's name, and is far smaller than the page", () => {
    for (const f of fixtures()) {
      const trimmed = trimProductPage(f.html);
      // No review markup (the star summary's own link to #customerReviews is not a review, and holds nothing personal).
      expect(trimmed, f.name).not.toMatch(/\bid\s*=\s*["']customerReviews["']|cm-cr|a-profile-name|data-hook\s*=\s*["']review|review-text/);
      expect(trimmed, f.name).not.toContain("Jane Q. Reviewer");
      expect(trimmed, f.name).not.toMatch(/<script/i);
    }
    // Everything outside the block is cut to the title, the canonical link, the ASIN input and the context around each badge-like text.
    const page = productPage({ carousel: true, reviews: true }).replace("</body>", `<div id="footer">${"<p>footer</p>".repeat(10_000)}</div></body>`);
    expect(page.length).toBeGreaterThan(100_000);
    expect(trimProductPage(page).length).toBeLessThan(10_000);
    // A block with no price marker is cut at 60,000 characters.
    const big = productPage({ extraBlock: `<div>${"x".repeat(200_000)}</div>`, priceId: "apex_desktop" });
    expect(trimProductPage(big).length).toBeLessThan(REGION_CAP + 5_000);
  });

  it("stores a 3xx as its status line and headers, with no Set-Cookie and no body", () => {
    const page = fetched(undefined, { status: 301, headers: { location: "/Some-Slug/dp/B0TESTUS01?ref=x", server: "Server" } });
    const doc = evidenceDocument(page, classifyResponse(page, "US", ASIN));
    expect(doc).toContain("status: 301");
    expect(doc).toContain("location: /Some-Slug/dp/B0TESTUS01?ref=x");
    expect(doc).not.toMatch(/set-cookie/i);
    // badgeFetch drops Set-Cookie before it reaches the evidence; a header map that still had one is filtered here too.
    const leaky = fetched(undefined, { status: 302, headers: { location: "/x", "set-cookie": "session-id=1" } });
    expect(evidenceDocument(leaky, classifyResponse(leaky, "US", ASIN))).not.toMatch(/set-cookie|session-id/i);
  });

  it("never keeps a review or a reviewer's name from a non-product answer either: a page with a product title is trimmed, any other is cut before review markup", () => {
    const PRIVATE = /customerReviews|cm-cr|a-profile-name|data-hook="review|Jane Q\. Reviewer/;
    // Probe P5: a product page with no ASIN input and no canonical link — a short page ("no served ASIN").
    const short = fetched(productPage({ buyBox: null, canonical: null, reviews: true }));
    const cs = classifyResponse(short, "US", ASIN);
    expect(cs).toMatchObject({ page_state: "short_page", detail: "short page (no served ASIN, HTTP 200)" });
    expect(short.body).toMatch(PRIVATE);
    const ds = evidenceDocument(short, cs);
    expect(ds).not.toMatch(PRIVATE);
    expect(ds).toContain(TRIMMED_MARK);
    expect(ds).toContain("what came back: short page (no served ASIN, HTTP 200)");
    expect(ds).toContain("Snail Mucin");
    // The same page with a script mentioning validateCaptcha: a bot check, trimmed, its marker kept in context (as text).
    const bot = fetched(productPage({ buyBox: null, canonical: null, reviews: true, scriptMarker: true }));
    const cb = classifyResponse(bot, "US", ASIN);
    expect(cb).toMatchObject({ page_state: "bot_check", bot_marker: "validateCaptcha" });
    const db = evidenceDocument(bot, cb);
    expect(db).not.toMatch(PRIVATE);
    expect(db).toContain(TRIMMED_MARK);
    expect(db).toContain("bot-check marker: validateCaptcha");
    expect(db).toMatch(/the bot-check marker in context, characters \d+–\d+:\n[^]*\/errors\/validateCaptcha/);
    expect(db).not.toMatch(/<script/i);
    // Each holds one product title only (the kept block's), so nothing in the context can stand in for it.
    expect([...db.matchAll(/id="productTitle"/g)]).toHaveLength(1);
    // A page with no product title at all (a layout the parser does not know) is kept up to its first review markup.
    const untitled = fetched(productPage({ title: false, reviews: true }), { status: 200 });
    const cu = classifyResponse(untitled, "US", ASIN);
    expect(cu.page_state).toBe("short_page");
    const du = evidenceDocument(untitled, cu);
    expect(du).not.toMatch(PRIVATE);
    expect(du).toMatch(/<!-- mooboard: cut before review markup \(\d+ characters left out\) -->$/);
    expect(du).toContain('<form id="addToCart"');
    // The same on a non-2xx (a 500 page that carried reviews).
    const err = fetched(productPage({ title: false, reviews: true }), { status: 500 });
    expect(evidenceDocument(err, classifyResponse(err, "US", ASIN))).not.toMatch(PRIVATE);
  });

  it("keeps every other non-product answer whole, under a comment naming the request and the status", () => {
    for (const name of BOT_CHECK_FIXTURES) {
      const body = botCheckFixture(name);
      const page = fetched(body, { status: 503 });
      const c = classifyResponse(page, "US", ASIN);
      expect(c.page_state).toBe("bot_check");
      const doc = evidenceDocument(page, c);
      expect(doc.endsWith(body)).toBe(true);
      expect(doc).toContain("status: 503");
    }
  });

  it("re-parses the repo's banked best-seller pages as no product page at all (no title): never a badge", () => {
    const dir = path.resolve(__dirname, "../fixtures/amazon");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html.gz") && !x.includes("trimmed"))) {
      const html = gunzipSync(fs.readFileSync(path.join(dir, f))).toString("utf8");
      expect(parseBadge(html, "US", ASIN).page_state, f).toMatch(/short_page|bot_check/);
    }
  });
});

describe("final round 2 — the context windows end at the first review markup of any kind, never inside a review", () => {
  // One review of about 4,000 characters, "bought" in its middle, under a reviews section with no id="customerReviews",
  // after a description long enough that no window reaches it from the carousel's (the windows never merge).
  const filler = (tag: string) => `${tag} My skin was dry and flaky through the winter and nothing seemed to help with it at all. `.repeat(22);
  const body = `${filler("Before:")}PRIVATE-REVIEW-SENTENCE I bought this after a friend's advice. ${filler("After:")}`;
  const reviews = (anchor: string) =>
    `<div id="customer-reviews_feature_div">${anchor}<div id="cm-cr-dp-review-list"><div data-hook="review"><span class="a-profile-name">Jane Q. Reviewer</span><div data-hook="review-collapsed"><span>${body}</span></div></div></div></div>`;
  const description = `<div id="productDescription_feature_div">${"<p>A gentle essence with snail secretion filtrate for daily hydration and repair. </p>".repeat(800)}</div>`;
  const page = (anchor: string, head = "") =>
    productPage({ carousel: true }).replace("</head>", `${head}</head>`).replace("</body>", `${description}${reviews(anchor)}\n</body>`);
  const ANCHORS = { "id=customerReviews": `<div id="customerReviews"></div>`, "name=customerReviews only": `<a name="customerReviews"></a>`, "no anchor": "" };

  it("keeps no word of the review, whatever anchor the reviews section carries, and still keeps the carousel's context", () => {
    expect(body.length).toBeGreaterThan(3_000);
    for (const [name, anchor] of Object.entries(ANCHORS)) {
      const html = page(anchor);
      const p = fetched(html);
      const c = classifyResponse(p, "US", ASIN);
      expect(c.page_state, name).toBe("product");
      const doc = evidenceDocument(p, c);
      expect(doc, name).not.toContain("PRIVATE-REVIEW-SENTENCE");
      expect(doc, name).not.toContain("friend's advice");
      expect(doc, name).not.toContain("Jane Q. Reviewer");
      expect(doc, name).toContain("2K+ bought in past month");
      // B5 holds on it.
      const whole = parseBadge(html, "US", ASIN);
      const again = parseBadge(trimProductPage(html), "US", ASIN);
      for (const k of B5_FIELDS) expect(again[k], `${name}: ${k}`).toEqual(whole[k]);
    }
  });

  it("a stylesheet or a script naming review markup does not end the windows: only markup does", () => {
    const head = `<style>.a-profile-name{font-weight:700}#cm-cr-dp-review-list{margin:0}</style><script>window.crList = "cm-cr-dp-review-list"; window.hook = 'data-hook="review"';</script>`;
    const doc = trimProductPage(page("", head));
    expect(doc).toContain("2K+ bought in past month");
    expect(doc).not.toContain("PRIVATE-REVIEW-SENTENCE");
  });

  it("a window that starts inside a script keeps none of the script's text", () => {
    // The carousel's window starts inside a long script that ends just before it; the block's window ends long before.
    const html = productPage({ carousel: true }).replace(
      `<div id="sp_detail"`,
      `<script>var state = {"pad": "${"x".repeat(5_000)}", "note": "SCRIPT-ONLY-TEXT"};</script><div id="sp_detail"`,
    );
    const doc = trimProductPage(html);
    expect(doc).toContain("2K+ bought in past month");
    expect(doc).not.toContain("SCRIPT-ONLY-TEXT");
    expect(doc).not.toMatch(/<script|"pad"/i);
  });
});

describe("final round 3 — a context window opens at badge-like text only, never at a customer's \"bought\"", () => {
  // A long description, so no window from the block or the carousel reaches what follows it.
  const description = `<div id="productDescription_feature_div">${"<p>A gentle essence with snail secretion filtrate for daily hydration and repair. </p>".repeat(80)}</div>`;
  const after = (html: string) => productPage({ carousel: true }).replace("</body>", `${description}${html}\n</body>`);
  const SHAPES: Record<string, string> = {
    // A customer's video card (probe a).
    "video card": `<div id="vse-cards-vw-dp"><div class="vse-video-title">Customer Review: I bought this</div><span class="vse-creator">PRIVATE-CREATOR-NAME</span></div>`,
    // A Q&A answer with its byline (probe b).
    "Q&A answer": `<div id="ask-btf_feature_div"><div class="a-section askTeaserQuestions"><span>Answer: I bought this for my mom and she loves it</span><span class="a-color-tertiary">By PRIVATE-CREATOR-NAME on March 3, 2023</span></div></div>`,
    // The same prose with no marker at all.
    "bare prose": `<div><span>I bought this for my mom and she loves it</span><span>By PRIVATE-CREATOR-NAME on March 3, 2023</span></div>`,
    // Upper-case review markup.
    "upper-case review": `<DIV DATA-HOOK="REVIEW"><SPAN CLASS="A-PROFILE-NAME">PRIVATE-CREATOR-NAME</SPAN> I bought this, 2K+ bought it too</DIV>`,
    // A script left open, holding a customer's text.
    "unclosed script": `<script>var a = 1; <div>2K+ bought in past month, PRIVATE-CREATOR-NAME</div>`,
  };

  it("keeps no name, still keeps the carousel's context, and B5 holds", () => {
    for (const [name, shape] of Object.entries(SHAPES)) {
      const html = after(shape);
      const p = fetched(html);
      const c = classifyResponse(p, "US", ASIN);
      expect(c.page_state, name).toBe("product");
      const doc = evidenceDocument(p, c);
      expect(doc, name).not.toContain("PRIVATE-CREATOR-NAME");
      expect(doc, name).not.toContain("for my mom");
      expect(doc, name).toContain("2K+ bought in past month");
      const whole = parseBadge(html, "US", ASIN);
      const again = parseBadge(trimProductPage(html), "US", ASIN);
      for (const k of B5_FIELDS) expect(again[k], `${name}: ${k}`).toEqual(whole[k]);
    }
  });

  it("opens a window at every shape of the badge's text, US and Japan", () => {
    for (const text of [
      `<span class="a-text-bold">1K+&nbsp;bought</span>&nbsp;in&nbsp;past month`,
      `<span>2K</span><span>+</span> <span>bought</span> in past month`,
      "5K&#43; bought in past&#x20;month",
      "10K+ bought in past week",
    ]) {
      const doc = trimProductPage(after(`<div id="quickView"><span>${text}</span></div>`));
      expect(doc, text).toContain(text);
    }
    const jpPage = productPage({ market: "JP", carousel: true }).replace("</body>", `${description}<div id="quickView"><span>過去1か月で50点以上購入されました</span></div>\n</body>`);
    expect(trimProductPage(jpPage)).toContain("過去1か月で50点以上購入されました");
  });

  it("a window touching a video card or a Q&A block is left out whole; any other non-product body is cut before one", () => {
    const near = productPage({ carousel: true }).replace("</body>", `${SHAPES["video card"]}\n</body>`);
    const doc = trimProductPage(near);
    expect(doc).toContain("left out (review markup)");
    expect(doc).not.toContain("PRIVATE-CREATOR-NAME");
    const untitled = fetched(`<html><body><p>Sorry</p>${SHAPES["Q&A answer"]}</body></html>`, { status: 500 });
    const du = evidenceDocument(untitled, classifyResponse(untitled, "US", ASIN));
    expect(du).not.toContain("PRIVATE-CREATOR-NAME");
    expect(du).toContain("<p>Sorry</p>");
  });
});

describe("final round 4 — the kept copy of a block with no price marker stops before a video card or a Q&A block", () => {
  // Probes noPriceVideo / noPriceQA / regionCapQA: productTitle and a badge, no price marker, 8K of padding, then a video card or a Q&A answer, reviews 70K later.
  const head = `<html><head><title>T</title><link rel="canonical" href="https://www.amazon.com/X/dp/${ASIN}"></head><body><input type="hidden" id="ASIN" name="ASIN" value="${ASIN}">`;
  const block = `<span id="productTitle">Prod</span><div id="averageCustomerReviews"><a href="#customerReviews">4.5</a></div><span>2K+ bought in past month</span>`;
  const pad = (n: number) => `<p>${"x".repeat(n)}</p>`;
  const SHAPES: Record<string, string> = {
    "video card": `<div id="vse-related-videos"><span class="vse-creator">PRIVATE-CREATOR-NAME</span></div>`,
    "video cards": `<div id="vse-cards-vw-dp"><div class="vse-video-title">My honest take</div><span class="vse-creator">PRIVATE-CREATOR-NAME</span></div>`,
    "Q&A answer": `<div id="ask-btf_feature_div"><span>By PRIVATE-CREATOR-NAME on March 3, 2023</span></div>`,
    "Q&A teaser": `<div class="a-section askTeaserQuestions"><span>Answer: great</span><span>By PRIVATE-CREATOR-NAME on March 3, 2023</span></div>`,
    "upper-case review hook": `<DIV DATA-HOOK="REVIEW"><SPAN>PRIVATE-CREATOR-NAME</SPAN></DIV>`,
  };

  it("keeps no name in the trimmed page, keptBody or the evidence document; the verdict is unchanged and B5 holds", () => {
    for (const [name, shape] of Object.entries(SHAPES)) {
      for (const tail of [pad(3_000), pad(70_000)]) {
        const html = `${head}${block}${pad(8_000)}${shape}${tail}<div id="customerReviews"></div></body></html>`;
        const whole = parseBadge(html, "US", ASIN);
        expect(whole, name).toMatchObject({ page_state: "product", badge_state: "shown", badge_floor: 2000 });
        const trimmed = trimProductPage(html);
        expect(trimmed, name).not.toContain("PRIVATE-CREATOR-NAME");
        expect(trimmed, name).toMatch(/product block's copy cut before a video card, a Q&A block or review markup \(\d+ characters left out\)/);
        expect(trimmed, name).toContain("2K+ bought in past month");
        expect(keptBody(html), name).not.toContain("PRIVATE-CREATOR-NAME");
        const p = fetched(html);
        expect(evidenceDocument(p, classifyResponse(p, "US", ASIN)), name).not.toContain("PRIVATE-CREATOR-NAME");
        const again = parseBadge(trimmed, "US", ASIN);
        for (const k of B5_FIELDS) expect(again[k], `${name}: ${k}`).toEqual(whole[k]);
        expect(again.region?.end, name).toBe(whole.region?.end);
        const twice = parseBadge(trimProductPage(trimmed), "US", ASIN);
        for (const k of B5_FIELDS) expect(twice[k], `${name} (trimmed twice): ${k}`).toEqual(whole[k]);
      }
    }
  });

  it("a block with a price marker is kept whole, and the star summary's #customerReviews link never cuts it", () => {
    const html = productPage({ extraBlock: `<a id="acrCustomerReviewLink" href="#customerReviews">32,392 ratings</a>`, carousel: true });
    expect(trimProductPage(html)).not.toContain("product block's copy cut");
  });

  it("a script the block's end cuts in half keeps none of its code", () => {
    expect(stripScripts(`<p>a</p><script>var secret = "PAGE-CODE"; <div>`)).not.toContain("PAGE-CODE");
    expect(stripScripts(`<p>a</p><STYLE>.x{}`)).toBe("<p>a</p> ");
    expect(stripScripts(stripScripts(`<p>a</p><script>x</script><p>b</p>`))).toBe(stripScripts(`<p>a</p><script>x</script><p>b</p>`));
  });

  it("opens a window at a full-width, small or superscript plus, and at 点 and 以上 split by a tag", () => {
    const description = `<div id="productDescription_feature_div">${"<p>A gentle essence for daily hydration and repair. </p>".repeat(80)}</div>`;
    for (const text of ["3K\uFF0B bought in past month", "3K&#65291; bought in past month", "3K&#xFF0B; bought in past month", "3K\uFE62 bought in past month"]) {
      const html = productPage({ carousel: true }).replace("</body>", `${description}<div id="quickView"><span>${text}</span></div>\n</body>`);
      expect(trimProductPage(html), text).toContain(text);
    }
    const jpText = "過去1か月で50点<span>以上</span>購入されました";
    const jpPage = productPage({ market: "JP", carousel: true }).replace("</body>", `${description}<div id="quickView"><span>${jpText}</span></div>\n</body>`);
    expect(trimProductPage(jpPage)).toContain(jpText);
  });
});
