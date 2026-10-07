import { describe, expect, it } from "vitest";
import {
  allBrandsAsOf,
  buildIndex,
  eraCovers,
  expressionOf,
  exposureOf,
  listedAncestor,
  normalizeBrand,
  readThroughCovers,
  resolveBrand,
  rightsCover,
  staleCompanies,
  weakestConfidence,
} from "../bridge";
import { KBEAUTY_COMPANIES } from "../universe";
import type { Company } from "../types";

/** Fixtures exercise the LOGIC. The real universe map is guarded separately in
 *  universe.test.ts so a factual correction never breaks the engine's tests. */
const LISTED: Company = {
  id: "acme",
  nameKo: "에이크미",
  nameEn: "Acme Beauty",
  ticker: "111111.KS",
  listed: true,
  tier: "brand_owner",
  confidence: "verified",
  brands: [
    { brand: "AcmeGlow", aliases: ["Acme Glow", "acmeglow"], confidence: "verified" },
    // Acquired mid-history: two eras, the earlier one closed.
    { brand: "Moved", from: "2025-06-01", confidence: "verified" },
  ],
};

const PRIOR_OWNER: Company = {
  id: "oldco",
  nameKo: "올드코",
  nameEn: "OldCo",
  ticker: "222222.KQ",
  listed: true,
  tier: "brand_owner",
  confidence: "verified",
  brands: [{ brand: "Moved", to: "2025-06-01", confidence: "verified" }],
};

const ASSOCIATE: Company = {
  id: "assoc",
  nameKo: "어소시에이트",
  nameEn: "Assoc Corp",
  ticker: "333333.KS",
  listed: true,
  tier: "brand_owner",
  confidence: "verified",
  brands: [
    { brand: "MinorityBrand", stakePct: 30, consolidated: false, confidence: "likely" },
  ],
};

const PRIVATE_WITH_ODM: Company = {
  id: "privco",
  nameKo: "프라이브코",
  nameEn: "PrivCo",
  listed: false,
  ipoStatus: "no known plan",
  ipoState: "none",
  tier: "brand_owner",
  confidence: "verified",
  brands: [{ brand: "IndieHit", confidence: "verified" }],
  readThrough: [{ companyId: "odmco", relation: "odm", confidence: "likely", disclosed: true }],
};

const ODM: Company = {
  id: "odmco",
  nameKo: "오디엠코",
  nameEn: "OdmCo",
  ticker: "444444.KS",
  listed: true,
  tier: "odm_oem",
  confidence: "verified",
  brands: [],
};

const IPO_PENDING: Company = {
  id: "ipoco",
  nameKo: "아이피오코",
  nameEn: "IpoCo",
  listed: false,
  ipoStatus: "filed 2026-03",
  ipoState: "pending",
  tier: "brand_owner",
  confidence: "verified",
  brands: [{ brand: "SoonPublic", confidence: "verified" }],
};

const UNRESOLVED: Company = {
  id: "unkco",
  nameKo: "미상",
  nameEn: "Unknown",
  listed: false,
  tier: "brand_owner",
  confidence: "unresolved",
  brands: [{ brand: "OrphanBrand", confidence: "unresolved" }],
};

const ALL = [LISTED, PRIOR_OWNER, ASSOCIATE, PRIVATE_WITH_ODM, ODM, IPO_PENDING, UNRESOLVED];
const idx = buildIndex(ALL);
const TODAY = "2026-07-25";

describe("normalizeBrand", () => {
  it("collapses the punctuation that varies across product titles", () => {
    expect(normalizeBrand("d'Alba")).toBe(normalizeBrand("dAlba"));
    expect(normalizeBrand("d'Alba")).toBe(normalizeBrand("d alba"));
    expect(normalizeBrand("ma:nyo")).toBe(normalizeBrand("manyo"));
    expect(normalizeBrand("SKIN1004")).toBe("skin1004");
    expect(normalizeBrand(" Beauty of Joseon ")).toBe("beautyofjoseon");
  });

  it("keeps Hangul so Korean names remain matchable", () => {
    expect(normalizeBrand("조선미녀")).toBe("조선미녀");
  });

  it("does not collapse genuinely different brands together", () => {
    expect(normalizeBrand("Anua")).not.toBe(normalizeBrand("Anua Beauty"));
  });
});

