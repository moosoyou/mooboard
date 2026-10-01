import { describe, expect, it } from "vitest";
import { COMPANY_DRIVERS, driverById, type CompanyDriver } from "../companyDrivers";
import { BASKET_MEMBERS } from "../equityBasket";
import { BASES } from "../tradeCodes";
import { addMonths, isPeriod, monthsBetween } from "../tradePeriods";
import { SERIES_KEYS } from "../tradeRegions";
import { KBEAUTY_COMPANIES } from "../universe";

/**
 * The declared company dataset. Every number in it was transcribed from a
 * filing and re-derived by a skeptic; these tests pin what a transcription
 * slip or a careless edit would break — a line pointing at a region the trade
 * fold does not have, a category the basket does not define, a ticker on the
 * wrong exchange, lines that no longer add up to the reported total.
 */

const BUCKET_KEYS = new Set(BASES.all.buckets.map((b) => b.key));
const universe = new Map(KBEAUTY_COMPANIES.map((c) => [c.id, c]));
const all = (f: (d: CompanyDriver) => void) => COMPANY_DRIVERS.forEach(f);

describe("the declared company set", () => {
  it("is the 14 core listed names — the equity basket's members, one record each", () => {
    expect(COMPANY_DRIVERS).toHaveLength(14);
    const ids = COMPANY_DRIVERS.map((d) => d.companyId);
    expect(new Set(ids).size).toBe(14);
    expect([...ids].sort()).toEqual(BASKET_MEMBERS.map((m) => m.companyId).sort());
  });

  it("matches the universe's ticker and English name for every company", () => {
    all((d) => {
      const c = universe.get(d.companyId);
      expect(c, d.companyId).toBeDefined();
      expect(d.ticker, d.companyId).toBe(c!.ticker);
      expect(d.name, d.companyId).toBe(c!.nameEn);
    });
  });

  it("puts each ticker on the exchange its suffix says: .KS is KOSPI, .KQ is KOSDAQ", () => {
    all((d) => expect(d.exchange, d.ticker).toBe(d.ticker.endsWith(".KS") ? "KOSPI" : d.ticker.endsWith(".KQ") ? "KOSDAQ" : "?"));
    // d'Alba is KOSPI (483650.KS), not KOSDAQ as first assumed.
    expect(driverById("dalba-global")!.exchange).toBe("KOSPI");
  });

  it("compares the same months a year apart", () => {
    all((d) => {
      for (const s of [d.current, d.prior]) {
        expect(isPeriod(s.from) && isPeriod(s.to), d.companyId).toBe(true);
        expect(s.from <= s.to, d.companyId).toBe(true);
      }
      expect(addMonths(d.prior.from, 12), d.companyId).toBe(d.current.from);
      expect(addMonths(d.prior.to, 12), d.companyId).toBe(d.current.to);
      expect(monthsBetween(d.current.from, d.current.to), d.companyId).toBe(monthsBetween(d.prior.from, d.prior.to));
    });
  });

  it("uses the stated periods: 2Q26 vs 2Q25 for APR and CLIO, H1 2026 vs H1 2025 for the rest", () => {
    all((d) => {
      const quarterly = d.companyId === "apr" || d.companyId === "clio";
      expect([d.current.label, d.prior.label], d.companyId).toEqual(quarterly ? ["2Q26", "2Q25"] : ["H1 2026", "H1 2025"]);
    });
  });
});

describe("sources", () => {
  it("give every source a URL and say what it supports", () => {
    all((d) => {
      expect(d.sources.length, d.companyId).toBeGreaterThan(0);
      for (const s of d.sources) {
        expect(s.url, `${d.companyId}: ${s.what}`).toMatch(/^https?:\/\/\S+$/);
        expect(s.what.length, d.companyId).toBeGreaterThan(10);
      }
    });
  });

  it("cite DART for every company whose regional split is a filing", () => {
    all((d) => expect(d.sources.some((s) => s.url.includes("dart.fss.or.kr")), d.companyId).toBe(true));
  });
});

