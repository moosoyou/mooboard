import { describe, expect, it } from "vitest";
import { KBEAUTY_COMPANIES, UNIVERSE_REVIEWED_ON } from "../universe";
import {
  allBrandsAsOf,
  buildIndex,
  eraCovers,
  normalizeBrand,
  resolveBrand,
  staleCompanies,
} from "../bridge";
import { aliasesFrom, attributeTitle } from "../attribution";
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

  /**
   * A malformed ticker is not a cosmetic problem: it is what the quote route
   * is keyed on, so it fails silently as a missing price rather than an error.
   *
   * The Korean form stays strict — six digits and a market suffix, the shape
   * every KRX line in this map takes. A non-Korean listing is allowed its own
   * plain symbol, because one exists: Estée Lauder is the listed expression of
   * Dr.Jart+, and forcing it into a Korean shape would be inventing a ticker.
   */
  it("Korean tickers use Yahoo market suffixes, and foreign ones are plain symbols", () => {
    // The loose form is gated on the ISSUER, not on the string shape. Allowing
    // any plain alpha symbol would have let a KRX-listed company carry a
    // made-up one and pass a guard written to catch exactly that; the exemption
    // has to be a named decision, so it is a list of ids.
    const FOREIGN = new Set(["estee-lauder"]);
    for (const c of KBEAUTY_COMPANIES) {
      if (!c.ticker) continue;
      if (FOREIGN.has(c.id)) {
        expect(c.ticker, `${c.nameEn}`).toMatch(/^[A-Z]{1,5}$/);
        continue;
      }
      expect(c.ticker, `${c.nameEn}`).toMatch(/^\d{6}\.(KS|KQ)$/);
    }
  });

  /**
   * A full review that leaves a lapsed row behind is not a full review, and the
   * UI downgrades the confidence badge on one — so the banner reads "1 mapping
   * past review date" on the very day the map was reviewed.
   */
  it("nothing is already stale on the day the map was reviewed", () => {
    expect(staleCompanies(KBEAUTY_COMPANIES, UNIVERSE_REVIEWED_ON).map((c) => c.nameEn)).toEqual([]);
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

  /**
   * The stake moved 90.2% → 90.30% when Amorepacific bought 5,500
   * option-exercise shares on 2025-04-30, and it moved as a NEW ERA. Editing
   * the first era in place would have re-dated that purchase to May 2024, so
   * every banked day in between would read a level that was not yet true.
   */
  it("carries the audited 90.2% until the option-share purchase, and 90.3% after", () => {
    expect(resolveBrand(idx, "COSRX", "2024-12-31")!.ownership.stakePct).toBe(90.2);
    expect(resolveBrand(idx, "COSRX", "2025-04-30")!.ownership.stakePct).toBe(90.2);
    expect(cosrx().ownership.stakePct).toBe(90.3);
    // The same company, consolidated, on both sides of the boundary.
    for (const d of ["2024-12-31", TODAY]) {
      expect(resolveBrand(idx, "COSRX", d)!.company.id, d).toBe("amorepacific");
      expect(resolveBrand(idx, "COSRX", d)!.expression, d).toBe("direct");
    }
  });

  it("never carries the 93.2% SPA-basis figure in any era", () => {
    const eras = KBEAUTY_COMPANIES.flatMap((c) => c.brands).filter((b) => b.brand === "COSRX");
    expect(eras.length).toBeGreaterThan(0);
    for (const e of eras) expect(e.stakePct, `${e.from}`).not.toBe(93.2);
  });

  it("has exactly one era on the boundary date, so the lookup never has to pick", () => {
    const eras = KBEAUTY_COMPANIES.flatMap((c) => c.brands).filter((b) => b.brand === "COSRX");
    const onBoundary = eras.filter((e) => eraCovers(e, "2025-05-01"));
    expect(onBoundary).toHaveLength(1);
    expect(onBoundary[0].stakePct).toBe(90.3);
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
    // Its only read-through (Cosmecca) is press-asserted, so it must NOT
    // surface as an established ticker — it stays visible but weak.
    expect(r.tickers).toEqual([]);
    expect(r.readThrough?.[0].confidence).toBe("uncertain");
  });

  /**
   * The OWNER is Craver and stays Craver — but Craver consolidates into Goodai,
   * and Goodai is preparing to list. Reporting this as flat `none_private`
   * would put SKIN1004 in the same bucket as a brand whose owner has no plan at
   * all, which is the single most actionable distinction on this board. The
   * chain is walked for the expression and NOT for the owner: those are
   * different questions and the answer to one must not overwrite the other.
   */
  it("carries Goodai's pending listing down to SKIN1004 without moving the owner", () => {
    const r = resolveBrand(idx, "SKIN1004", TODAY)!;
    expect(r.expression).toBe("ipo_pending");
    expect(r.company.id).toBe("craver");
    expect(r.via).toBeUndefined(); // no LISTED ancestor exists yet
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
    // Cell Fusion C and House of Hur used to sit here and have since been
    // resolved — to Wonik 032940.KQ and to a Goodai joint venture. A brand
    // leaving this list is the map improving, so the list is expected to shrink.
    for (const b of ["B_LAB", "LAKA"]) {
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

/**
 * Two rows re-read against DART, KIPRIS and the brands' own seller-of-record
 * footers on 2026-09-28, the week their review dates lapsed. Each case is a
 * claim the earlier data got wrong or left open.
 */
describe("rows re-verified from primary records (2026-09-28)", () => {
  /**
   * Abib's owner was carried as "contested vs 나로부터 — probably a rename". DART
   * says otherwise: 나로부터주식회사 has its own 법인등록번호, BRN and founding
   * date, and a rename keeps the registration number. A future edit must not
   * revive the rename by swapping the owner's name.
   */
  it("Abib belongs to 주식회사 포컴퍼니, and 나로부터 is a different company, not an old name", () => {
    const r = resolveBrand(idx, "Abib", TODAY)!;
    expect(r.company.id).toBe("four-company");
    expect(r.company.nameKo).toBe("주식회사 포컴퍼니");
    expect(r.company.nameKo).not.toContain("나로부터");
    expect(r.company.confidence).toBe("verified");
    expect(r.ownership.confidence).toBe("verified");
  });

  /**
   * MBK agreed to buy 40% of AXIS-Y's owner in Aug–Sep 2026 with the founder
   * keeping 60% and control. A minority stake is neither a parent nor a listing
   * route, so it must not turn the brand into a pending IPO or give it a
   * consolidating parent.
   */
  it("AXIS-Y stays a founder-controlled private brand while MBK's minority stake is pending", () => {
    const r = resolveBrand(idx, "AXIS-Y", TODAY)!;
    expect(r.company.id).toBe("asiamastertrade");
    expect(r.company.confidence).toBe("verified");
    expect(r.company.parent).toBeUndefined();
    expect(r.company.ipoState).toBe("none");
    expect(r.expression).toBe("none_private");
    expect(r.tickers).toEqual([]);
  });
});

/**
 * The October review: 18 rows re-read against DART/KIND filings, KIPRIS and
 * brand seller-of-record footers, each claim checked a second time before it
 * was written. The cases below are the ones where the old row was WRONG, not
 * merely thin — each is a date or name a future edit could quietly revert.
 */
describe("rows re-verified from primary records (2026-09-29)", () => {
  /**
   * The row was one 100% era from 2025-01-01 — a date no filing carries — so
   * every day before 2025 resolved to no owner for a brand LG H&H controlled
   * from 2022, and Jan–Jul 2025 read 100% when it was 65%.
   */
  it("The Creme Shop reads 65% from the 2022 purchase and 100% only from Aug 2025", () => {
    expect(resolveBrand(idx, "The Creme Shop", "2022-06-08")).toBeNull();
    for (const d of ["2022-06-09", "2024-12-31", "2025-07-31"]) {
      const r = resolveBrand(idx, "The Creme Shop", d)!;
      expect(r.company.id, d).toBe("lg-hnh");
      expect(r.ownership.stakePct, d).toBe(65);
      expect(r.expression, d).toBe("direct");
    }
    for (const d of ["2025-08-01", TODAY, "2026-09-29"]) {
      expect(resolveBrand(idx, "The Creme Shop", d)!.ownership.stakePct, d).toBe(100);
    }
    const eras = KBEAUTY_COMPANIES.flatMap((c) => c.brands).filter((b) => b.brand === "The Creme Shop");
    expect(eras.filter((e) => eraCovers(e, "2025-08-01"))).toHaveLength(1);
  });

  /**
   * The row said 2022-08-02: the board resolved on 2024-08-02 (a year typo),
   * and that was the DECISION anyway — the deal closed 2024-10-08. Before the
   * closing, AMUSE belonged to Snow Corp, which this map does not carry, so
   * the honest answer on those dates is "we cannot say", not Shinsegae.
   */
  it("AMUSE belongs to Shinsegae International only from the 2024-10-08 closing", () => {
    for (const d of ["2022-08-02", "2024-08-02", "2024-10-07"]) {
      expect(resolveBrand(idx, "AMUSE", d), d).toBeNull();
    }
    expect(resolveBrand(idx, "AMUSE", "2024-10-08")!.company.id).toBe("shinsegae-intl");
  });

  /** A rename keeps the slug; the name a screen would search for does not. */
  it("the renamed CosLeaguer Global keeps its slug and ticker, and carries the new names", () => {
    const c = KBEAUTY_COMPANIES.find((x) => x.id === "seoulligare")!;
    expect(c.nameKo).toBe("주식회사 코스리거글로벌");
    expect(c.nameEn).toBe("CosLeaguer Global");
    expect(c.ticker).toBe("043710.KQ");
    const r = resolveBrand(idx, "beplain", TODAY)!;
    expect(r.company.id).toBe("seoulligare");
    expect(r.ownership.stakePct).toBe(85.94);
  });
});

/**
 * New matcher keys from the October review. Each was run over every banked
 * title (1,465 on 2026-09-29) with HEAD's matcher and the new one: 0 gained,
 * 0 lost, 0 moved, and none of the 14 new needles occurs in any banked title.
 * That corpus check is what licenses a new key; these cases only pin that each
 * key lands on the brand it was added for.
 */
describe("keys added in the October review attribute to their own brand", () => {
  const ALIASES = aliasesFrom(KBEAUTY_COMPANIES);
  const owner = (title: string) => {
    const brand = attributeTitle(title, ALIASES)?.brand;
    return brand ? resolveBrand(idx, brand, "2026-09-29")?.company.id : undefined;
  };

  it.each([
    ["GLAM.D Bio Enzyme 30 sticks", "apr"],
    ["글램디바이오 효소 30포", "apr"],
    ["The Whoo Cheongidan Radiant Essence", "lg-hnh"],
    ["더후 천기단 화현 에센스", "lg-hnh"],
    ["힐링버드 울트라 프로틴 노워시 트리트먼트", "clio"],
    ["아워비건 어성초 토너", "manyo"],
    ["Nuse Care Lip Cheek Balm", "ifamily-sc"],
    ["RDRD Barrier Cream 50ml", "ifamily-sc"],
    ["TUNE9 Clean Sun Cream", "tonymoly"],
    ["BONCEPT Collagen Pad 60 pads", "tonymoly"],
  ])("%s → %s", (title, companyId) => {
    expect(owner(title)).toBe(companyId);
  });

  /**
   * Why both glam.D trade names are registered: the matcher pads each needle
   * with spaces, and one Hangul syllable running into the next is not a word
   * boundary, so the old key can never fire inside the new one-token name.
   */
  it("the old 글램디 key alone cannot read the renamed 글램디바이오", () => {
    const oldOnly = [{ alias: "글램디", brand: "glam.D" }];
    expect(attributeTitle("글램디바이오 효소 30포", oldOnly)).toBeNull();
  });
});

/**
 * A row past its `reviewBy` has its confidence badge downgraded and is counted
 * in the Universe panel's "past review date" strip. That is the right thing to
 * show when a row is flagged ON PURPOSE — but a row that lapses because nobody
 * looked reads identically, and the board cannot tell a reader which it is.
 * So lapsing is a decision: a row may be past review on the first of October
 * only if it is named below, with the reason.
 */
describe("no row lapses by accident", () => {
  const GATE = "2026-10-01";
  /** id → why the row is deliberately left past its review date. Empty now:
   *  every row is either re-verified or dated after the gate. */
  const DELIBERATELY_FLAGGED: Record<string, string> = {};

  it(`no row is past its reviewBy on ${GATE} unless it is deliberately flagged`, () => {
    const lapsed = staleCompanies(KBEAUTY_COMPANIES, GATE)
      .map((c) => c.id)
      .filter((id) => !(id in DELIBERATELY_FLAGGED));
    expect(lapsed).toEqual([]);
  });

  it("every deliberate flag names a real row that really is past review, with a reason", () => {
    const stale = new Set(staleCompanies(KBEAUTY_COMPANIES, GATE).map((c) => c.id));
    for (const [id, why] of Object.entries(DELIBERATELY_FLAGGED)) {
      expect(KBEAUTY_COMPANIES.some((c) => c.id === id), id).toBe(true);
      expect(stale.has(id), `${id} is flagged but not stale — drop the flag`).toBe(true);
      expect(why.trim(), id).not.toBe("");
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

/**
 * The structural fields added in Sept 2026 — a parent chain, scoped
 * read-throughs and a declared channel materiality. Each exists because its
 * absence was itself a defect: the opco→holdco and Craver→Goodai chains lived
 * only in prose, every ODM link fanned out to all of an owner's brands, and an
 * empty Amazon row was indistinguishable from a weak company.
 */
describe("parent chains", () => {
  const byId = new Map(KBEAUTY_COMPANIES.map((c) => [c.id, c]));

  it("every parent points at a company that exists", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (!c.parent) continue;
      expect(byId.has(c.parent.companyId), `${c.nameEn} → ${c.parent.companyId}`).toBe(true);
    }
  });

  it("no company is its own ancestor", () => {
    for (const c of KBEAUTY_COMPANIES) {
      const seen = new Set<string>([c.id]);
      let cur = c.parent?.companyId;
      while (cur) {
        expect(seen.has(cur), `cycle through ${c.id}`).toBe(false);
        seen.add(cur);
        cur = byId.get(cur)?.parent?.companyId;
      }
    }
  });

  it("records consolidation separately from economics where they differ", () => {
    // Craver consolidates 100% into Goodai while the look-through interest is
    // about half — the distinction the whole field exists for.
    const craver = byId.get("craver")!;
    expect(craver.parent?.companyId).toBe("goodai-global");
    expect(craver.parent?.consolidated).toBe(true);
    expect(craver.parent?.lookThroughPct).toBeLessThan(60);
  });

  /**
   * `stakePct` means a DIRECT holding in the child. Goodai holds none of Craver
   * directly — the shares sit in the TM Beauty chain — so putting 97.29% there
   * asserted both a holding that does not exist and, via `from`, a level that
   * was not true on that date. A link held through an intermediate carries the
   * look-through figure and no direct percentage.
   */
  it("never states a direct stake for a holding that runs through an intermediate", () => {
    const craver = byId.get("craver")!;
    expect(craver.parent?.stakePct).toBeUndefined();
    expect(craver.parent?.lookThroughPct).toBeTruthy();
  });

  it("a link that states both figures keeps the look-through the smaller one", () => {
    for (const c of KBEAUTY_COMPANIES) {
      const p = c.parent;
      if (!p || p.stakePct == null || p.lookThroughPct == null) continue;
      expect(p.lookThroughPct, `${c.nameEn}`).toBeLessThanOrEqual(p.stakePct);
    }
  });

  it("keeps the opco under the holdco without moving its brands", () => {
    const opco = byId.get("amorepacific")!;
    expect(opco.parent?.companyId).toBe("amorepacific-holdings");
    // The holdco still must NOT claim the opco's brands directly.
    const holdcoBrands = byId.get("amorepacific-holdings")!.brands.map((b) => b.brand);
    expect(holdcoBrands).not.toContain("COSRX");
    expect(holdcoBrands).not.toContain("Laneige");
  });
});

describe("read-throughs are scoped to what was disclosed", () => {
  it("a scoped read-through names only brands that owner actually has", () => {
    for (const c of KBEAUTY_COMPANIES) {
      const owned = new Set(c.brands.map((b) => b.brand));
      for (const rt of c.readThrough ?? []) {
        for (const b of rt.brands ?? []) {
          expect(owned.has(b), `${c.nameEn}: read-through names ${b}, which it does not own`).toBe(true);
        }
      }
    }
  });

  it("the Kolmar link stays on Relief Sun and does not fan out across Goodai", () => {
    const goodai = KBEAUTY_COMPANIES.find((c) => c.id === "goodai-global")!;
    const kolmar = goodai.readThrough!.find((r) => r.companyId === "kolmar-korea")!;
    expect(kolmar.brands).toEqual(["Beauty of Joseon"]);
    expect(kolmar.skus).toContain("Relief Sun");
    // Goodai has more brands than the one disclosed — that is the point.
    expect(goodai.brands.length).toBeGreaterThan(1);
  });

  it("an undisclosed link carries no brand scope, so it can only render company-level", () => {
    for (const c of KBEAUTY_COMPANIES) {
      for (const rt of c.readThrough ?? []) {
        if (!rt.disclosed) expect(rt.brands, `${c.nameEn}/${rt.companyId}`).toBeUndefined();
      }
    }
  });
});

/**
 * `brands` narrows a DISCLOSURE — Kolmar manufacturing one Beauty of Joseon
 * SKU. An EQUITY STAKE is held in the issuer, so it reaches every brand that
 * issuer owns. Scoping one to a single brand looks like precision and is
 * actually a deletion: PFD's 18.90% Vitzrosys stake was scoped to Mizon and
 * silently hid the exposure that VILLAGE 11 FACTORY and STEBLANC carry too.
 */
describe("an equity stake is held in the issuer, not in one of its brands", () => {
  it("never covers fewer brands than the owner has", () => {
    for (const c of KBEAUTY_COMPANIES) {
      for (const rt of c.readThrough ?? []) {
        if (rt.relation !== "equity_stake" || !rt.brands?.length) continue;
        const owned = c.brands.map((b) => normalizeBrand(b.brand)).sort();
        const scoped = rt.brands.map(normalizeBrand).sort();
        expect(
          scoped,
          `${c.nameEn}: an equity stake in the company cannot reach only some of its brands`,
        ).toEqual(owned);
      }
    }
  });
});

/**
 * A stake that CHANGED has two honest states, and the map must carry both.
 * Silicon2's TOCOBO holding was cut 32.52% → 14.70%, and the surviving row was
 * dated `from` the cut — so once read-throughs began filtering by date, every
 * as-of date before it resolved to no relation at all rather than to the
 * larger one. The other Silicon2 rows date from when the relationship STARTED,
 * where absence before the date is correct.
 */
describe("a changed stake keeps both eras", () => {
  const picton = KBEAUTY_COMPANIES.find((c) => c.id === "picton")!;

  it("reads the larger stake before the cut and the smaller one after", () => {
    const before = resolveBrand(idx, "TOCOBO", "2025-06-01");
    expect(before?.readThrough?.[0].stakePct).toBe(32.52);
    expect(before?.tickers).toEqual(["257720.KQ"]);
    const after = resolveBrand(idx, "TOCOBO", "2026-09-20");
    expect(after?.readThrough?.[0].stakePct).toBe(14.7);
    expect(after?.tickers).toEqual(["257720.KQ"]);
  });

  it("does not let the two eras overlap", () => {
    const rows = picton.readThrough!.filter((r) => r.companyId === "silicon2");
    expect(rows).toHaveLength(2);
    const onCut = rows.filter((r) => (!r.from || "2025-10-17" >= r.from) && (!r.to || "2025-10-17" < r.to));
    expect(onCut, "exactly one era covers the boundary date").toHaveLength(1);
  });
});

describe("channel materiality is declared, never inferred", () => {
  it("every real company states one", () => {
    for (const c of KBEAUTY_COMPANIES) {
      // The synthetic 'Parent not established' bucket is exempt, and only it:
      // it is not a company, so "how much of its business does this shelf see"
      // has no answer to give, and inventing `unassessed` there would read as a
      // judgement nobody made. The UI suppresses the chip for the same reason.
      if (c.confidence === "unresolved") {
        expect(c.channelMateriality, `${c.nameEn} should not claim a channel`).toBeUndefined();
        continue;
      }
      expect(c.channelMateriality, `${c.nameEn}`).toBeTruthy();
    }
  });

  /**
   * `not_applicable` says the shelf CANNOT read this company — a structural
   * claim about the channel, not a claim that the company is doing badly and
   * not a claim about tradability. L'Occitane was marked this way on the
   * reasoning that a delisted owner is untradable, while Erborian was charting
   * in Spain and France the whole time; the note even said so. Tradability is
   * already carried by `listed` and `ipoStatus`, so it must not leak in here.
   */
  it("only a company whose products cannot appear on this shelf claims 'not this channel'", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (c.channelMateriality !== "not_applicable") continue;
      const sellsFinishedGoods = c.tier === "brand_owner" && c.brands.length > 0;
      expect(
        sellsFinishedGoods,
        `${c.nameEn} owns brands that can chart, so 'not this channel' is a claim about the SHELF it cannot support — use 'minor' and say why`,
      ).toBe(false);
    }
  });

  it("anything other than 'unassessed' carries the reason it was assigned", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (c.channelMateriality && c.channelMateriality !== "unassessed") {
        expect(c.channelNote, `${c.nameEn} claims ${c.channelMateriality} with no reason`).toBeTruthy();
      }
    }
  });

  it("no ODM or packaging company claims the shelf reads its revenue", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (c.tier === "odm_oem" || c.tier === "packaging") {
        expect(c.channelMateriality, `${c.nameEn}`).toBe("not_applicable");
      }
    }
  });
});

/**
 * The IPO chip is decided by the DECLARED `ipoState`, never by the prose in
 * `ipoStatus`. It used to be sniffed out of that prose for "filed" /
 * "preparing" / "announced", which failed in both directions on this very map:
 * "PE-owned — no announced IPO" rendered Purito as a pending listing, and
 * Craver's "own Japan listing plan reported 2026-04" collapsed into the same
 * state as a company that had explicitly declined to list.
 *
 * The keyword test survives here as a LINT — not to decide anything, but to
 * catch prose and enum drifting apart, which is the one way the pair can still
 * mislead.
 */
describe("listing state is declared, and the prose agrees with it", () => {
  const PENDING = /filed|preparing|announced/i;
  const stripNegated = (t: string) =>
    t.replace(/\b(?:no|not|never|without)\b[^,;.]*?\b(?:filed|preparing|announced)\b/gi, "");

  it("every unlisted company the map can name declares one", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (c.listed) {
        expect(c.ipoState, `${c.nameEn} is listed and should not carry one`).toBeUndefined();
        continue;
      }
      // The synthetic bucket is not a company and has no listing state.
      if (c.confidence === "unresolved") continue;
      expect(c.ipoState, `${c.nameEn}`).toBeTruthy();
    }
  });

  it("prose that survives its own negations agrees with the declared state", () => {
    for (const c of KBEAUTY_COMPANIES) {
      if (!c.ipoStatus) continue;
      const live = PENDING.test(stripNegated(c.ipoStatus));
      if (live) {
        expect(
          c.ipoState,
          `${c.nameEn}: "${c.ipoStatus}" reads as a live filing but declares ${c.ipoState}`,
        ).toBe("pending");
      } else {
        expect(
          c.ipoState,
          `${c.nameEn}: declares pending but "${c.ipoStatus}" does not say so`,
        ).not.toBe("pending");
      }
    }
  });

  it("a private owner with no listing plan never reads as ipo_pending", () => {
    for (const id of ["hi-nature", "loccitane", "rael", "cj-olive-young", "lnp-cosmetic", "memebox"]) {
      const c = KBEAUTY_COMPANIES.find((x) => x.id === id)!;
      const r = c.brands[0] ? resolveBrand(idx, c.brands[0].brand, "2026-09-20") : null;
      if (r) expect(r.expression, `${c.nameEn}: ${c.ipoStatus}`).not.toBe("ipo_pending");
    }
  });

  /** The distinction the enum exists for: a reported plan is not no plan. */
  it("keeps a reported listing plan distinct from no plan at all", () => {
    const craver = KBEAUTY_COMPANIES.find((c) => c.id === "craver")!;
    expect(craver.ipoState).toBe("exploring");
    const declined = KBEAUTY_COMPANIES.find((c) => c.id === "the-founders")!;
    expect(declined.ipoState).toBe("none");
    expect(craver.ipoState).not.toBe(declined.ipoState);
  });

  /** And the other one: a route that was shut is not a route never taken. */
  it("keeps a shut route distinct from no route", () => {
    for (const id of ["loccitane", "cj-olive-young", "lnp-cosmetic"]) {
      expect(KBEAUTY_COMPANIES.find((c) => c.id === id)!.ipoState, id).toBe("blocked");
    }
  });
});
