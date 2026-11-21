import { describe, expect, it } from "vitest";
import {
  ALL_MIN_MEMBERS,
  BASKET_EXCLUSIONS,
  BASKET_MEMBERS,
  benchmarkFor,
  INDEX_BASE_DATE,
  isKrxTicker,
  resolvedMembers,
  SUB_BASKETS,
} from "../equityBasket";
import { KBEAUTY_COMPANIES } from "../universe";
import { expressionOf } from "../bridge";

/**
 * The declared membership of the K-beauty equity index. These tests are the
 * rules in executable form: every listed company judged, one ticker per
 * parent chain, no diluted exposure in the headline, and every member backed
 * by a listed company in the universe map.
 */

const byId = new Map(KBEAUTY_COMPANIES.map((c) => [c.id, c]));
const memberIds = new Set(BASKET_MEMBERS.map((m) => m.companyId));

describe("every listed company is judged, exactly once", () => {
  it("as a member or a named exclusion — adding a listed company without a decision fails here", () => {
    const listed = KBEAUTY_COMPANIES.filter((c) => c.listed).map((c) => c.id).sort();
    const judged = [...BASKET_MEMBERS.map((m) => m.companyId), ...BASKET_EXCLUSIONS.map((x) => x.companyId)].sort();
    expect(judged).toEqual(listed);
  });

  it("with a reason on every line", () => {
    for (const m of BASKET_MEMBERS) expect(m.reason.length, m.companyId).toBeGreaterThan(30);
    for (const x of BASKET_EXCLUSIONS) expect(x.reason.length, x.companyId).toBeGreaterThan(30);
  });

  it("states no shelf fact by hand in a reason or caveat: the shelf reads those live, and hand-written ones go stale", () => {
    // APR's "60+ listings across all six Amazon marketplaces" and VT's "charts on both Japanese ladders"; rom&nd's
    // "seen on the Japanese makeup ladder" went first. The universe's notes follow the same rule (universe.test); "#n"
    // is left out here, where it is a filing's own ranking (Cosmax, "Global #1 cosmetics ODM").
    const SHELF_FACT = /\bchart(?:s|ed|ing)?\b|\bladders?\b|\bobserved\b|\bbest rank\b|\blistings?\b|\bprobe\b|\b(?:two|three|four|five|six|both|all|every) (?:\w+ )?(?:markets|marketplaces)\b/i;
    for (const m of BASKET_MEMBERS) for (const t of [m.reason, m.caveat ?? ""]) expect(t, m.companyId).not.toMatch(SHELF_FACT);
  });
});

describe("members", () => {
  it("each exist in the universe as a KRX-listed company", () => {
    const rs = resolvedMembers();
    expect(rs).toHaveLength(BASKET_MEMBERS.length);
    for (const r of rs) {
      expect(r.company.listed, r.companyId).toBe(true);
      expect(isKrxTicker(r.ticker), `${r.companyId} ${r.ticker}`).toBe(true);
    }
    expect(new Set(rs.map((r) => r.ticker)).size).toBe(rs.length);
  });

  it("refuse a member the universe cannot back", () => {
    expect(() => resolvedMembers([{ ...BASKET_MEMBERS[0], companyId: "no-such-company" }])).toThrow(/not in the universe/);
    expect(() => resolvedMembers([{ ...BASKET_MEMBERS[0], companyId: "craver" }])).toThrow(/not a KRX-listed/);
    expect(() => resolvedMembers([{ ...BASKET_MEMBERS[0], companyId: "estee-lauder" }])).toThrow(/not a KRX-listed/);
  });

  it("sit in a sub-basket that matches their tier", () => {
    const want = { new_wave: "brand_owner", legacy: "brand_owner", odm: "odm_oem", distributor: "distributor" } as const;
    for (const m of BASKET_MEMBERS) expect(byId.get(m.companyId)!.tier, m.companyId).toBe(want[m.basket]);
  });

  it("fill every declared sub-basket", () => {
    for (const b of SUB_BASKETS) expect(BASKET_MEMBERS.some((m) => m.basket === b.id), b.id).toBe(true);
    expect(new Set(SUB_BASKETS.map((b) => b.id)).size).toBe(SUB_BASKETS.length);
  });

  it("keep the declared members in their declared sub-baskets", () => {
    const at = (id: string) => BASKET_MEMBERS.find((m) => m.companyId === id)?.basket;
    expect(["apr", "dalba-global", "vt", "clio", "ifamily-sc", "manyo"].map(at)).toEqual(Array(6).fill("new_wave"));
    expect(["amorepacific", "lg-hnh"].map(at)).toEqual(["legacy", "legacy"]);
    expect(["cosmax", "kolmar-korea", "cosmecca", "cnc-intl", "genic"].map(at)).toEqual(Array(5).fill("odm"));
    expect(at("silicon2")).toBe("distributor");
  });
});