describe("expression", () => {
  it("listed + consolidated = direct", () => {
    expect(resolveBrand(idx, "AcmeGlow", TODAY)!.expression).toBe("direct");
  });

  it("minority, non-consolidated stake = diluted (revenue does not land in the top line)", () => {
    const r = resolveBrand(idx, "MinorityBrand", TODAY)!;
    expect(r.expression).toBe("diluted");
    expect(r.tickers).toEqual(["333333.KS"]);
  });

  it("private owner = none_private, but reads through to its listed ODM", () => {
    const r = resolveBrand(idx, "IndieHit", TODAY)!;
    expect(r.expression).toBe("none_private");
    expect(r.tickers).toEqual(["444444.KS"]); // the ODM, not the brand owner
    expect(r.readThrough?.[0].relation).toBe("odm");
  });

  it("a filed IPO is its own state, not lumped in with permanently private", () => {
    const r = resolveBrand(idx, "SoonPublic", TODAY)!;
    expect(r.expression).toBe("ipo_pending");
    expect(r.tickers).toEqual([]); // nothing to buy yet — an honest empty
  });

  it("unresolved ownership never masquerades as tradable", () => {
    const r = resolveBrand(idx, "OrphanBrand", TODAY)!;
    expect(r.expression).toBe("unresolved");
    expect(r.confidence).toBe("unresolved");
  });
});

describe("effective dating", () => {
  it("resolves to the owner that was true on the date, not today's owner", () => {
    expect(resolveBrand(idx, "Moved", "2025-01-01")!.company.id).toBe("oldco");
    expect(resolveBrand(idx, "Moved", "2026-01-01")!.company.id).toBe("acme");
  });

  it("the seam is half-open: the end date belongs to the NEW owner", () => {
    expect(resolveBrand(idx, "Moved", "2025-05-31")!.company.id).toBe("oldco");
    expect(resolveBrand(idx, "Moved", "2025-06-01")!.company.id).toBe("acme");
  });

  it("eraCovers handles open-ended eras on both sides", () => {
    expect(eraCovers({ brand: "x", confidence: "verified" }, "1999-01-01")).toBe(true);
    expect(eraCovers({ brand: "x", from: "2025-01-01", confidence: "verified" }, "2024-12-31")).toBe(false);
    expect(eraCovers({ brand: "x", to: "2025-01-01", confidence: "verified" }, "2025-01-01")).toBe(false);
  });
});

describe("resolution safety", () => {
  it("returns null for an unknown brand rather than guessing a parent", () => {
    expect(resolveBrand(idx, "TotallyUnknownBrand", TODAY)).toBeNull();
  });

  it("returns null when no era covers the date (never falls back to today)", () => {
    // "Moved" did not exist under any tracked owner before OldCo's era? Both
    // eras are open-ended backwards here, so use a brand with a bounded era.
    const bounded = buildIndex([
      {
        ...LISTED,
        brands: [{ brand: "Windowed", from: "2025-01-01", to: "2025-12-31", confidence: "verified" }],
      },
    ]);
    expect(resolveBrand(bounded, "Windowed", "2026-06-01")).toBeNull();
    expect(resolveBrand(bounded, "Windowed", "2024-06-01")).toBeNull();
    expect(resolveBrand(bounded, "Windowed", "2025-06-01")).not.toBeNull();
  });

  it("matches aliases exactly, never fuzzily", () => {
    expect(resolveBrand(idx, "Acme Glow", TODAY)!.company.id).toBe("acme");
    expect(resolveBrand(idx, "AcmeGlo", TODAY)).toBeNull(); // one letter off = no match
  });
});

