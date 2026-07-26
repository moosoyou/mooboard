import { describe, expect, it } from "vitest";
import { KBEAUTY_COMPANIES } from "../universe";
import { allBrandsAsOf, buildIndex, normalizeBrand, resolveBrand } from "../bridge";
import type { Confidence } from "../types";
import { silicon2Universe } from "../silicon2Ranking";

/**
 * Guards for the REAL map. Every case here is a trap an adversarial fact-check
 * actually caught in a hand-written draft of this file — so these tests exist
 * to stop a future edit quietly reintroducing a wrong ticker.
 */

const idx = buildIndex(KBEAUTY_COMPANIES);
const TODAY = "2026-07-25";

describe("structural integrity", () => {
  it("has unique company ids", () => {
    const ids = KBEAUTY_COMPANIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every listed company has a ticker and every unlisted one has none", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (c.listed) expect(c.ticker, `${c.nameEn} is listed but has no ticker`).toBeTruthy();
      else expect(c.ticker, `${c.nameEn} is unlisted but carries a ticker`).toBeUndefined();
    }
  });

  it("tickers use Yahoo market suffixes (.KS KOSPI / .KQ KOSDAQ)", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (c.ticker) expect(c.ticker, `${c.nameEn}`).toMatch(/^\d{6}\.(KS|KQ)$/);
    }
  });

  it("no two companies claim the same brand on the same date", () => {
    const seen = new Map<string, string>();
    for (const r of allBrandsAsOf(idx, TODAY)) {
      const k = normalizeBrand(r.brand);
      expect(seen.has(k), `${r.brand} claimed by both ${seen.get(k)} and ${r.company.id}`).toBe(false);
      seen.set(k, r.company.id);
    }
  });

  it("every readThrough points at a company that exists and is listed", () => {
    for (const c of KBEAUTY_COMPANIES) {
      for (const rt of c.readThrough ?? []) {
        const target = KBEAUTY_COMPANIES.find((x) => x.id === rt.companyId);
        expect(target, `${c.nameEn} → unknown company ${rt.companyId}`).toBeDefined();
        expect(target!.listed, `${c.nameEn} reads through to unlisted ${rt.companyId}`).toBe(true);
      }
    }
  });
});

describe("opco vs holdco — the trap that mis-models the equity", () => {
  it("Laneige and Illiyoon resolve to the OPCO 090430, not the holdco", () => {
    expect(resolveBrand(idx, "Laneige", TODAY)!.tickers).toEqual(["090430.KS"]);
    expect(resolveBrand(idx, "Illiyoon", TODAY)!.tickers).toEqual(["090430.KS"]);
  });

  it("Innisfree/Etude/espoir sit under HOLDINGS 002790 — they are NOT opco brands", () => {
    for (const b of ["Innisfree", "Etude", "espoir"]) {
      expect(resolveBrand(idx, b, TODAY)!.tickers, b).toEqual(["002790.KS"]);
    }
  });

  it("the holdco is not modelled as a wrapper: neither ticker's brand set contains the other's", () => {
    const opco = KBEAUTY_COMPANIES.find((c) => c.ticker === "090430.KS")!;
    const holdco = KBEAUTY_COMPANIES.find((c) => c.ticker === "002790.KS")!;
    const opcoBrands = new Set(opco.brands.map((b) => normalizeBrand(b.brand)));
    for (const b of holdco.brands) {
      expect(opcoBrands.has(normalizeBrand(b.brand)), `${b.brand} duplicated across opco/holdco`).toBe(false);
    }
  });
});

describe("COSRX — the stake that decides direct vs diluted", () => {
  const cosrx = () => resolveBrand(idx, "COSRX", TODAY)!;

  it("is a consolidated Amorepacific opco holding, so expression is direct", () => {
    expect(cosrx().company.id).toBe("amorepacific");
    expect(cosrx().expression).toBe("direct");
    expect(cosrx().ownership.consolidated).toBe(true);
  });

  it("carries the AUDITED 90.2%, never the 93.2% SPA-basis figure", () => {
    expect(cosrx().ownership.stakePct).toBe(90.2);
    expect(cosrx().ownership.stakePct).not.toBe(93.2);
  });
});