describe("one ticker per parent chain", () => {
  /** A company's chain: itself, every ancestor by the universe's `parent`
   *  edges, and the representative an exclusion names for chains the
   *  universe carries only in prose (a holdco with no parent edge). */
  const chainRoot = (id: string): string => {
    const seen = new Set<string>();
    let cur = id;
    for (;;) {
      seen.add(cur);
      const up = byId.get(cur)?.parent?.companyId ?? BASKET_EXCLUSIONS.find((x) => x.companyId === cur)?.chainOf;
      if (!up || seen.has(up)) return cur;
      cur = up;
    }
  };

  it("never holds two members of the same chain", () => {
    const roots = BASKET_MEMBERS.map((m) => chainRoot(m.companyId));
    expect(new Set(roots).size).toBe(roots.length);
  });

  it("keeps the operating company, not the holding company", () => {
    for (const [holdco, opco] of [
      ["amorepacific-holdings", "amorepacific"],
      ["kolmar-holdings", "kolmar-korea"],
      ["cosmax-bti", "cosmax"],
    ]) {
      expect(memberIds.has(opco), opco).toBe(true);
      expect(BASKET_EXCLUSIONS.find((x) => x.companyId === holdco)).toMatchObject({ rule: "same_chain", chainOf: opco });
    }
  });

  it("excludes a consolidated child whose parent carries it", () => {
    for (const c of KBEAUTY_COMPANIES) {
      const p = c.parent && byId.get(c.parent.companyId);
      if (!c.listed || !p?.listed || !c.parent!.consolidated) continue;
      // A listed child consolidated into a listed parent: never both in.
      expect(memberIds.has(c.id) && memberIds.has(p.id), `${c.id} and ${p.id}`).toBe(false);
    }
    expect(BASKET_EXCLUSIONS.find((x) => x.companyId === "englewood-lab")).toMatchObject({ rule: "same_chain", chainOf: "cosmecca" });
  });

  it("names a chain representative that is itself judged", () => {
    for (const x of BASKET_EXCLUSIONS.filter((e) => e.rule === "same_chain")) {
      expect(x.chainOf, x.companyId).toBeTruthy();
      const judged = memberIds.has(x.chainOf!) || BASKET_EXCLUSIONS.some((e) => e.companyId === x.chainOf);
      expect(judged, `${x.companyId} → ${x.chainOf}`).toBe(true);
    }
  });
});

describe("no diluted exposure in the headline", () => {
  it("excludes the names whose K-beauty business is one of several (Hugel, Pharma Research, CJ Corp)", () => {
    for (const id of ["hugel", "pharma-research", "cj-corp"]) {
      expect(BASKET_EXCLUSIONS.find((x) => x.companyId === id)?.rule, id).toBe("diluted");
    }
  });

  it("admits no member with a brand the universe resolves as diluted", () => {
    for (const m of BASKET_MEMBERS) {
      const c = byId.get(m.companyId)!;
      for (const b of c.brands) expect(expressionOf(c, b), `${m.companyId} / ${b.brand}`).not.toBe("diluted");
    }
  });

  it("judges every holder of an equity-method stake on its own business, not the stake", () => {
    // The universe records these as `equity_stake` read-throughs pointing at
    // the holder. Tier cannot separate the two holders — Vitzrosys and
    // Silicon2 are both "distributor" — so the decision is declared and pinned
    // here: Silicon2's business IS K-beauty distribution and its stakes are a
    // side-line; Vitzrosys is a power-systems company whose only link is its
    // 18.90% of PFD, i.e. a diluted exposure.
    const holders = new Set(
      KBEAUTY_COMPANIES.flatMap((c) => (c.readThrough ?? []).filter((r) => r.relation === "equity_stake" && r.consolidated === false).map((r) => r.companyId)),
    );
    expect([...holders].sort()).toEqual(["silicon2", "vitzrosys"]);
    expect(memberIds.has("silicon2")).toBe(true);
    expect(BASKET_EXCLUSIONS.find((x) => x.companyId === "vitzrosys")?.rule).toBe("diluted");
  });
});