describe("confidence", () => {
  it("takes the weakest link", () => {
    expect(weakestConfidence("verified", "uncertain")).toBe("uncertain");
    expect(weakestConfidence("verified", "verified")).toBe("verified");
    expect(weakestConfidence("likely", "unresolved")).toBe("unresolved");
  });

  it("a verified company with a likely brand link resolves as likely", () => {
    expect(resolveBrand(idx, "MinorityBrand", TODAY)!.confidence).toBe("likely");
  });
});

describe("universe views", () => {
  it("allBrandsAsOf lists each brand once, under its owner at that date", () => {
    const now = allBrandsAsOf(idx, TODAY).map((r) => `${r.brand}:${r.company.id}`);
    expect(now).toContain("Moved:acme");
    expect(now).not.toContain("Moved:oldco");

    const then = allBrandsAsOf(idx, "2025-01-01").map((r) => `${r.brand}:${r.company.id}`);
    expect(then).toContain("Moved:oldco");
    expect(then).not.toContain("Moved:acme");
  });

  it("flags rows past their review date so a stale badge cannot persist", () => {
    const rows = staleCompanies(
      [{ ...LISTED, reviewBy: "2026-01-01" }, { ...ODM, reviewBy: "2027-01-01" }],
      TODAY,
    );
    expect(rows.map((c) => c.id)).toEqual(["acme"]);
  });
});

/**
 * The index must carry every script the map is written in, and refuse a key
 * too short to name anything. Before katakana was kept here, every Japanese
 * trade name normalized to "" and was dropped silently — so the Japanese keys
 * the index claimed to carry were not there — while the mixed-script スム37
 * survived as the bare key "37", which any brand containing those digits could
 * have collided with.
 */
describe("index keys across scripts", () => {
  const idx = buildIndex(KBEAUTY_COMPANIES);

  it("resolves a Japanese trade name", () => {
    expect(resolveBrand(idx, "メディキューブ", "2026-09-20")?.brand).toBe("medicube");
    expect(resolveBrand(idx, "アヌア", "2026-09-20")?.brand).toBe("Anua");
  });

  it("still resolves a two-character Hangul name", () => {
    expect(resolveBrand(idx, "달바", "2026-09-20")?.brand).toBe("d'Alba");
    expect(resolveBrand(idx, "구달", "2026-09-20")?.brand).toBe("goodal");
  });

  it("never registers a stub that could collide", () => {
    expect(resolveBrand(idx, "37", "2026-09-20")).toBeNull();
    expect(resolveBrand(idx, "VT", "2026-09-20")).toBeNull();
    expect(resolveBrand(idx, "", "2026-09-20")).toBeNull();
  });

  it("keeps a mixed-script name whole", () => {
    expect(resolveBrand(idx, "スム37", "2026-09-20")?.brand).toBe("Su:m37");
  });
});

/**
 * READ-THROUGH SCOPE — the mis-attribution guard.
 *
 * A read-through is stored on the brand OWNER. Unfiltered, "Kolmar makes
 * Relief Sun" reaches every other brand that owner has, and puts Kolmar's
 * ticker on all of them as an exposure nobody disclosed. These tests pin the
 * filter in both directions: a scoped row must not leak, and an unscoped row
 * must still apply company-wide rather than vanishing.
 */
