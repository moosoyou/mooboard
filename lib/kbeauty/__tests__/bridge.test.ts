import { describe, expect, it } from "vitest";
import {
  allBrandsAsOf,
  buildIndex,
  eraCovers,
  expressionOf,
  normalizeBrand,
  resolveBrand,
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