describe("revenue lines", () => {
  it("add up to the reported total in both periods (within rounding)", () => {
    all((d) => {
      for (const k of ["current", "prior"] as const) {
        const sum = d.lines.reduce((s, l) => s + l[k], 0);
        // ₩2mn absolute: the IR decks print whole ₩mn and the restated
        // tables round each line, so CLIO's six lines sum ₩1mn off the total.
        expect(Math.abs(sum - d.total[k]), `${d.companyId} ${k}: lines ${sum} vs total ${d.total[k]}`).toBeLessThanOrEqual(2);
      }
    });
  });

  it("have unique ids and English-first labels", () => {
    all((d) => {
      expect(new Set(d.lines.map((l) => l.id)).size, d.companyId).toBe(d.lines.length);
      for (const l of d.lines) {
        expect(l.label, d.companyId).toMatch(/^[A-Za-z]/);
        expect(l.note.length, `${d.companyId} ${l.id}`).toBeGreaterThan(0);
      }
    });
  });

  it("map every export-linked line to export regions the trade fold defines", () => {
    all((d) => {
      for (const l of d.lines) {
        for (const r of l.regions) expect(SERIES_KEYS, `${d.companyId} ${l.id}`).toContain(r);
        expect(new Set(l.regions).size, `${d.companyId} ${l.id}`).toBe(l.regions.length);
        if (l.mapping === "none") expect(l.regions, `${d.companyId} ${l.id}`).toEqual([]);
        else {
          expect(l.exportLinked, `${d.companyId} ${l.id}: a mapped line must be export-linked`).toBe(true);
          expect(l.regions.length, `${d.companyId} ${l.id}`).toBeGreaterThan(0);
        }
        if (!l.exportLinked) expect(l.mapping, `${d.companyId} ${l.id}`).toBe("none");
      }
    });
  });

  it("keep the mapping words honest: one region for direct/approximate/partial, several for composite", () => {
    all((d) => {
      for (const l of d.lines) {
        const where = `${d.companyId} ${l.id}`;
        if (l.mapping === "direct" || l.mapping === "approximate" || l.mapping === "partial") expect(l.regions, where).toHaveLength(1);
        if (l.mapping === "composite") expect(l.regions.length, where).toBeGreaterThan(1);
        if (l.mapping === "approximate") expect(l.outside, `${where}: name what the comparator leaves out`).toBeTruthy();
        // A single region is never a stand-in for World.
        if (l.regions.includes("WORLD")) {
          expect(l.mapping, where).toBe("proxy");
          expect(l.regions, where).toEqual(["WORLD"]);
        }
      }
    });
  });

  /**
   * Rest of world is World minus every named region — Canada, Latin America,
   * India, Africa, Oceania, Türkiye, non-EU Europe — a large block. Summed
   * into "North America" to stand for Canada it would make the comparator
   * mostly not North America. It is summed only into "Other"-type lines.
   */
  it("sum Rest of world only into lines that are mostly outside the named regions", () => {
    const withRow = COMPANY_DRIVERS.flatMap((d) => d.lines.filter((l) => l.regions.includes("ROW")).map((l) => `${d.companyId}:${l.id}`));
    expect(withRow.sort()).toEqual(["apr:other", "dalba-global:others", "vt:other"]);
  });

  it("give no comparator to Canada on its own", () => {
    for (const [id, line] of [
      ["dalba-global", "canada"],
      ["silicon2", "canada"],
    ]) {
      const l = driverById(id)!.lines.find((x) => x.id === line)!;
      expect(l.exportLinked, id).toBe(true);
      expect(l.mapping, id).toBe("none");
    }
  });
});

describe("categories", () => {
  it("use only buckets the export basket defines", () => {
    all((d) => {
      for (const basis of [d.categories, d.secondary?.categories].filter(Boolean)) {
        for (const g of basis!.groups) for (const b of g.buckets) expect(BUCKET_KEYS, `${d.companyId} ${g.id}`).toContain(b);
      }
    });
  });

  it("compare at least one category group, and weigh groups either all or none", () => {
    all((d) => {
      const compared = d.categories.groups.filter((g) => g.compared && g.buckets.length);
      expect(compared.length, d.companyId).toBeGreaterThan(0);
      const weighted = d.categories.groups.filter((g) => g.weight);
      expect(weighted.length === 0 || weighted.length === d.categories.groups.length, d.companyId).toBe(true);
      if (weighted.length) expect(d.categories.weightsBasis, d.companyId).toBeTruthy();
      for (const g of weighted) expect(g.weight!.prior > 0 && g.weight!.current > 0, `${d.companyId} ${g.id}`).toBe(true);
    });
  });

  it("keep APR's devices out of the market comparison, and say why", () => {
    const apr = driverById("apr")!;
    const devices = apr.categories.groups.find((g) => g.id === "devices")!;
    expect(devices.compared).toBe(false);
    expect(devices.buckets).toEqual([]);
    expect(devices.note).toMatch(/8543702020/);
    expect(devices.note).toMatch(/exceeded/);
    // The disclosed business split is carried as weights.
    expect(apr.categories.groups.find((g) => g.id === "cosmetics")!.weight).toEqual({ prior: 227_062, current: 648_281 });
  });

  it("compare rom&nd with Makeup only — the national mix would be mostly non-makeup", () => {
    const groups = driverById("ifamily-sc")!.categories.groups.filter((g) => g.compared);
    expect(groups.flatMap((g) => g.buckets)).toEqual(["makeup"]);
  });
});