describe("Goodai group — romanization, chain depth, and the consolidation seam", () => {
  it("uses the official GOODAI romanization (a 'Gudai' string match would miss)", () => {
    const g = KBEAUTY_COMPANIES.find((c) => c.id === "goodai-global")!;
    expect(g.nameEn).toContain("GOODAI");
    expect(g.nameEn.toLowerCase()).not.toContain("gudai");
  });

  it("SKIN1004 resolves to Craver, NOT to Goodai directly", () => {
    const r = resolveBrand(idx, "SKIN1004", TODAY)!;
    expect(r.company.id).toBe("craver");
    expect(r.company.id).not.toBe("goodai-global");
    expect(r.expression).toBe("none_private");
    // Its only read-through (Cosmecca) is press-asserted, so it must NOT
    // surface as an established ticker — it stays visible but weak.
    expect(r.tickers).toEqual([]);
    expect(r.readThrough?.[0].confidence).toBe("uncertain");
  });

  it("does not map SKIN1004 to the defunct 스킨천사 entity", () => {
    const r = resolveBrand(idx, "SKIN1004", TODAY)!;
    expect(r.ownership.brandKo ?? "").not.toBe("스킨천사");
  });

  it("TIRTIR consolidates from Mar 2025, not from the Apr 2024 minority stake", () => {
    // Before consolidation the brand must not resolve into Goodai's roll-up.
    expect(resolveBrand(idx, "TIRTIR", "2024-06-01")).toBeNull();
    expect(resolveBrand(idx, "TIRTIR", TODAY)!.company.id).toBe("goodai-global");
  });

  it("TIRTIR's stake stays flagged uncertain while sources conflict (75% vs 100%)", () => {
    expect(resolveBrand(idx, "TIRTIR", TODAY)!.ownership.confidence).toBe("uncertain");
  });

  it("LAKA is no longer a Goodai brand", () => {
    const r = resolveBrand(idx, "LAKA", TODAY);
    expect(r?.company.id).not.toBe("goodai-global");
  });

  it("Goodai is unlisted with a pending IPO, so its brands read as ipo_pending", () => {
    expect(resolveBrand(idx, "Beauty of Joseon", TODAY)!.expression).toBe("ipo_pending");
  });
});

describe("brands that must never be confused", () => {
  it("Clio's goodal is not GOODAI GLOBAL", () => {
    expect(resolveBrand(idx, "goodal", TODAY)!.company.id).toBe("clio");
  });

  it("d'Alba Global and Goodai are unrelated companies", () => {
    expect(resolveBrand(idx, "d'Alba", TODAY)!.company.id).toBe("dalba-global");
    expect(resolveBrand(idx, "d'Alba", TODAY)!.tickers).toEqual(["483650.KS"]);
  });

  it("d'Alba matches across the punctuation variants Amazon titles use", () => {
    for (const v of ["d'Alba", "dalba", "d'alba Piedmont", "달바"]) {
      expect(resolveBrand(idx, v, TODAY)?.company.id, v).toBe("dalba-global");
    }
  });

  it("medicube is APR on KOSPI, and APR carries no KOSDAQ suffix", () => {
    const r = resolveBrand(idx, "medicube", TODAY)!;
    expect(r.company.id).toBe("apr");
    expect(r.tickers).toEqual(["278470.KS"]);
    expect(r.expression).toBe("direct");
  });
});

describe("honest unknowns", () => {
  it("unresolved brands carry no ticker and never enter a company roll-up", () => {
    for (const b of ["B_LAB", "LAKA", "Cell Fusion C", "House of Hur"]) {
      const r = resolveBrand(idx, b, TODAY)!;
      expect(r.expression, b).toBe("unresolved");
      expect(r.tickers, b).toEqual([]);
    }
  });

  it("Anua is private but reads through to Cosmax, whose own IR names it", () => {
    const r = resolveBrand(idx, "Anua", TODAY)!;
    expect(r.company.id).toBe("the-founders");
    // An ODM link is manufacturing margin, never ownership — expression stays private.
    expect(r.expression).toBe("none_private");
    expect(r.readThrough?.[0].companyId).toBe("cosmax");
    expect(r.readThrough?.[0].disclosed).toBe(true);
    expect(r.tickers).toEqual(["192820.KS"]);
  });

  it("brands whose parents were newly established are no longer unresolved", () => {
    for (const [b, co] of [
      ["Round Lab", "goodai-global"],
      ["numbuzin", "benow"],
      ["TORRIDEN", "torriden"],
      ["mixsoon", "parket"],
      ["SOME BY MI", "ferenbell"],
      ["Isntree", "isntree"],
    ] as [string, string][]) {
      expect(resolveBrand(idx, b, TODAY)?.company.id, b).toBe(co);
    }
  });

  it("no delisted ticker is presented as tradable (e.g. Yonwoo 115960)", () => {
    const tickers = KBEAUTY_COMPANIES.map((c) => c.ticker).filter(Boolean);
    expect(tickers).not.toContain("115960.KQ");
    expect(tickers).not.toContain("115960.KS");
  });

  it("every brand states a confidence, and unresolved ones live on an unlisted holder", () => {
    const valid: Confidence[] = ["verified", "likely", "uncertain", "unresolved"];
    for (const c of KBEAUTY_COMPANIES) {
      for (const b of c.brands) {
        expect(valid, `${b.brand}`).toContain(b.confidence);
        if (b.confidence === "unresolved") expect(c.listed, `${b.brand}`).toBe(false);
      }
    }
  });
});

