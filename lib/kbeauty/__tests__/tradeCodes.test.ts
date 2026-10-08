import { describe, expect, it } from "vitest";
import {
  ALL_TRADE_CODES,
  BASES,
  BASIS_KEYS,
  CODE_SPLITS,
  COSMETICS_CODES,
  COSMETICS_LINES,
  DEVICE_LINE,
  LONG_RUN_FROM,
  basisCodes,
  breaksAfter,
  definitionBreaks,
  lineExists,
  lineOf,
} from "../tradeCodes";
import { periodRange } from "../tradePeriods";
import { NAMED_PARTNERS, REGIONS, REST_OF_WORLD, WORLD, compositionChanges, membersAt, namedPartnersAt, type Region } from "../tradeRegions";

/**
 * KCII's 2025 basket, transcribed by hand from the Korea Cosmetic Industry
 * Institute's HS10 export table (https://www.kcii.re.kr/trade/item_list?type=export&year=2025,
 * read 2026-09-28) — CODES ONLY. If this list and
 * tradeCodes.ts disagree, one of them was edited without the other.
 */
const KCII_BASKET_2025 = [
  "3304991000", "3304999000", "3304992000", "3307904000", "3401300000", "3304109000", "3307909000",
  "3305909000", "3305100000", "3304209000", "3304101000", "3304201000", "3303001000", "3304911000",
  "3304993000", "3305901000", "3304919000", "3304301000", "3304309000", "3305902000", "3401119000",
  "3305200000", "3307302000", "3401200000", "3305300000", "3307200000", "3401191090", "3307901000",
  "3307301000", "3303002000", "3307109000", "3401111000", "3307101000",
];

describe("the cosmetics basket", () => {
  it("is exactly KCII's 33 lines, each once", () => {
    expect(KCII_BASKET_2025).toHaveLength(33);
    expect([...COSMETICS_CODES].sort()).toEqual([...KCII_BASKET_2025].sort());
    expect(new Set(COSMETICS_CODES).size).toBe(33);
  });

  it("keeps the home beauty device line out of it, and reads it besides", () => {
    expect(DEVICE_LINE.hs10).toBe("8543702020");
    expect(COSMETICS_CODES).not.toContain("8543702020");
    expect(ALL_TRADE_CODES).toContain("8543702020");
    expect(ALL_TRADE_CODES).toHaveLength(34);
    expect(new Set(ALL_TRADE_CODES).size).toBe(34);
    for (const b of BASIS_KEYS) expect(basisCodes(b), b).not.toContain("8543702020");
  });

  it("gives every line ten digits and both an English and a Korean title", () => {
    for (const l of [...COSMETICS_LINES, DEVICE_LINE]) {
      expect(l.hs10, l.hs10).toMatch(/^\d{10}$/);
      expect(l.titleEn.length, l.hs10).toBeGreaterThan(3);
      expect(l.titleKo.length, l.hs10).toBeGreaterThan(0);
    }
  });
});

describe("each basis maps every line it covers exactly once", () => {
  it("All cosmetics: all 33 lines, five buckets, no line twice", () => {
    const codes = basisCodes("all");
    expect(codes).toHaveLength(33);
    expect(new Set(codes)).toEqual(new Set(COSMETICS_CODES));
    expect(BASES.all.buckets.map((b) => b.label)).toEqual(["Skincare", "Functional & sun care", "Makeup", "Sheet masks", "Other cosmetics"]);
  });

  it("never gives two groupings one label: a label on two bases holds the same lines on both", () => {
    expect(BASES.mfds.buckets.map((b) => b.label)).toEqual(["Skincare (MFDS)", "Makeup", "Other cosmetics (MFDS)"]);
    const byLabel = new Map<string, string>();
    for (const k of BASIS_KEYS) {
      for (const b of BASES[k].buckets) {
        const codes = [...b.codes].sort().join(",");
        expect(byLabel.get(b.label) ?? codes, `${k} ${b.label}`).toBe(codes);
        byLabel.set(b.label, codes);
      }
    }
  });

  it("HS 3304: exactly the twelve 3304 lines", () => {
    const codes = basisCodes("hs3304");
    expect(codes).toHaveLength(12);
    expect(new Set(codes)).toEqual(new Set(COSMETICS_CODES.filter((c) => c.startsWith("3304"))));
  });

  it("MFDS basis: all 33 lines, skincare = the four inferred lines, labelled as inferred", () => {
    const codes = basisCodes("mfds");
    expect(codes).toHaveLength(33);
    expect(new Set(codes)).toEqual(new Set(COSMETICS_CODES));
    const skin = BASES.mfds.buckets.find((b) => b.key === "skincare")!;
    expect([...skin.codes].sort()).toEqual(["3304991000", "3304999000", "3307904000", "3307909000"]);
    expect(BASES.mfds.inferred).toBe(true);
    expect(skin.tooltip).toMatch(/inferred/i);
    expect(BASES.all.inferred).toBe(false);
  });

  it("never calls the functional line 'Other' — its customs title is 기타 but it is sunscreens and functional skincare", () => {
    for (const b of BASIS_KEYS) {
      const bucket = BASES[b].buckets.find((x) => x.codes.includes("3304999000"))!;
      if (b === "mfds") expect(bucket.key).toBe("skincare");
      else expect(bucket.label).toBe("Functional & sun care");
      expect(bucket.label).not.toMatch(/other/i);
    }
  });

  it("keeps Sheet masks to fabric sheet masks — 3307904000 alone", () => {
    expect(BASES.all.buckets.find((b) => b.key === "sheet_masks")!.codes).toEqual(["3307904000"]);
  });
});