describe("read-through scope", () => {
  const OWNER: Company = {
    id: "owner-co",
    nameKo: "오너",
    nameEn: "Owner Co",
    listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner",
    confidence: "verified",
    brands: [
      { brand: "Scoped Brand", confidence: "verified" },
      { brand: "Other Brand", confidence: "verified" },
    ],
    readThrough: [
      {
        companyId: "maker",
        relation: "odm",
        brands: ["Scoped Brand"],
        skus: ["One Product"],
        confidence: "verified",
        disclosed: true,
      },
      {
        companyId: "seller",
        relation: "distributor",
        from: "2026-05-01",
        confidence: "verified",
        disclosed: true,
      },
    ],
  };
  const MAKER: Company = {
    id: "maker", nameKo: "메이커", nameEn: "Maker Co", ticker: "222222.KS",
    listed: true, tier: "odm_oem", confidence: "verified", brands: [],
  };
  const SELLER: Company = {
    id: "seller", nameKo: "셀러", nameEn: "Seller Co", ticker: "333333.KQ",
    listed: true, tier: "distributor", confidence: "verified", brands: [],
  };
  const idx = buildIndex([OWNER, MAKER, SELLER]);

  it("reaches the brand it was disclosed for", () => {
    const r = resolveBrand(idx, "Scoped Brand", "2026-09-20");
    expect(r?.readThrough?.map((x) => x.companyId)).toContain("maker");
    expect(r?.tickers).toContain("222222.KS");
  });

  it("does NOT reach the owner's other brands", () => {
    const r = resolveBrand(idx, "Other Brand", "2026-09-20");
    expect(r?.readThrough?.map((x) => x.companyId) ?? []).not.toContain("maker");
    expect(r?.tickers).not.toContain("222222.KS");
  });

  it("still applies an unscoped row to every brand", () => {
    for (const b of ["Scoped Brand", "Other Brand"]) {
      expect(resolveBrand(idx, b, "2026-09-20")?.readThrough?.map((x) => x.companyId)).toContain(
        "seller",
      );
    }
  });

  it("respects the dates a relation was true for", () => {
    const before = resolveBrand(idx, "Other Brand", "2026-04-30");
    expect(before?.readThrough).toBeUndefined();
    expect(before?.tickers).toEqual([]);
  });

  it("matches a brand name the way the index does, not by exact string", () => {
    expect(readThroughCovers(OWNER.readThrough![0], "scoped  brand", "2026-09-20")).toBe(true);
    expect(readThroughCovers(OWNER.readThrough![0], "Scoped Brands", "2026-09-20")).toBe(false);
  });
});

/**
 * The same guard against the REAL map: Kolmar's disclosure covers one Beauty of
 * Joseon sun stick, and Goodai owns three other brands it must not reach.
 */
describe("read-through scope against the live map", () => {
  const idx = buildIndex(KBEAUTY_COMPANIES);

  it("keeps Kolmar on Beauty of Joseon and off Goodai's other brands", () => {
    const boj = resolveBrand(idx, "Beauty of Joseon", "2026-09-20");
    expect(boj?.readThrough?.map((r) => r.companyId)).toContain("kolmar-korea");
    for (const other of ["TIRTIR", "Round Lab", "Skinfood"]) {
      const r = resolveBrand(idx, other, "2026-09-20");
      if (!r || r.company.id !== boj?.company.id) continue;
      expect(r.readThrough?.map((x) => x.companyId) ?? []).not.toContain("kolmar-korea");
    }
  });

  it("every scoped read-through names a brand its owner actually has", () => {
    for (const c of KBEAUTY_COMPANIES) {
      for (const rt of c.readThrough ?? []) {
        for (const b of rt.brands ?? []) {
          expect(
            c.brands.map((x) => normalizeBrand(x.brand)),
            `${c.id} scopes a read-through to "${b}", which it does not own`,
          ).toContain(normalizeBrand(b));
        }
      }
    }
  });
});

/**
 * PARENT CHAIN — the stronger ownership edge.
 *
 * Before it was walked, an unlisted owner with a consolidating listed group
 * above it resolved to ZERO tickers, while an unlisted owner with a 10%
 * equity-method associate resolved to one. The weaker relation was surfaced
 * and the stronger one dropped. CJ Olive Young is the live case.
 */
