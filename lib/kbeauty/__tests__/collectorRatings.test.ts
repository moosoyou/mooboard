import { describe, expect, it } from "vitest";
import { parsePage, parseRating } from "../collector";

/**
 * Per-locale rating labels, copied byte-for-byte from live best-seller pages on
 * 2026-09-19. The French one is the reason this file exists: Amazon.fr uses
 * NO-BREAK SPACES (U+00A0) inside "5 étoiles" and as the thousands separator,
 * and a parser written against the other four locales matched a literal space,
 * so every French card banked a null rating for 55 days.
 */
const card = (label: string) => `<div data-asin="B000000000"><i aria-label="${label}" class="a-icon"></i><span class="a-size-small">x</span></div>`;

describe("parseRating — every collected locale", () => {
  it("US / UK", () => {
    expect(parseRating(card("4.6 out of 5 stars, 32,392 ratings"))).toEqual({ rating: 4.6, reviews: 32392 });
    expect(parseRating(card("4.3 out of 5 stars, 37,071 ratings"))).toEqual({ rating: 4.3, reviews: 37071 });
  });

  it("DE — comma decimal, dot thousands", () => {
    expect(parseRating(card("4,4 von 5 Sternen, 45.095 Bewertungen"))).toEqual({ rating: 4.4, reviews: 45095 });
  });

  it("ES — comma decimal, dot thousands", () => {
    expect(parseRating(card("4,4 de 5 estrellas, 9.233 calificaciones"))).toEqual({ rating: 4.4, reviews: 9233 });
    expect(parseRating(card("3,9 de 5 estrellas, 3.420 calificaciones"))).toEqual({ rating: 3.9, reviews: 3420 });
  });

  it("FR — no-break spaces inside the label and in the count", () => {
    expect(parseRating(card("4,4 sur 5 étoiles, 45 064 évaluations"))).toEqual({ rating: 4.4, reviews: 45064 });
    expect(parseRating(card("4,6 sur 5 étoiles, 23 369 évaluations"))).toEqual({ rating: 4.6, reviews: 23369 });
  });

  it("FR — narrow no-break space (U+202F) and an entity-encoded é are accepted too", () => {
    expect(parseRating(card("4,5 sur 5 étoiles, 1 234 évaluations"))).toEqual({ rating: 4.5, reviews: 1234 });
    expect(parseRating(card("4,5 sur 5 &eacute;toiles, 987 &eacute;valuations"))).toEqual({ rating: 4.5, reviews: 987 });
  });

  it("a count below a thousand and a single digit both parse", () => {
    expect(parseRating(card("5.0 out of 5 stars, 7 ratings"))).toEqual({ rating: 5, reviews: 7 });
    expect(parseRating(card("4,1 von 5 Sternen, 812 Bewertungen"))).toEqual({ rating: 4.1, reviews: 812 });
  });

  it("returns null, never a truncated integer, for a label it does not understand", () => {
    expect(parseRating(card("4,4 su 5 stelle"))).toBeNull(); // count missing
    expect(parseRating(card("Bewertung: gut"))).toBeNull();
    expect(parseRating("<div>no label at all</div>")).toBeNull();
  });

  it("never truncates or joins a count with an unexpected grouping — it returns null", () => {
    // Groups must be exactly three digits: "12,34" is not a thousands group,
    // and the count must be followed by the count word, so "12" is not banked.
    expect(parseRating(card("4.6 out of 5 stars, 12,34 ratings"))).toBeNull();
    // A plain run of digits is a count; a stray number after it is not.
    expect(parseRating(card("4.6 out of 5 stars, 1234 ratings"))).toEqual({ rating: 4.6, reviews: 1234 });
    expect(parseRating(card("4.6 out of 5 stars, 1234 5 ratings"))).toBeNull();
  });
});

describe("parsePage — each card's detail comes from its own segment", () => {
  const ladderAttr = (asins: string[]) =>
    `data-client-recs-list="${JSON.stringify(asins.map((id, i) => ({ id, metadataMap: { "render.zg.rank": String(i + 1) } }))).replace(/"/g, "&quot;")}"`;
  const cardHtml = (asin: string, title: string, rating?: string) =>
    `<div data-asin="${asin}"><span class="_cDEzb_p13n-sc-css-line-clamp-3_g3dy1">${title}</span>${rating ? `<i aria-label="${rating}"></i>` : ""}</div>`;

  it("a card without a rating does not inherit the next card's rating", () => {
    const html = `<div ${ladderAttr(["B000000001", "B000000002"])}></div>` + cardHtml("B000000001", "medicube no-rating card") + cardHtml("B000000002", "Other card", "4.8 out of 5 stars, 43,089 ratings");
    const { ladder, detail } = parsePage(html);
    expect(ladder).toEqual([[1, "B000000001"], [2, "B000000002"]]);
    expect(detail.get("B000000001")).toMatchObject({ title: "medicube no-rating card", rating: undefined, reviews: undefined });
    expect(detail.get("B000000002")).toMatchObject({ rating: 4.8, reviews: 43089 });
  });
});

describe("parseRating — Japan puts the rating after the phrase", () => {
  const jp = (label: string) => `<div data-asin="B000000000"><i aria-label="${label}" class="a-icon"></i></div>`;

  it("reads the real amazon.co.jp label", () => {
    // Copied byte-for-byte from a live ビューティー ladder on 2026-09-20.
    expect(parseRating(jp("5つ星のうち4.5、2,662件のレーティング"))).toEqual({ rating: 4.5, reviews: 2662 });
    expect(parseRating(jp("5つ星のうち4.3、581件のレーティング"))).toEqual({ rating: 4.3, reviews: 581 });
  });

  it("accepts the other trailing nouns Amazon.co.jp uses for the same counter", () => {
    expect(parseRating(jp("5つ星のうち4.7、12,345件の評価"))).toEqual({ rating: 4.7, reviews: 12345 });
    expect(parseRating(jp("5つ星のうち3.9、8件のカスタマーレビュー"))).toEqual({ rating: 3.9, reviews: 8 });
  });

  it("returns null when the Japanese label carries stars but no count", () => {
    expect(parseRating(jp("5つ星のうち4.5"))).toBeNull();
  });

  it("does not let the Japanese pattern fire on a Western label", () => {
    // Both patterns are tried; neither may invent a count the label lacks.
    expect(parseRating(jp("4.6 out of 5 stars"))).toBeNull();
  });
});
