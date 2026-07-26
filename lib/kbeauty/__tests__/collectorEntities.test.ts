import { describe, expect, it } from "vitest";
import { aliasesFrom, attributeTitle } from "../attribution";
import { KBEAUTY_COMPANIES } from "../universe";

/**
 * Regression: Amazon writes an apostrophe as the HEX entity `&#x27;`. A decoder
 * that handled only named entities and decimal `&#39;` left it intact, so
 * "d&#x27;alba …" normalised to "d x27 alba" and every d'Alba SKU went
 * unattributed — while holding #1, #4 and #8 in Spain.
 *
 * These titles are REAL, copied from banked rows.
 */
const ALIASES = aliasesFrom(KBEAUTY_COMPANIES);

/** Mirrors the collector's decoder; kept here so the contract is pinned even
 *  though the collector itself is server-only and not importable in tests. */
function decodeEntities(s: string): string {
  const named: Record<string, string> = { quot: '"', amp: "&", lt: "<", gt: ">", nbsp: " ", apos: "'" };
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const c = parseInt(body.slice(2), 16);
      return Number.isFinite(c) ? String.fromCodePoint(c) : whole;
    }
    if (body.startsWith("#")) {
      const c = parseInt(body.slice(1), 10);
      return Number.isFinite(c) ? String.fromCodePoint(c) : whole;
    }
    return named[body.toLowerCase()] ?? whole;
  });
}

describe("HTML entity decoding", () => {
  it("decodes the hex apostrophe Amazon actually emits", () => {
    expect(decodeEntities("d&#x27;alba Piedmont")).toBe("d'alba Piedmont");
  });

  it("decodes decimal, named and uppercase-hex forms too", () => {
    expect(decodeEntities("d&#39;alba")).toBe("d'alba");
    expect(decodeEntities("d&apos;alba")).toBe("d'alba");
    expect(decodeEntities("d&#X27;alba")).toBe("d'alba");
    expect(decodeEntities("Tom &amp; Jerry")).toBe("Tom & Jerry");
  });

  it("leaves unknown entities untouched rather than mangling them", () => {
    expect(decodeEntities("a &notanentity; b")).toBe("a &notanentity; b");
  });
});

describe("real banked titles attribute correctly once decoded", () => {
  const REAL: [string, string][] = [
    ["d&#x27;alba Piedmont Trufa Blanca Double Serum All-in-one Multi Balm | Cuidado de la piel vegano", "d'Alba"],
    ["d&#x27;alba Loción Solar Tonificante Waterfull SPF50+PA++++ de Trufa Blanca italiana", "d'Alba"],
    ["d&#x27;alba Piedmont Trufa Blanca Italiana First Spray Serum (100ml)", "d'Alba"],
    ["medicube Zero Pore Pads 2.0, Dual-Textured Facial Toner Pads", "medicube"],
  ];

  it.each(REAL)("%s", (raw, brand) => {
    expect(attributeTitle(decodeEntities(raw), ALIASES)?.brand).toBe(brand);
  });

  it("the UNDECODED title fails — proving the decoder is load-bearing", () => {
    expect(attributeTitle("d&#x27;alba Piedmont Trufa Blanca Double Serum", ALIASES)?.brand).not.toBe("d'Alba");
  });
});