describe("parent chain", () => {
  const GROUP: Company = {
    id: "group", nameKo: "그룹", nameEn: "Group Ltd", ticker: "999999.KS",
    listed: true, tier: "conglomerate", confidence: "verified", brands: [],
  };
  const SUB: Company = {
    id: "sub", nameKo: "자회사", nameEn: "Sub Co", listed: false,
    ipoStatus: "no known plan",
    ipoState: "none",
    tier: "brand_owner", confidence: "verified",
    parent: { companyId: "group", stakePct: 51, consolidated: true, confidence: "verified" },
    brands: [{ brand: "SubBrand", confidence: "verified" }],
  };
  const idx = buildIndex([GROUP, SUB]);

  it("carries the listed group's ticker down to the brand", () => {
    const r = resolveBrand(idx, "SubBrand", "2026-09-20")!;
    expect(r.tickers).toEqual(["999999.KS"]);
    expect(r.expression).toBe("direct");
  });

  it("names the ancestor, so the ticker never implies the owner is listed", () => {
    const r = resolveBrand(idx, "SubBrand", "2026-09-20")!;
    expect(r.company.id).toBe("sub");
    expect(r.company.listed).toBe(false);
    expect(r.via?.id).toBe("group");
  });

  it("attenuates to diluted when a link is equity-method", () => {
    const assoc = { ...SUB, parent: { ...SUB.parent!, consolidated: false } };
    const r = resolveBrand(buildIndex([GROUP, assoc]), "SubBrand", "2026-09-20")!;
    expect(r.expression).toBe("diluted");
    expect(r.tickers).toEqual(["999999.KS"]);
  });

  it("respects the dates the parent actually held it", () => {
    const dated = { ...SUB, parent: { ...SUB.parent!, from: "2026-06-01" } };
    const i2 = buildIndex([GROUP, dated]);
    expect(resolveBrand(i2, "SubBrand", "2026-05-31")!.tickers).toEqual([]);
    expect(resolveBrand(i2, "SubBrand", "2026-06-01")!.tickers).toEqual(["999999.KS"]);
  });

  it("does not hang on a cycle in hand-maintained data", () => {
    const a: Company = { ...SUB, id: "a", parent: { companyId: "b", consolidated: true, confidence: "likely" } };
    const b: Company = { ...SUB, id: "b", brands: [], parent: { companyId: "a", consolidated: true, confidence: "likely" } };
    const i2 = buildIndex([a, b]);
    expect(listedAncestor(i2, a, "2026-09-20")).toBeNull();
  });

  it("takes the weakest confidence in the chain, not the brand's alone", () => {
    const weak = { ...SUB, parent: { ...SUB.parent!, confidence: "uncertain" as const } };
    expect(resolveBrand(buildIndex([GROUP, weak]), "SubBrand", "2026-09-20")!.confidence).toBe(
      "uncertain",
    );
  });

  /**
   * A two-hop chain must not launder a weak edge into a strong answer: the
   * weakness sits on the FIRST link, and only walking the whole chain finds it.
   */
  it("carries a weak link found deeper in the chain", () => {
    const MID: Company = {
      id: "mid", nameKo: "중간", nameEn: "Mid Co", listed: false, ipoStatus: "no known plan",
      ipoState: "none", tier: "conglomerate", confidence: "verified", brands: [],
      parent: { companyId: "group", stakePct: 80, consolidated: true, confidence: "verified" },
    };
    const child: Company = {
      ...SUB,
      parent: { companyId: "mid", stakePct: 60, consolidated: true, confidence: "uncertain" },
    };
    const r = resolveBrand(buildIndex([GROUP, MID, child]), "SubBrand", "2026-09-20")!;
    expect(r.via?.id).toBe("group");
    expect(r.confidence).toBe("uncertain");
  });

  it("stops at an equity-method link anywhere in the chain", () => {
    const MID: Company = {
      id: "mid", nameKo: "중간", nameEn: "Mid Co", listed: false, ipoStatus: "no known plan",
      ipoState: "none", tier: "conglomerate", confidence: "verified", brands: [],
      parent: { companyId: "group", stakePct: 30, consolidated: false, confidence: "verified" },
    };
    const child: Company = {
      ...SUB,
      parent: { companyId: "mid", stakePct: 100, consolidated: true, confidence: "verified" },
    };
    expect(resolveBrand(buildIndex([GROUP, MID, child]), "SubBrand", "2026-09-20")!.expression).toBe(
      "diluted",
    );
  });
});