describe("the ODM rule", () => {
  const odms = COMPANY_DRIVERS.filter((d) => d.kind === "odm");

  it("covers the five contract manufacturers", () => {
    expect(odms.map((d) => d.companyId).sort()).toEqual(["cnc-intl", "cosmax", "cosmecca", "genic", "kolmar-korea"]);
  });

  it("compares each Korea parent with all-cosmetics exports to the World", () => {
    for (const d of odms) {
      const parent = d.lines.find((l) => l.id === "parent")!;
      expect(parent.label, d.companyId).toMatch(/^Korea parent/);
      expect(parent.regions, d.companyId).toEqual(["WORLD"]);
      expect(parent.mapping, d.companyId).toBe("proxy");
      const buckets = d.categories.groups.filter((g) => g.compared).flatMap((g) => g.buckets);
      expect(new Set(buckets), d.companyId).toEqual(BUCKET_KEYS);
    }
  });

  it("gives overseas plants no export comparison", () => {
    for (const d of odms) {
      for (const l of d.lines) {
        if (/plant|overseas entities|United States entities/.test(l.label) && !/Incheon/.test(l.label)) expect(l.exportLinked, `${d.companyId} ${l.id}`).toBe(false);
      }
    }
  });

  it("carries C&C's Makeup exports as a labelled secondary comparison, not the default", () => {
    const cnc = driverById("cnc-intl")!;
    expect(cnc.secondary?.label).toMatch(/Makeup/);
    expect(cnc.secondary!.categories.groups.flatMap((g) => g.buckets)).toEqual(["makeup"]);
    expect(odms.filter((d) => d.secondary).map((d) => d.companyId)).toEqual(["cnc-intl"]);
  });

  it("compares Cosmecca's Korean entities net of the sales between them", () => {
    const cm = driverById("cosmecca")!;
    const parent = cm.lines.find((l) => l.id === "parent")!;
    const intra = cm.lines.find((l) => l.id === "parent_intra")!;
    // Separate revenue as filed = external + intra-group.
    expect(parent.current + intra.current).toBeCloseTo(321_039.8, 1);
    expect(parent.prior + intra.prior).toBeCloseTo(184_334.2, 1);
    expect(parent.current / parent.prior - 1).toBeCloseTo(0.84, 3);
    const elk = cm.lines.find((l) => l.id === "englewood_korea")!;
    expect(elk.regions).toEqual(["US"]);
    expect(elk.current / elk.prior - 1).toBeCloseTo(-0.174, 3);
  });
});

describe("iFamily SC", () => {
  it("is recorded as not disclosed: no line maps to any export region", () => {
    const d = driverById("ifamily-sc")!;
    expect(d.regionalSplit).toBe("not_disclosed");
    expect(d.confidence).toBe("not_disclosed");
    expect(d.lines.every((l) => l.regions.length === 0)).toBe(true);
  });

  it("is the only company without a regional split", () => {
    expect(COMPANY_DRIVERS.filter((d) => d.regionalSplit === "not_disclosed").map((d) => d.companyId)).toEqual(["ifamily-sc"]);
  });
});