describe("read-through must never masquerade as ownership (UI regression guard)", () => {
  /** A resolution for an UNLISTED owner exposes read-through tickers in
   *  `tickers`, which is correct for "where is the exposure" — but a UI that
   *  renders `tickers[0]` next to the company name shows an unlisted owner as
   *  though it were listed, under its MANUFACTURER's code. This happened: the
   *  Silicon2 matrix rendered GOODAI GLOBAL as 161890.KS (Kolmar Korea).
   *  The invariant: company.ticker is the only thing that may be labelled as
   *  the company's own. */
  const cases = [
    ["Beauty of Joseon", "goodai-global", "161890.KS"],
    ["Anua", "the-founders", "192820.KS"],
    ["numbuzin", "benow", "192820.KS"],
    ["Biodance", "beauty-selection", "123330.KQ"],
  ] as const;

  it.each(cases)("%s: owner is unlisted and has NO own ticker", (brand, companyId) => {
    const r = resolveBrand(idx, brand, TODAY)!;
    expect(r.company.id).toBe(companyId);
    expect(r.company.listed).toBe(false);
    expect(r.company.ticker).toBeUndefined();
  });

  it.each(cases)("%s: the read-through ticker is NOT the owner's own", (brand, _c, odmTicker) => {
    const r = resolveBrand(idx, brand, TODAY)!;
    // It legitimately appears in `tickers` (that is where the exposure is)…
    expect(r.tickers).toContain(odmTicker);
    // …but must never be mistakable for the owner's listing.
    expect(r.company.ticker).not.toBe(odmTicker);
    expect(r.expression).not.toBe("direct");
  });
});

describe("Silicon2 brand-equity stakes — a third exposure type", () => {
  const STAKES: [string, string, number][] = [
    ["BENTON", "benton", 25.0],
    ["heimish", "oneand", 24.1],
    ["TOCOBO", "picton", 14.7],
    ["Pyunkang Yul", "pyunkang", 10.0],
  ];

  it.each(STAKES)("%s: Silicon2 holds an EQUITY-METHOD stake, not ownership", (brand, companyId, pct) => {
    const r = resolveBrand(idx, brand, TODAY)!;
    expect(r.company.id).toBe(companyId);
    const rt = r.readThrough?.find((x) => x.relation === "equity_stake");
    expect(rt, `${brand} should carry an equity_stake read-through`).toBeDefined();
    expect(rt!.companyId).toBe("silicon2");
    expect(rt!.stakePct).toBe(pct);
    // Equity-method: only a share of NET INCOME reaches Silicon2, not revenue.
    expect(rt!.consolidated).toBe(false);
    // A minority stake is never ownership — expression stays private.
    expect(r.expression).toBe("none_private");
    expect(r.company.ticker).toBeUndefined();
  });

  it("brands Silicon2 does NOT hold carry no equity_stake — absence is asserted, not assumed", () => {
    for (const b of ["celimax", "Dr.Althea", "MIGUHARA"]) {
      const r = resolveBrand(idx, b, TODAY)!;
      expect(r.readThrough?.some((x) => x.relation === "equity_stake"), b).toBeFalsy();
    }
  });

  it("Dr.Althea uses the official 닥터엘시아, not the naive 닥터알테아", () => {
    const r = resolveBrand(idx, "Dr.Althea", TODAY)!;
    expect(r.ownership.brandKo).toBe("닥터엘시아");
    expect(resolveBrand(idx, "닥터알테아", TODAY)).toBeNull();
  });

  it("Pyunkang Yul maps to the research institute, never the clinic", () => {
    const r = resolveBrand(idx, "Pyunkang Yul", TODAY)!;
    expect(r.company.nameKo).toBe("주식회사 편강한방피부과학연구소");
    expect(r.company.nameKo).not.toContain("한의원");
  });

  it("every Silicon2 top-10 brand now resolves to a parent", () => {
    const unresolved = silicon2Universe().filter((b) => !resolveBrand(idx, b, TODAY));
    expect(unresolved).toEqual([]);
  });
});