describe("parent chain against the live map", () => {
  const idx = buildIndex(KBEAUTY_COMPANIES);

  it("lands CJ Olive Young's own brands on CJ Corp", () => {
    for (const b of ["Bring Green", "Wakemake"]) {
      const r = resolveBrand(idx, b, "2026-09-20")!;
      expect(r.company.id, b).toBe("cj-olive-young");
      expect(r.tickers, b).toEqual(["001040.KS"]);
      expect(r.expression, b).toBe("direct");
      expect(r.via?.id, b).toBe("cj-corp");
    }
  });

  it("every parent link points at a company that exists", () => {
    const ids = new Set(KBEAUTY_COMPANIES.map((c) => c.id));
    for (const c of KBEAUTY_COMPANIES) {
      if (c.parent) expect(ids, `${c.nameEn} → ${c.parent.companyId}`).toContain(c.parent.companyId);
    }
  });

  it("no company is its own ancestor", () => {
    for (const c of KBEAUTY_COMPANIES) {
      expect(() => listedAncestor(idx, c, "2026-09-20")).not.toThrow();
      let cur: Company | undefined = c;
      const seen = new Set<string>();
      while (cur?.parent) {
        expect(seen, `cycle at ${c.nameEn}`).not.toContain(cur.id);
        seen.add(cur.id);
        cur = KBEAUTY_COMPANIES.find((x) => x.id === cur!.parent!.companyId);
      }
    }
  });
});

/**
 * An inherited pending state must name its source. Without `pendingVia` the
 * board labelled SKIN1004 "IPO PENDING" while Craver, its owner, correctly read
 * "listing reported" one tab away — with no way to say the filing was Goodai's.
 */
describe("inherited IPO state names whose filing it is", () => {
  const idx = buildIndex(KBEAUTY_COMPANIES);

  it("points SKIN1004's pending state at Goodai, not at Craver", () => {
    const r = resolveBrand(idx, "SKIN1004", "2026-09-20")!;
    expect(r.expression).toBe("ipo_pending");
    expect(r.company.id).toBe("craver");
    expect(r.pendingVia?.id).toBe("goodai-global");
  });

  it("leaves it unset when the owner filed on its own account", () => {
    const r = resolveBrand(idx, "Beauty of Joseon", "2026-09-20")!;
    expect(r.expression).toBe("ipo_pending");
    expect(r.company.id).toBe("goodai-global");
    expect(r.pendingVia).toBeUndefined();
  });

  it("leaves it unset for a brand that is not pending at all", () => {
    expect(resolveBrand(idx, "COSRX", "2026-09-20")!.pendingVia).toBeUndefined();
    expect(resolveBrand(idx, "Bring Green", "2026-09-20")!.pendingVia).toBeUndefined();
  });

  /**
   * An INHERITED claim is only as good as the chain it came down. Reading the
   * owner's own confidence alone would present "the parent is preparing to
   * list, therefore this brand is a promotion watch" at the strength of the
   * brand record, while the link that makes the claim true is the weak one.
   */
  it("takes the chain's confidence for a pending state it did not declare", () => {
    const FILER: Company = {
      id: "filer", nameKo: "상장준비", nameEn: "Filer Co", listed: false,
      ipoStatus: "IPO preparing", ipoState: "pending", tier: "brand_owner",
      confidence: "verified", brands: [],
    };
    const child: Company = {
      id: "child", nameKo: "자회사", nameEn: "Child Co", listed: false,
      ipoStatus: "no known plan", ipoState: "none", tier: "brand_owner",
      confidence: "verified",
      parent: { companyId: "filer", stakePct: 70, consolidated: true, confidence: "uncertain" },
      brands: [{ brand: "ChildBrand", confidence: "verified" }],
    };
    const r = resolveBrand(buildIndex([FILER, child]), "ChildBrand", "2026-09-20")!;
    expect(r.expression).toBe("ipo_pending");
    expect(r.pendingVia?.id).toBe("filer");
    expect(r.confidence).toBe("uncertain");
  });
});

