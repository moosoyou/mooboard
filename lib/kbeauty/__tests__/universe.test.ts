import { describe, expect, it } from "vitest";
import { KBEAUTY_COMPANIES, UNIVERSE_REVERIFIED, UNIVERSE_REVIEWED_ON } from "../universe";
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

  it("nothing is stale on the day of the October pass the header also names", () => {
    expect(staleCompanies(KBEAUTY_COMPANIES, UNIVERSE_REVERIFIED.on).map((c) => c.nameEn)).toEqual([]);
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

  /**
   * `from` is the audit's DEEMED ACQUISITION date. It used to be the first of
   * the month, which credited March 2025 to Goodai when Q1 2025 was not
   * consolidated at all.
   */
  it("TIRTIR consolidates from 2025-03-31, not from the Apr 2024 joint-venture stake", () => {
    // Before consolidation the brand must not resolve into Goodai's roll-up.
    expect(resolveBrand(idx, "TIRTIR", "2024-06-01")).toBeNull();
    expect(resolveBrand(idx, "TIRTIR", "2025-03-30")).toBeNull();
    expect(resolveBrand(idx, "TIRTIR", "2025-03-31")!.company.id).toBe("goodai-global");
    expect(resolveBrand(idx, "TIRTIR", TODAY)!.company.id).toBe("goodai-global");
  });

  /**
   * The "75% vs 100%" conflict this used to pin as `uncertain` is resolved by
   * the FY2025 audit: both are true, on different bases. Goodai HOLDS 75% of
   * the shares and a shareholder agreement over the rest sets its CONTROLLING
   * interest at 100%, so no minority interest is booked. The field carries
   * the 75% held; a future edit to 100% should be a decision, not a drift.
   */
  it("TIRTIR is verified at 75% held and consolidated, with the 100% control basis in the note", () => {
    const o = resolveBrand(idx, "TIRTIR", TODAY)!.ownership;
    expect(o.confidence).toBe("verified");
    expect(o.stakePct).toBe(75);
    expect(o.consolidated).toBe(true);
    expect(o.note).toMatch(/75%/);
    expect(o.note).toMatch(/100%/);
  });

  it("Goodai's 2024–25 acquisitions resolve only from their deemed acquisition dates", () => {
    for (const [brand, from, before] of [
      ["iUNIK", "2024-09-30", "2024-09-29"],
      ["Round Lab", "2025-08-31", "2025-08-30"],
      ["Skinfood", "2025-08-31", "2025-08-30"],
      ["Dr.nineteen", "2025-09-30", "2025-09-29"],
    ] as const) {
      expect(resolveBrand(idx, brand, before), `${brand} before ${from}`).toBeNull();
      expect(resolveBrand(idx, brand, from)?.company.id, `${brand} on ${from}`).toBe("goodai-global");
    }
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
    // resolved — to Wonik 032940.KQ and to House of Hur Korea, a consolidated
    // Goodai subsidiary. A brand leaving this list is the map improving, so
    // the list is expected to shrink.
    for (const b of ["B_LAB", "비랩"]) {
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
 * The October review: every row due by 2026-10-31 (39 of them) re-read against
 * DART/KIND filings, KIPRIS and brand seller-of-record footers, each claim
 * checked a second time before it was written (first pass 2026-09-29, second
 * 2026-09-30). The cases below are the ones where the old row was WRONG, not
 * merely thin — each is a date, basis or name a future edit could quietly
 * revert.
 */
describe("rows re-verified from primary records (2026-09-29/30)", () => {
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

  /**
   * Control passed in late November 2024 (both FY2025 audits deem the
   * acquisition 2024-11-30), not on the 2024-12-28 the row carried. And the
   * look-through is stated on ONE basis: 44.8% on issued shares. 45.9% is the
   * common-share basis the audits use for profit; both are consistent, and
   * the note names each so neither is mistaken for a rival figure.
   */
  it("Craver's parent link is dated from the 2024-11-30 control date, 44.8% look-through", () => {
    const craver = KBEAUTY_COMPANIES.find((c) => c.id === "craver")!;
    expect(craver.parent?.from).toBe("2024-11-30");
    expect(craver.parent?.lookThroughPct).toBe(44.8);
    expect(craver.parent?.confidence).toBe("verified");
    expect(craver.parent?.note).toMatch(/45\.9%/);
  });

  /**
   * Where Silicon2 holds a stake in a brand's owner AND buys the brand to
   * resell — and BOTH companies disclose the identical purchase figure — the
   * distribution link is its own read-through. It is the larger of the two
   * (87% of Oneand's revenue) and used to live only in a code comment.
   */
  it.each(["Pyunkang Yul", "heimish", "BENTON"])(
    "%s carries Silicon2's equity stake AND its disclosed distribution link, one ticker",
    (brand) => {
      const r = resolveBrand(idx, brand, TODAY)!;
      const rel = new Set((r.readThrough ?? []).filter((x) => x.companyId === "silicon2").map((x) => x.relation));
      expect([...rel].sort()).toEqual(["distributor", "equity_stake"]);
      expect(r.tickers).toEqual(["257720.KQ"]);
      expect(r.expression).toBe("none_private");
    },
  );
});

/**
 * Four rows OUTSIDE the October review that primary sources contradicted, each
 * against a row the review had just re-verified. Fixed from those primary reads
 * (DART audits, TONYMOLY's filings, Arencia's statutory labels) rather than
 * left showing as current until 2027.
 */
describe("rows outside the October review, corrected from primary filings (2026-09-30)", () => {
  /**
   * It was described as a JOINT VENTURE with no parent link, so the brand read
   * PRIVATE. Goodai's audits consolidate it (60.61% → 70.45%), and Goodai is
   * the listing candidate — so the brand inherits IPO PENDING and must say
   * whose filing that is.
   */
  it("House of Hur rolls into Goodai and inherits its pending listing, naming Goodai", () => {
    const hoh = KBEAUTY_COMPANIES.find((c) => c.id === "house-of-hur-korea")!;
    expect(hoh.parent?.companyId).toBe("goodai-global");
    expect(hoh.parent?.consolidated).toBe(true);
    // The stake changed inside the link's life, so no single level is stamped
    // on it (the Craver precedent).
    expect(hoh.parent?.stakePct).toBeUndefined();
    // Control dates from the Jan 2022 acquisition. The audit's "deemed
    // acquired 2023-01-01" is a first-year K-IFRS convention; dating the link
    // there would read every 2022 day as private.
    expect(hoh.parent?.from).toBe("2022-01-01");
    expect(hoh.ipoState).toBe("none");
    for (const d of ["2022-06-30", "2026-09-30"]) {
      const r = resolveBrand(idx, "House of Hur", d)!;
      expect(r.company.id, d).toBe("house-of-hur-korea");
      expect(r.expression, d).toBe("ipo_pending");
      expect(r.pendingVia?.id, d).toBe("goodai-global");
      expect(r.tickers, d).toEqual([]);
    }
  });

  /**
   * The leegeeham row says Leegeehaam consolidates I'm From's owner; this row
   * had no parent. 38.17% is the register's 38,172 of 100,000 shares — the
   * consolidated audit's printed 68,172 would imply 68%.
   */
  it("Lab & Company rolls into Leegeehaam at 38.17% from FY2025, and I'm From stays private", () => {
    const lab = KBEAUTY_COMPANIES.find((c) => c.id === "lab-and-company")!;
    expect(lab.parent).toMatchObject({
      companyId: "leegeeham", stakePct: 38.17, consolidated: true, from: "2025-01-01",
    });
    expect(lab.parent?.note).toMatch(/68,172/);
    // Leegeehaam is unlisted with no plan, so the new edge changes the
    // structure a reader sees, not the brand's tradability.
    const r = resolveBrand(idx, "I'm From", "2026-09-30")!;
    expect(r.company.id).toBe("lab-and-company");
    expect(r.expression).toBe("none_private");
    expect(r.tickers).toEqual([]);
    expect(r.via).toBeUndefined();
    expect(r.pendingVia).toBeUndefined();
  });

  /**
   * "Runs its own plant" was false and was why Arencia carried no read-through.
   * TONYMOLY's own filings name Arencia products among its OEM/ODM output from
   * Q1 2026 (not in FY2025), so that link is verified and dated; Cosmecca and
   * Kolmar appear only on Arencia's statutory labels, so theirs are `likely`.
   */
  it("Arencia reads through to the three listed makers its labels and TONYMOLY's filings name", () => {
    const arencia = KBEAUTY_COMPANIES.find((c) => c.id === "arencia")!;
    const tm = arencia.readThrough!.find((x) => x.companyId === "tonymoly")!;
    expect(tm).toMatchObject({ relation: "odm", confidence: "verified", disclosed: true, from: "2026-01-01" });
    expect(tm.brands).toEqual(["Arencia"]);
    expect(tm.skus).toContain("NAD+ Booster Shot");
    for (const id of ["cosmecca", "kolmar-korea"]) {
      const rt = arencia.readThrough!.find((x) => x.companyId === id)!;
      expect(rt.relation, id).toBe("odm");
      expect(rt.confidence, id).toBe("likely");
      expect(rt.skus?.length, id).toBeGreaterThan(0);
    }
    expect(arencia.revenueNote).not.toMatch(/runs its own plant/i);

    const now = resolveBrand(idx, "Arencia", "2026-09-30")!;
    expect(now.expression).toBe("none_private");
    expect([...now.tickers].sort()).toEqual(["161890.KS", "214420.KS", "241710.KQ"]);
    // Before the first filing that names it, TONYMOLY is not a read-through.
    const before = resolveBrand(idx, "Arencia", "2025-12-31")!;
    expect(before.tickers).not.toContain("214420.KS");
  });

  /**
   * L&P sold CONTROL of Manyo, not its whole interest (it rolled ₩70bn into
   * the buyer). But its interest runs UP into a listed company, which is the
   * opposite of a read-through — so neither row may link the two.
   */
  it("L&P's retained Manyo interest is not modelled as a read-through or a parent", () => {
    const lnp = KBEAUTY_COMPANIES.find((c) => c.id === "lnp-cosmetic")!;
    const manyo = KBEAUTY_COMPANIES.find((c) => c.id === "manyo")!;
    expect(lnp.readThrough).toBeUndefined();
    expect(lnp.parent).toBeUndefined();
    expect(manyo.parent).toBeUndefined();
    expect(lnp.revenueNote).toMatch(/36\.63%/);
    expect(lnp.revenueNote).not.toMatch(/sold out/i);
    const r = resolveBrand(idx, "Mediheal", "2026-09-30")!;
    expect(r.company.id).toBe("lnp-cosmetic");
    expect(r.tickers).toEqual([]);
  });
});

/**
 * New matcher keys from the October review. Each was run over every banked
 * title with main's matcher and the new one (see the commit for the counts):
 * that corpus check is what licenses a new key. These cases only pin that each
 * key lands on the brand it was added for — and that the names deliberately
 * denied to the matcher stay denied.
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
    ["포맨트 시그니처 퍼퓸 샴푸", "apr"],
    ["엔디와이 로고 후드", "apr"],
    ["NERDY Logo Hoodie", "apr"],
    ["달바 시그니처 미스트 세럼", "dalba-global"],
    ["비거너리 효소 30포", "dalba-global"],
    ["LG Pra.L Derma LED Mask", "lg-hnh"],
    ["프라엘 더마쎄라 부스터", "lg-hnh"],
    ["iUNIK Tea Tree Relief Serum 50ml", "goodai-global"],
    ["아이유닉 센텔라 세럼", "goodai-global"],
    ["닥터나인틴 리페어 크림", "goodai-global"],
    ["IDENEL Hydro Mask 5 sheets", "craver"],
    ["프롬랩스 탈모 샴푸", "the-founders"],
    ["jmella In France Hair Perfume Shampoo", "gp-club"],
    ["제이멜라 퍼퓸 샴푸", "gp-club"],
    ["Dear.A Cream Shampoo 500ml", "the-pure-lab"],
    ["디어에이 크림 샴푸", "the-pure-lab"],
    ["프리모먼트 바디워시", "the-pure-lab"],
  ])("%s → %s", (title, companyId) => {
    expect(owner(title)).toBe(companyId);
  });

  /** The longer Korean name wins over the parent brand's 달바 — same company,
   *  so no ticker moves, but the line the slot belongs to is now named. */
  it("달바 시그니처 lands on d'Alba Signature, not on d'Alba", () => {
    expect(attributeTitle("달바 시그니처 미스트 세럼", ALIASES)?.brand).toBe("d'Alba Signature");
    expect(attributeTitle("달바 화이트 트러플 미스트", ALIASES)?.brand).toBe("d'Alba");
  });

  /**
   * Real names the matcher is DENIED, on the Beyond/LUNA rule. NDY is a bare
   * three-letter acronym for an apparel line; "free moment" is an ordinary
   * English phrase. 포멘트 was a misspelled key that never matched anything
   * and is gone — the brand's own spelling, 포맨트, replaced it.
   */
  it.each([
    "NDY Crew Neck Sweatshirt",
    "A free moment of calm: lavender bath salts",
    "포멘트 시그니처 퍼퓸",
  ])("does not attribute %s", (title) => {
    expect(owner(title)).toBeUndefined();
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
 * larger one. Benton's stake RISING (22.48% → 25%) is the same shape in the
 * other direction. Pyunkang's and Oneand's rows date from when the
 * relationship STARTED, where absence before the date is correct.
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

  /**
   * The boundary is the CLOSING — the shares moved on 2025-11-20 — not the
   * 2025-10-17 board resolution, the same decision-vs-closing rule the AMUSE
   * date follows. Dating it from the board meeting read five weeks of a stake
   * Silicon2 still held as already sold.
   */
  it("does not let the two eras overlap, and cuts over on the 2025-11-20 transfer", () => {
    const rows = picton.readThrough!.filter((r) => r.companyId === "silicon2");
    expect(rows).toHaveLength(2);
    const onCut = rows.filter((r) => (!r.from || "2025-11-20" >= r.from) && (!r.to || "2025-11-20" < r.to));
    expect(onCut, "exactly one era covers the boundary date").toHaveLength(1);
    expect(resolveBrand(idx, "TOCOBO", "2025-10-17")?.readThrough?.[0].stakePct).toBe(32.52);
    expect(resolveBrand(idx, "TOCOBO", "2025-11-19")?.readThrough?.[0].stakePct).toBe(32.52);
    expect(resolveBrand(idx, "TOCOBO", "2025-11-20")?.readThrough?.[0].stakePct).toBe(14.7);
  });

  /**
   * Benton was carried as 25% "since 2016". Silicon2's own Q3 2021 report
   * shows 580,000 shares (22.48% at 2021-01-01) until a second tranche on
   * 2021-01-05. The earlier level is observed only at 2021-01-01, so that era
   * is `likely`, not `verified` — an inferred percentage says so.
   */
  it("Benton reads 22.48% before the 2021-01-05 tranche and 25% after, one era per day", () => {
    const stake = (d: string) =>
      resolveBrand(idx, "BENTON", d)?.readThrough?.find((x) => x.relation === "equity_stake");
    expect(stake("2020-06-01")?.stakePct).toBe(22.48);
    expect(stake("2020-06-01")?.confidence).toBe("likely");
    expect(stake("2021-01-04")?.stakePct).toBe(22.48);
    expect(stake("2021-01-05")?.stakePct).toBe(25);
    expect(stake(TODAY)?.confidence).toBe("verified");
    expect(stake("2016-11-24")).toBeUndefined();
    const benton = KBEAUTY_COMPANIES.find((c) => c.id === "benton")!;
    const eq = benton.readThrough!.filter((r) => r.relation === "equity_stake");
    expect(eq.filter((r) => (!r.from || "2021-01-05" >= r.from) && (!r.to || "2021-01-05" < r.to))).toHaveLength(1);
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

  /**
   * A note gives the REASON for the label and never a shelf fact: who
   * charted, where, on how many days, at what rank. Written by hand, those go
   * stale within weeks — "only COSRX has ever charted, and only in Germany"
   * stood beside four Amorepacific brands in six markets, and "not one of its
   * fifteen brands has charted" beside LG H&H's VDL on Japan's Makeup ladder.
   * The profile reads those facts live from the banked ladders
   * (shelfPresence.ts); this keeps them out of the prose.
   *
   * A brand's note counts too: it is the chip's tooltip on every profile and
   * in Search. "Charting 27 of 30 observed days in ES/FR at best rank #13"
   * sat on Erborian while it held a Spanish Beauty slot on all 76 days read,
   * and "found charting live at US #77 … during QA" on Dr.Melaxin, last in a
   * US slot on 1 Aug and in Germany since.
   */
  it("a note never states a shelf fact that can go stale", () => {
    const SHELF_FACT =
      /\bchart(?:s|ed|ing)?\b|\bladders?\b|\bobserved\b|\bbest rank\b|#\d|\b\d+ of \d+\b|\blistings?\b|\bdebut|\bbanked\b|\bprobe\b|\b(?:two|three|four|five|six|both|all|every) (?:markets|marketplaces)\b|\bin the (?:\w+ )?top[ -]?\d+\b|\btop[ -]?\d+\b[^.]*\bslots?\b|\bduring QA\b/i;
    let brandNotes = 0;
    for (const c of KBEAUTY_COMPANIES) {
      if (c.channelNote) expect(c.channelNote, c.nameEn).not.toMatch(SHELF_FACT);
      for (const b of c.brands) {
        if (!b.note) continue;
        expect(b.note, `${c.nameEn} · ${b.brand}`).not.toMatch(SHELF_FACT);
        brandNotes++;
      }
    }
    expect(brandNotes).toBeGreaterThan(20);
  });

  it("a note never reads a slot as demand or sales (the agreed Amazon framing, 21 Oct 2026)", () => {
    // Cosmax's note called a customer's slots "a demand read", Genic's a Biodance slot "demand for its owner": a slot is a
    // place in Amazon's ranking, never demand, sales or market share.
    // "A real read" (Dongkook), "slots read … the business" (Amorepacific, LG H&H), "its read is indirect" (Amorepacific Holdings)
    // and "a customer's shelf move" (four ODMs) framed a slot as a reading of the business or a customer's revenue; "its Amazon
    // slots show one channel of the business" (Amorepacific, LG H&H, round 1's swap for "read") said the same with another verb.
    const SALES_READ = /\bdemand\b|\bbest[- ]selling\b|\bsells? most\b|\bmarket share\b|\bsales growth\b|\breal read\b|\bshelf move\b|\bslots read\b|\bslots show\b|\bits read\b|\bread is\b/i;
    for (const c of KBEAUTY_COMPANIES) {
      if (c.channelNote) expect(c.channelNote, c.nameEn).not.toMatch(SALES_READ);
      for (const b of c.brands) if (b.note) expect(b.note, `${c.nameEn} · ${b.brand}`).not.toMatch(SALES_READ);
    }
    expect(KBEAUTY_COMPANIES.find((c) => c.id === "cosmax")!.channelNote).toBe(
      "An ODM earns manufacturing margin on its customers' products. A customer's Amazon slots are places in Amazon's ranking, not sales, and never revenue for this ticker.",
    );
    for (const c of KBEAUTY_COMPANIES.filter((x) => x.tier === "odm_oem")) expect(c.channelNote, c.nameEn).toMatch(/places? in Amazon's ranking[^.]*not sales/);
    // The channel is a part of the business; the slots are places in a ranking — said of each, never "its slots show" a part of it.
    expect(KBEAUTY_COMPANIES.find((c) => c.id === "amorepacific")!.channelNote).toContain(
      "through channels this shelf cannot see. Amazon is one channel of the business; its slots there are places in Amazon's ranking, not sales.",
    );
    expect(KBEAUTY_COMPANIES.find((c) => c.id === "lg-hnh")!.channelNote).toContain(
      "duty-free included. Amazon is a small part of the business, and its slots there are places in Amazon's ranking, not sales.",
    );
    // The notes speak of the channel, never of the board's slots as a lens on a ticker ("the wrong lens for this ticker" implied a right one elsewhere).
    for (const c of KBEAUTY_COMPANIES) if (c.channelNote) expect(c.channelNote, c.nameEn).not.toMatch(/wrong lens|shelf weighs/);
    expect(KBEAUTY_COMPANIES.find((c) => c.id === "pfd")!.channelNote).toBe(
      "A small company whose main brand, Mizon, sells abroad with Amazon among its shelves, so Amazon matters more to it than to a large group.",
    );
  });

  it("CJ Olive Young's note no longer says the shelf cannot see it: its house brand BIOHEAL BOH is attributed (2026-10-21)", () => {
    const cj = KBEAUTY_COMPANIES.find((c) => c.id === "cj-olive-young")!;
    expect(cj.brands.some((b) => b.brand === "BIOHEAL BOH")).toBe(true);
    expect(cj.channelMateriality).toBe("not_applicable");
    expect(cj.channelNote).toBe(
      "Korea's dominant beauty retailer and the channel most private brands on this board sell through. Its business runs mainly through its own stores and online mall. Amazon is judged not to be a channel the retailer relies on, though its house brands can hold Amazon slots — places in Amazon's ranking, not sales. Here so the retail tier is not left empty.",
    );
    // Its last sentence says why the row is here, with no "that" left pointing back at the slots.
    expect(cj.channelNote).not.toMatch(/say that out loud/);
    // The note agrees with the declared label ('not this channel'), never with 'shelf minor' ("a small side"), and words it as a judgement;
    // "a declared judgement" itself is said beside every note (the profile, the chip), so the note no longer repeats it.
    // "Judged not to be", as the label's own title words it ("judged not a channel"): "not judged" read as no judgement made, under
    // "a declared judgement". The house brands' slots follow "though", a concession: after a colon they read as the reason.
    expect(cj.channelNote).toContain("Amazon is judged not to be a channel the retailer relies on, though its house brands can hold Amazon slots");
    expect(cj.channelNote).not.toMatch(/not judged|relies on:/);
    expect(cj.channelNote).not.toMatch(/does not meaningfully sell/);
    expect(cj.channelNote).not.toMatch(/small side|small part/);
    expect(cj.channelNote).not.toMatch(/cannot see/);
    // "Mainly": its house brands also sell through third-party marketplaces (BIOHEAL BOH's official Qoo10 store; Amazon.co.jp B0D82F2CXR).
    expect(cj.channelNote).not.toMatch(/Its business is its own stores/);
    // "Small" is said of Amazon as a channel, never of the slots: a place in a ranking is not a part of the business.
    expect(cj.channelNote).not.toMatch(/those are places/);
  });

  it("Amorepacific Holdings' note says how its brands reach Amazon, never that its slots are a read of it, nor 'indirect' beside its DIRECT chip", () => {
    const h = KBEAUTY_COMPANIES.find((c) => c.id === "amorepacific-holdings")!;
    expect(h.channelMateriality).toBe("minor");
    // The reason for "minor" first, worded as a judgement; the counting rule after it, a sentence of its own, so the
    // "a declared judgement" marker beside the note no longer sits on the rule alone.
    expect(h.channelNote).toBe(
      "A holding company: most of its revenue is that of Amorepacific Corp, the operating company it consolidates, and Amazon is judged a minor channel for that business, about half of whose revenue is booked in Korea. Its own brands here, such as Innisfree, sit in subsidiaries it consolidates, so their slots count for\u00a0002790.KS.",
    );
    // The same reason as the opco's own note gives for its "shelf minor".
    const opco = KBEAUTY_COMPANIES.find((c) => c.id === "amorepacific")!;
    expect(opco.channelMateriality).toBe("minor");
    expect(opco.channelNote).toContain("About half of its revenue is booked in Korea");
    expect(h.channelNote).not.toMatch(/indirect/);
    // Credited as the scorecard credits them (DIRECT · listed, consolidated) and as the presence line under the note says ("Its own brands only"):
    // never "not the holding company's own". The opco's brands are named by that presence line, so the note does not repeat it.
    expect(h.channelNote).not.toMatch(/not the holding company's own|those subsidiaries'|090430/);
    // The board credits each company with its own brands: Innisfree is Holdings', and the opco is a consolidated child of it.
    expect(h.brands.some((b) => b.brand === "Innisfree" && b.consolidated)).toBe(true);
    expect(KBEAUTY_COMPANIES.find((c) => c.ticker === "090430.KS")!.parent).toMatchObject({ companyId: "amorepacific-holdings", consolidated: true });
  });

  it("a channel note naming a brand whose link to the company is reported, not disclosed, says so", () => {
    // Genic's note said "any Biodance slot is Genic's customer's demand" — as fact — beside a map that marks the link
    // (Beauty Selection's readThrough to Genic, disclosed: false) "reported, not disclosed".
    for (const owner of KBEAUTY_COMPANIES)
      for (const rt of owner.readThrough ?? []) {
        if (rt.disclosed) continue;
        const target = KBEAUTY_COMPANIES.find((c) => c.id === rt.companyId);
        const named = owner.brands.filter((b) => target?.channelNote?.includes(b.brand));
        if (named.length) expect(target!.channelNote, `${target!.nameEn} · ${owner.nameEn}`).toMatch(/reported, not disclosed/);
      }
    expect(KBEAUTY_COMPANIES.find((c) => c.id === "genic")!.channelNote).toBe(
      "ODM — Genic is reported, not disclosed, to make Biodance masks; a Biodance slot is a place in Amazon's ranking held by its owner, Beauty Selection: not sales, and not Genic's revenue.",
    );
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
    const noPlan = KBEAUTY_COMPANIES.find((c) => c.id === "the-founders")!;
    expect(noPlan.ipoState).toBe("none");
    expect(craver.ipoState).not.toBe(noPlan.ipoState);
  });

  /** And the other one: a route that was shut is not a route never taken. */
  it("keeps a shut route distinct from no route", () => {
    for (const id of ["loccitane", "cj-olive-young", "lnp-cosmetic"]) {
      expect(KBEAUTY_COMPANIES.find((c) => c.id === id)!.ipoState, id).toBe("blocked");
    }
  });
});

/**
 * TERRITORY-SCOPED RIGHTS (2026-10-07). The alias table is flattened across
 * eras with no date, so a brand's territory must be the same on every era of
 * it: an unscoped era would let the name match everywhere again.
 */
describe("brand rights split by territory", () => {
  const scoped = KBEAUTY_COMPANIES.flatMap((c) => c.brands.filter((b) => b.rights).map((b) => ({ c, b })));

  it("is declared for Physiogel alone, on US and JP", () => {
    expect(scoped.map(({ c, b }) => `${c.id}/${b.brand}`)).toEqual(["lg-hnh/Physiogel"]);
    const r = scoped[0].b.rights!;
    expect([...r.markets]).toEqual(["US", "JP"]);
    expect(r.territory).toBe("Asia-Pacific and North America");
    expect(r.source).toMatch(/20200814000577/);
    expect(r.elsewhere).toMatch(/Klinge Pharma/);
    expect(r.elsewhere).toMatch(/Aristo Pharma/);
  });

  it("scopes every era of a scoped brand the same way", () => {
    for (const { b } of scoped) {
      const eras = KBEAUTY_COMPANIES.flatMap((c) => c.brands).filter(
        (x) => normalizeBrand(x.brand) === normalizeBrand(b.brand),
      );
      for (const e of eras) expect(e.rights?.markets, `${e.brand} ${e.from ?? ""}`).toEqual(b.rights!.markets);
    }
  });

  /**
   * ONE WORDING, AS FILED. The territory reaches the reader twice — Reference ›
   * About the data prints `rights.territory`, and the map chip's hover text
   * prints the brand's note — and the note used to say "Asia + North America"
   * (the press release's shorter form) beside a Reference line saying
   * "Asia-Pacific and North America".
   */
  it("states the territory in one wording, the filed one, in the note as in the rights", () => {
    for (const { b } of scoped) expect(b.note, b.brand).toContain(b.rights!.territory);
    const physiogel = scoped.find(({ b }) => b.brand === "Physiogel")!.b;
    expect(physiogel.note).toMatch(/^Asia-Pacific and North America rights only \(as filed\)/);
    for (const text of [physiogel.note!, physiogel.rights!.territory]) {
      expect(text).not.toMatch(/Asia \+ North America|\bAsia and North America/);
    }
  });

  it("states a territory and a source for every scope", () => {
    for (const { b } of scoped) {
      expect(b.rights!.markets.length, b.brand).toBeGreaterThan(0);
      expect(b.rights!.territory, b.brand).not.toBe("");
      expect(b.rights!.source, b.brand).not.toBe("");
    }
  });
});

/**
 * The matcher's denied names, pinned so the list stays deliberate: every entry
 * here is a real name of the brand, kept on record, that ordinary copy or
 * another company's product also writes. Adding one is a decision; so is
 * removing one.
 */
describe("denied names", () => {
  it("are exactly these", () => {
    const denied = KBEAUTY_COMPANIES.flatMap((c) => c.brands.flatMap((b) => (b.neverMatch ?? []).map((n) => `${b.brand}: ${n}`))).sort();
    expect(denied).toEqual([
      "AMUSE: AMUSE",
      "B_LAB: B_LAB",
      "Beyond: Beyond",
      "Free Moment: Free Moment",
      "Happy Bath: Happy Bath",
      "It's Skin: It's Skin",
      "LUNA: LUNA",
      "LUNA: 루나",
      "NDY: NDY",
      "Real Barrier: Real Barrier",
      "Skinfood: Skinfood",
      "TORRIDEN: Dive-In",
    ]);
  });
});

describe("the November review (2026-11-21)", () => {
  const co = (id: string) => KBEAUTY_COMPANIES.find((c) => c.id === id)!;

  it("dates hince's two eras by the option: 75% to 2026-11-10, 100% from that day", () => {
    expect(resolveBrand(idx, "hince", "2026-11-09")?.ownership.stakePct).toBe(75);
    expect(resolveBrand(idx, "hince", "2026-11-10")?.ownership.stakePct).toBe(100);
    expect(resolveBrand(idx, "hince", "2026-11-10")?.company.id).toBe("lg-hnh");
  });

  it("carries It's Hanbul's NeoPharm stake on the ex-treasury basis the note names", () => {
    expect(co("neopharm").parent).toMatchObject({ companyId: "its-hanbul", stakePct: 43.16, consolidated: true, from: "2017-05-01" });
    expect(co("neopharm").parent!.note).toContain("6,751,100 of 15,641,256");
  });

  it("resolves MEDITHERAPY, Dr.Melaxin and LAKA to the companies that sell them, and leaves only B_LAB unresolved", () => {
    expect(resolveBrand(idx, "MEDITHERAPY", "2026-11-21")?.company.id).toBe("meditherapy");
    expect(resolveBrand(idx, "Dr.Melaxin", "2026-11-21")?.company.id).toBe("brand501");
    expect(resolveBrand(idx, "Dr.Melaxin", "2026-11-21")?.confidence).toBe("likely");
    for (const b of ["LAKA", "라카"]) {
      const r = resolveBrand(idx, b, "2026-11-21")!;
      expect(r.company.id, b).toBe("laka-cosmetics");
      expect(r.expression, b).toBe("none_private");
      expect(r.tickers, b).toEqual([]);
    }
    expect(co("unresolved-indie").brands.map((b) => b.brand)).toEqual(["B_LAB"]);
  });

  it("states LAKA's holders only as filed and dated: the 2025-12-31 audit table, then Kolmar Korea's H1 2026 disposal", () => {
    const n = co("laka-cosmetics").revenueNote!;
    expect(n).toContain("Holders at 2025-12-31: 이지철 67.00%, 이동하 21.84%, 최봉조 6.16% and Kolmar Korea 5.00% (2,240 shares)");
    expect(n).toContain("disposed of by 2026-06-30, to a buyer it does not name");
    expect(n).toContain("BRN 763-87-00999");
    // No filing names who bought Goodai's 93.62%, and no filing gives a month for it.
    expect(n).not.toMatch(/Aug 2025|95%/);
    expect(JSON.stringify(KBEAUTY_COMPANIES)).not.toContain("new owner not established");
  });

  it("says the Marubeni tender for iFamily SC failed, and keeps the press-only Craver purchase out", () => {
    expect(co("ifamily-sc").revenueNote).toContain("It FAILED: 3,084,986 shares (18.5%) were tendered");
    expect(JSON.stringify(co("craver"))).not.toMatch(/77\.81|24\.60/);
  });
});