describe("the 2019-10 sheet-mask split", () => {
  it("declares the line from 2019-10 only, cited to the notice that created it", () => {
    expect(lineOf("3307904000")!.since).toBe("2019-10");
    expect(lineExists("3307904000", "2019-09")).toBe(false);
    expect(lineExists("3307904000", "2019-10")).toBe(true);
    expect(lineExists("3304991000", "2016-01")).toBe(true);
    const tip = BASES.all.buckets.find((b) => b.key === "sheet_masks")!.tooltip;
    expect(tip).toContain("2019-17");
    expect(tip).not.toMatch(/confirmed from the data/);
  });

  it("is a definition break for a bucket holding one side, and not for one holding both or neither", () => {
    const at = (key: string, basis: "all" | "mfds") => definitionBreaks(BASES[basis].buckets.find((b) => b.key === key)!.codes).map((s) => s.period);
    expect(at("sheet_masks", "all")).toEqual(["2019-10"]);
    // Other cosmetics also holds the 2002 skin-wash line (see below).
    expect(at("other", "all")).toEqual(["2002-01", "2019-10"]);
    expect(at("skincare", "mfds")).toEqual([]);
    expect(at("makeup", "all")).toEqual([]);
    // The basket holds both sides of the mask split; the skin-wash line's
    // predecessor is outside it.
    expect(definitionBreaks(COSMETICS_CODES).map((s) => s.period)).toEqual(["2002-01"]);
  });
});

describe("the long run from 2002-01", () => {
  it("starts where the skin-wash line starts: 3401300000 exists from LONG_RUN_FROM, carved from goods outside the basket", () => {
    expect(LONG_RUN_FROM).toBe("2002-01");
    expect(lineOf("3401300000")!.since).toBe(LONG_RUN_FROM);
    expect(lineExists("3401300000", "2001-12")).toBe(false);
    expect(lineExists("3401300000", "2002-01")).toBe(true);
    const split = definitionBreaks(["3401300000"]);
    expect(split).toHaveLength(1);
    expect(split[0]).toMatchObject({ period: LONG_RUN_FROM, to: "3401300000" });
    expect(COSMETICS_CODES).not.toContain(split[0].from);
  });

  it("has every basket line in every month from LONG_RUN_FROM, except sheet masks before 2019-10", () => {
    for (const p of periodRange(LONG_RUN_FROM, "2026-08")) {
      for (const c of COSMETICS_CODES) expect(lineExists(c, p), `${c} ${p}`).toBe(c !== "3307904000" || p >= "2019-10");
    }
  });

  it("starts the device line in 2007-01, so no backfill banks the years before it as zeros", () => {
    expect(DEVICE_LINE.since).toBe("2007-01");
    expect(lineExists(DEVICE_LINE.hs10, "2006-12")).toBe(false);
    expect(lineExists(DEVICE_LINE.hs10, "2007-01")).toBe(true);
  });

  it("gives every basis total no break after LONG_RUN_FROM, and the skin-wash break exactly at it — why the axis starts in 2002", () => {
    for (const b of BASIS_KEYS) expect(breaksAfter(basisCodes(b), LONG_RUN_FROM), b).toEqual([]);
    expect(definitionBreaks(basisCodes("all")).map((s) => s.period)).toEqual([LONG_RUN_FROM]);
    expect(definitionBreaks(basisCodes("mfds")).map((s) => s.period)).toEqual([LONG_RUN_FROM]);
    expect(definitionBreaks(basisCodes("hs3304"))).toEqual([]);
  });

  it("has years before a split inside the basket only on a series holding its old line — so the long run may say such a series 'also held' what moved", () => {
    for (const split of CODE_SPLITS) expect(split.goods, split.period).toMatch(/^[a-z]/);
    const inside = CODE_SPLITS.filter((x) => lineOf(x.from));
    expect(inside.map((x) => x.period)).toEqual(["2019-10"]);
    for (const split of inside) {
      for (const b of BASIS_KEYS) {
        for (const codes of [basisCodes(b), ...BASES[b].buckets.map((k) => k.codes)]) {
          if (!codes.includes(split.to) || codes.includes(split.from)) continue;
          // Every line it holds starts with the split: no year before it is drawn.
          for (const c of codes) expect((lineOf(c)?.since ?? "") >= split.period, `${b} ${c}`).toBe(true);
        }
      }
    }
  });

  it("breaks Other cosmetics at 2019-10 only inside the long run; HS 3304, MFDS Skincare and Skincare never", () => {
    const after = (basis: "all" | "hs3304" | "mfds", key: string) => breaksAfter(BASES[basis].buckets.find((b) => b.key === key)!.codes, LONG_RUN_FROM);
    expect(after("all", "other")).toEqual(["2019-10"]);
    expect(after("all", "sheet_masks")).toEqual(["2019-10"]);
    expect(after("all", "skincare")).toEqual([]);
    expect(after("all", "functional")).toEqual([]);
    expect(after("all", "makeup")).toEqual([]);
    expect(after("mfds", "skincare")).toEqual([]);
    expect(after("mfds", "other")).toEqual([]);
    for (const b of BASES.hs3304.buckets) expect(after("hs3304", b.key), b.key).toEqual([]);
  });
});