describe("verification corrections", () => {
  it("uses d'Alba's unrounded factsheet regions and splits its residual into Canada and Others", () => {
    const d = driverById("dalba-global")!;
    const line = (id: string) => d.lines.find((l) => l.id === id)!;
    expect([line("asean").prior, line("asean").current]).toEqual([23_892, 40_382]);
    expect([line("europe").prior, line("europe").current]).toEqual([10_400, 34_327]);
    expect([line("pan_china").prior, line("pan_china").current]).toEqual([10_105, 19_547]);
    expect([line("others").prior, line("others").current]).toEqual([2_233, 10_175]);
    expect(line("canada").current).toBeCloseTo(59_086 - 50_298.0, 1);
  });

  it("flags Silicon2's single-country lines as partial members of their regions", () => {
    const s = driverById("silicon2")!;
    for (const id of ["uae", "russia", "indonesia", "malaysia"]) expect(s.lines.find((l) => l.id === id)!.mapping, id).toBe("partial");
  });

  it("marks LG H&H's Japan and North America links as weak", () => {
    const lg = driverById("lg-hnh")!;
    for (const id of ["japan", "north_america"]) expect(lg.lines.find((l) => l.id === id)!.weakLink, id).toBeTruthy();
  });

  it("puts Manyo's Middle East in Asia, not Other", () => {
    const m = driverById("manyo")!;
    expect(m.lines.find((l) => l.id === "asia")!.regions).toContain("ME");
    expect(m.lines.find((l) => l.id === "other")!.regions).not.toContain("ME");
  });
});

/**
 * The derivation notes the card prints under each line ("Derived: …") must
 * describe the arithmetic the amounts actually come from, or a reader
 * checking a line against them cannot make it tie.
 */
describe("what the derivation notes say", () => {
  it("VT: each share is of TOTAL revenue (the deck's pie), scaled to its side's exact IR total", () => {
    const vt = driverById("vt")!;
    // Deck p.10: exact domestic / overseas ₩mn, and the sides' whole-% shares of the pie.
    const side = {
      domestic: { current: 69_134, prior: 60_254, pctCur: 34, pctPrior: 33 },
      overseas: { current: 130_433, prior: 124_889, pctCur: 66, pctPrior: 67 },
    };
    for (const l of vt.lines.filter((x) => x.id !== "reconciliation")) {
      expect(l.derived, l.id).toMatch(/of total revenue \(deck pie\), scaled to the exact IR (domestic|overseas) total/);
      expect(l.derived, l.id).not.toMatch(/of IR (domestic|overseas) sales/);
      const s = /IR domestic/.test(l.derived!) ? side.domestic : side.overseas;
      // "28% / 25% of …" gives both periods; "8% of …" only the current one (its prior is implied from a disclosed rate).
      const both = /^(\d+)% \/ (\d+)%/.exec(l.derived!);
      const cur = Number(both ? both[1] : /^(\d+)%/.exec(l.derived!)![1]);
      expect(l.current, l.id).toBeCloseTo((cur / s.pctCur) * s.current, 0);
      if (both) expect(l.prior, l.id).toBeCloseTo((Number(both[2]) / s.pctPrior) * s.prior, 0);
    }
  });

  it("VT: the 'other Japan sales' figure is the one this line's own amounts give", () => {
    const jp = driverById("vt")!.lines.find((l) => l.id === "japan")!;
    const vtJapan = { current: 28_450, prior: 40_790 }; // separate note 27, sales to VT JAPAN
    const other = (jp.current - vtJapan.current) / (jp.prior - vtJapan.prior) - 1;
    expect(Math.round(other * 100)).toBe(-19);
    expect(jp.note).toContain("Other Japan sales fell about 19%");
  });

  it("VT: Russia/CIS names the deck's African countries it may hold outside the region", () => {
    const ru = driverById("vt")!.lines.find((l) => l.id === "russia_cis")!;
    expect(ru.regions).toEqual(["RUCA"]);
    expect(ru.outside).toMatch(/Egypt.*Tanzania.*Rest of world/);
  });
});

describe("what the public text does not claim", () => {
  it("no line note, caveat or rationale names an unnamed customer or a pending internal decision", () => {
    all((d) => {
      const text = [...d.lines.map((l) => l.note), ...d.caveats, d.categories.rationale].join(" ");
      expect(text, d.companyId).not.toMatch(/Biodance;|links it to Biodance|the user|do not swap/);
    });
  });

  it("the ODM rationale states the rule as a default, without claiming no other comparison is defensible", () => {
    for (const d of COMPANY_DRIVERS.filter((x) => x.kind === "odm")) {
      expect(d.categories.rationale, d.companyId).toMatch(/^The ODM rule, the board's default:/);
      expect(d.categories.rationale, d.companyId).not.toMatch(/no narrower region or category is defensible|does not see/);
    }
  });
});