describe("listing dates", () => {
  it("are verified first trading days for every listing after the base", () => {
    const verified: Record<string, string> = {
      apr: "2024-02-27",
      "dalba-global": "2025-05-22",
      manyo: "2023-06-08",
      "ifamily-sc": "2021-10-28",
      "cnc-intl": "2021-05-17",
      silicon2: "2021-09-29",
    };
    for (const m of BASKET_MEMBERS.filter((x) => x.listedOn > INDEX_BASE_DATE)) {
      expect(verified[m.companyId], `${m.companyId} lists after the base with no verified date`).toBe(m.listedOn);
      expect(m.listedSource, m.companyId).toMatch(/first trading day|IPO/);
    }
  });

  it("are valid ISO dates", () => {
    for (const m of BASKET_MEMBERS) {
      expect(m.listedOn, m.companyId).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(m.listedOn)), m.companyId).toBe(false);
    }
  });

  it("give the All-members line at least three members on the base date", () => {
    expect(BASKET_MEMBERS.filter((m) => m.listedOn <= INDEX_BASE_DATE).length).toBeGreaterThanOrEqual(ALL_MIN_MEMBERS);
  });
});

describe("benchmarks", () => {
  it("follow where most of a sub-basket's members list, a tie going to KOSPI", () => {
    expect(benchmarkFor(["1.KS", "2.KQ", "3.KQ"])).toBe("^KQ11");
    expect(benchmarkFor(["1.KS", "2.KS", "3.KQ"])).toBe("^KS11");
    expect(benchmarkFor(["1.KS", "2.KQ"])).toBe("^KS11");
  });

  it("put Legacy against KOSPI and the rest against KOSDAQ with today's members", () => {
    const rs = resolvedMembers();
    const of = (b: string) => benchmarkFor(rs.filter((r) => r.basket === b).map((r) => r.ticker));
    expect(of("legacy")).toBe("^KS11");
    expect(of("new_wave")).toBe("^KQ11");
    expect(of("odm")).toBe("^KQ11");
    expect(of("distributor")).toBe("^KQ11");
  });
});

describe("exclusion reasons read their stakes from the universe", () => {
  const reason = (id: string) => BASKET_EXCLUSIONS.find((x) => x.companyId === id)!.reason;
  const co = (id: string) => KBEAUTY_COMPANIES.find((c) => c.id === id)!;

  it("NeoPharm, Vitzrosys and CJ Corp quote the row's figure, not a copy", () => {
    expect(reason("neopharm")).toContain(`It's Hanbul (${co("neopharm").parent!.stakePct}% of the shares outside treasury`);
    expect(reason("vitzrosys")).toContain(`${co("pfd").readThrough!.find((r) => r.companyId === "vitzrosys")!.stakePct}% minority stake in PFD, carried at fair value`);
    expect(reason("cj-corp")).toContain(`(CJ Olive Young, ${co("cj-olive-young").parent!.stakePct}% of its issued shares)`);
    expect(reason("vitzrosys")).not.toMatch(/equity-method/);
  });

  it("keeps Outin Futures out without the stale 'secondary sources' reason, now that its brand link is filing-read", () => {
    expect(co("outin-futures").confidence).toBe("verified");
    expect(BASKET_EXCLUSIONS.find((x) => x.companyId === "outin-futures")!.rule).toBe("unestablished");
    expect(reason("outin-futures")).not.toMatch(/secondary|uncertain/);
  });
});