describe("destinations", () => {
  const all = REGIONS.flatMap((r) => r.members.map((m) => m.iso2));

  it("puts no country in two regions, and never World", () => {
    expect(new Set(all).size).toBe(all.length);
    expect(all).not.toContain(WORLD);
    expect(NAMED_PARTNERS).toEqual(all);
  });

  it("declares the blocs at their stated sizes, with ISO-2 codes", () => {
    const size = (k: string) => REGIONS.find((r) => r.key === k)!.members.length;
    expect(size("ASEAN")).toBe(10);
    expect(size("EU27")).toBe(27);
    expect(size("RUCA")).toBe(6);
    for (const c of all) expect(c).toMatch(/^[A-Z]{2}$/);
  });

  it("keeps Hong Kong apart from China, the UK out of the EU, and the GCC inside the Middle East", () => {
    expect(REGIONS.find((r) => r.key === "CN")!.members.map((m) => m.iso2)).toEqual(["CN"]);
    expect(REGIONS.find((r) => r.key === "HK")!.members.map((m) => m.iso2)).toEqual(["HK"]);
    expect(REGIONS.find((r) => r.key === "UK")!.members.map((m) => m.iso2)).toEqual(["GB"]);
    expect(REGIONS.find((r) => r.key === "EU27")!.members.map((m) => m.iso2)).not.toContain("GB");
    const me = REGIONS.find((r) => r.key === "ME")!.members.map((m) => m.iso2);
    for (const gcc of ["AE", "SA", "KW", "QA", "BH", "OM"]) expect(me).toContain(gcc);
  });

  it("explains every region whose drawing is a choice", () => {
    for (const k of ["HK", "ASEAN", "EU27", "ME", "RUCA"]) expect(REGIONS.find((r) => r.key === k)!.note, k).toBeTruthy();
    expect(REST_OF_WORLD.note).toMatch(/World minus/);
  });

  it("honours dated membership and reports it as a composition change", () => {
    const r: Region = {
      key: "ASEAN",
      label: "test",
      members: [
        { iso2: "AA", name: "A" },
        { iso2: "BB", name: "B", since: "2025-11" },
        { iso2: "CC", name: "C", until: "2024-12" },
      ],
    };
    expect(membersAt(r, "2024-12")).toEqual(["AA", "CC"]);
    expect(membersAt(r, "2025-01")).toEqual(["AA"]);
    expect(membersAt(r, "2025-11")).toEqual(["AA", "BB"]);
    expect(compositionChanges(r)).toEqual(["2025-01", "2025-11"]);
    expect(namedPartnersAt("2025-11", [r])).toEqual(["AA", "BB"]);
  });
});