/**
 * TERRITORY. A brand whose rights are split resolves to its owner only on the
 * marketplaces inside that owner's territory. Without a marketplace the
 * question is about ownership (the Universe map, a profile), and the era
 * answers it — those surfaces print the territory beside it.
 */
describe("territory-scoped rights", () => {
  const SPLIT: Company = {
    id: "splitco",
    nameKo: "스플릿코",
    nameEn: "SplitCo",
    ticker: "333333.KS",
    listed: true,
    tier: "brand_owner",
    confidence: "verified",
    brands: [
      {
        brand: "Regional",
        confidence: "verified",
        rights: { markets: ["US", "JP"], territory: "Asia-Pacific and North America", source: "fixture" },
      },
    ],
  };
  const idx = buildIndex([SPLIT, LISTED]);

  it("resolves inside the territory and nowhere else", () => {
    expect(resolveBrand(idx, "Regional", "2026-09-20", "US")?.company.id).toBe("splitco");
    expect(resolveBrand(idx, "Regional", "2026-09-20", "JP")?.tickers).toEqual(["333333.KS"]);
    for (const m of ["UK", "DE", "FR", "ES"]) expect(resolveBrand(idx, "Regional", "2026-09-20", m), m).toBeNull();
  });

  it("answers the ownership question when no marketplace is asked", () => {
    expect(resolveBrand(idx, "Regional", "2026-09-20")?.company.id).toBe("splitco");
  });

  it("leaves unscoped brands resolving everywhere", () => {
    for (const m of ["US", "DE", "JP"]) expect(resolveBrand(idx, "AcmeGlow", "2026-09-20", m)?.company.id, m).toBe("acme");
  });

  it("gives no ticker to a slot outside the territory, whichever gate it came through", () => {
    const byName = resolveBrand(idx, "Regional", "2026-09-20");
    expect(exposureOf(byName, "US").ticker).toBe("333333.KS");
    expect(exposureOf(byName).ticker).toBe("333333.KS");
    expect(exposureOf(byName, "DE")).toEqual({});
    expect(exposureOf(resolveBrand(idx, "Regional", "2026-09-20", "DE"), "DE")).toEqual({});
  });

  it("rightsCover is open for unscoped eras and unknown markets", () => {
    const o = SPLIT.brands[0];
    expect(rightsCover(o, "US")).toBe(true);
    expect(rightsCover(o, "DE")).toBe(false);
    expect(rightsCover(o)).toBe(true);
    expect(rightsCover(LISTED.brands[0], "DE")).toBe(true);
  });
});

describe("territory against the live map", () => {
  const idx = buildIndex(KBEAUTY_COMPANIES);

  it("credits Physiogel to LG H&H on US and JP only", () => {
    for (const m of ["US", "JP"]) {
      const r = resolveBrand(idx, "Physiogel", "2026-10-07", m)!;
      expect(r.company.id, m).toBe("lg-hnh");
      expect(exposureOf(r, m).ticker, m).toBe("051900.KS");
    }
    for (const m of ["UK", "DE", "FR", "ES"]) {
      expect(resolveBrand(idx, "Physiogel", "2026-10-07", m), m).toBeNull();
      expect(exposureOf(resolveBrand(idx, "Physiogel", "2026-10-07"), m), m).toEqual({});
    }
  });

  it("still names LG H&H as Physiogel's owner on the map, with the territory", () => {
    const r = resolveBrand(idx, "Physiogel", "2026-10-07")!;
    expect(r.company.id).toBe("lg-hnh");
    expect(r.ownership.rights?.territory).toBe("Asia-Pacific and North America");
  });
});
