import fs from "node:fs";
import path from "node:path";
import type { BadgeMarket, FetchedPage } from "../badge";

/**
 * Synthetic Amazon product pages for the badge pilot's tests — written from
 * the public descriptions of the page (the badge under the stars and above
 * the price block; the buy-box ASIN input; the canonical link), never from a
 * live page: no agent requests one. The repo's banked bot-check pages
 * (fixtures/amazon/botcheck-*.html) are Amazon's real interstitials.
 */

export interface PageOpts {
  market?: BadgeMarket;
  asin?: string;
  /** The buy-box input's ASIN; null leaves the input out. Default: `asin`. */
  buyBox?: string | null;
  /** How the input names itself: id="ASIN" (default) or name="ASIN" only. */
  buyBoxBy?: "id" | "name";
  /** The canonical link's ASIN; null leaves the link out. Default: `asin`. */
  canonical?: string | null;
  /** False leaves out the product title (a short page). */
  title?: boolean;
  /** The badge's markup inside the product block; null for none. */
  badge?: string | null;
  /** A second badge-like line inside the block. */
  badge2?: string | null;
  /** False leaves out the ratings anchor. */
  ratings?: boolean;
  /** The price block's id that ends the product block; null leaves it out. */
  priceId?: string | null;
  /** A carousel after the price block, its cards carrying other ASINs' badges. */
  carousel?: boolean;
  /** A script inside the block mentioning validateCaptcha (a product page all the same). */
  scriptMarker?: boolean;
  /** A reviews section at the foot of the page, with a reviewer's name. */
  reviews?: boolean;
  /** Characters of filler inside the block, before the price block. */
  filler?: number;
  /** Raw markup added inside the block. */
  extraBlock?: string;
}

export const ASIN = "B0TESTUS01";
export const JP_ASIN = "B0TESTJP01";

const BADGE_US = `<div id="socialProofingAsinFaceout_feature_div"><span class="a-size-small a-color-secondary"><span class="a-text-bold">1K+ bought</span> in past month</span></div>`;
const BADGE_JP = `<div id="socialProofingAsinFaceout_feature_div"><span class="a-size-small">過去1か月で2000点以上購入されました</span></div>`;

export function productPage(o: PageOpts = {}): string {
  const market = o.market ?? "US";
  const asin = o.asin ?? (market === "US" ? ASIN : JP_ASIN);
  const domain = market === "US" ? "amazon.com" : "amazon.co.jp";
  const buyBox = o.buyBox === undefined ? asin : o.buyBox;
  const canonical = o.canonical === undefined ? asin : o.canonical;
  const badge = o.badge === undefined ? (market === "US" ? BADGE_US : BADGE_JP) : o.badge;
  const priceId = o.priceId === undefined ? "corePriceDisplay_desktop_feature_div" : o.priceId;
  const stars =
    market === "US"
      ? `<span class="a-icon-alt">4.6 out of 5 stars</span> <span id="acrCustomerReviewText" class="a-size-base">32,392 ratings</span>`
      : `<span class="a-icon-alt">5つ星のうち4.5</span> <span id="acrCustomerReviewText">2,662個の評価</span>`;
  const ratings = o.ratings === false ? `<div id="ratingsPlaceholder"></div>` : `<div id="averageCustomerReviews_feature_div"><div id="averageCustomerReviews">${stars}</div></div>`;
  const carouselCard = (n: number, text: string) =>
    `<li class="a-carousel-card"><div data-asin="B0OTHER00${n}"><span class="a-size-small">${text}</span></div></li>`;
  const carousel = o.carousel
    ? `<div id="sp_detail" class="a-carousel"><ol>${
        market === "US"
          ? carouselCard(1, "2K+ bought in past month") + carouselCard(2, "50+ bought in past month")
          : carouselCard(1, "過去1か月で300点以上購入されました")
      }</ol></div>`
    : "";
  const reviews = o.reviews
    ? `<div id="customerReviews" class="a-section"><div id="cm-cr-dp-review-list"><div data-hook="review"><span class="a-profile-name">Jane Q. Reviewer</span><span data-hook="review-body">I bought this in past month and loved it.</span></div></div></div>`
    : "";
  return [
    "<!doctype html><html lang=\"en-us\"><head><meta charset=\"utf-8\">",
    `<title>Amazon.${market === "US" ? "com" : "co.jp"}: Test Product</title>`,
    canonical == null ? "" : `<link rel="canonical" href="https://www.${domain}/Test-Product-Name/dp/${canonical}" />`,
    `<script>window.ue_t0 = 1;</script><style>.a-price{color:#b12704}</style>`,
    "</head><body>",
    `<div id="nav-main"><a href="/gp/bestsellers">Best Sellers</a></div>`,
    `<div id="dp-container"><div id="centerCol">`,
    o.title === false ? `<div id="titleSection"><h1>Page</h1></div>` : `<div id="titleSection"><h1 id="title" class="a-size-large"><span id="productTitle" class="a-size-large product-title-word-break">  Test Brand Snail Mucin 96% Power Repairing Essence  </span></h1></div>`,
    ratings,
    o.scriptMarker ? `<script type="text/javascript">P.when("A").execute(function(A){ var u = "/errors/validateCaptcha"; });</script>` : "",
    badge ?? "",
    o.badge2 ?? "",
    o.extraBlock ?? "",
    o.filler ? `<div id="featurebullets_feature_div">${"<span>About this item: a gentle essence for daily use. </span>".repeat(Math.ceil(o.filler / 60))}</div>` : "",
    priceId == null ? "" : `<div id="${priceId}" class="celwidget"><span class="a-price"><span class="a-offscreen">$25.00</span></span></div>`,
    buyBox == null
      ? ""
      : `<form id="addToCart" method="post"><input type="hidden" ${o.buyBoxBy === "name" ? "" : 'id="ASIN" '}name="ASIN" value="${buyBox}"><input type="submit" value="Add to Cart"></form>`,
    `</div></div>`,
    carousel,
    reviews,
    "</body></html>",
  ].join("\n");
}

/** One of the repo's banked bot-check interstitials (Amazon's own pages). */
export function botCheckFixture(name: "DE-beauty-2026-09-28-p2" | "ES-face-2026-10-04-p2" | "FR-beauty-2026-09-27-p1" | "JP-face-2026-10-06-p1"): string {
  return fs.readFileSync(path.resolve(__dirname, `../fixtures/amazon/botcheck-${name}.html`), "utf8");
}
export const BOT_CHECK_FIXTURES = ["DE-beauty-2026-09-28-p2", "ES-face-2026-10-04-p2", "FR-beauty-2026-09-27-p1", "JP-face-2026-10-06-p1"] as const;

/** A fetched page as badgeFetch hands it over: a 200 from the request's own host by default. */
export function fetched(body: string | undefined, o: Partial<FetchedPage> & { market?: BadgeMarket; asin?: string } = {}): FetchedPage {
  const market = o.market ?? "US";
  const asin = o.asin ?? (market === "US" ? ASIN : JP_ASIN);
  const url = `https://www.${market === "US" ? "amazon.com" : "amazon.co.jp"}/dp/${asin}`;
  const { market: _m, asin: _a, ...rest } = o;
  return { requestUrl: url, status: 200, headers: { "content-type": "text/html" }, url, body, ...rest };
}
