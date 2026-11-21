import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { COMPANY_DRIVERS, driverById, type CompanyDriver } from "../companyDrivers";
import { COMPANY_DRIVERS_ARCHIVE } from "../companyDriversArchive";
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
/** The records on 3Q26 since the 3Q26 re-transcription (21 Nov 2026). */
const ON_3Q26 = ["dalba-global", "clio", "ifamily-sc", "manyo", "silicon2", "amorepacific", "lg-hnh", "cosmax", "kolmar-korea", "cosmecca", "cnc-intl", "genic"];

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

  it("uses the stated periods: 2Q26 vs 2Q25 for APR; 3Q26 vs 3Q25 for the 3Q26 records; H1 2026 vs H1 2025 for the rest", () => {
    // 3Q26 re-transcription (2026-11-21): APR's 3Q26 deck prints region shares only (held on 2Q26); VT has no 3Q split.
    const Q3 = new Set(ON_3Q26);
    all((d) => {
      const expected = d.companyId === "apr" ? ["2Q26", "2Q25"] : Q3.has(d.companyId) ? ["3Q26", "3Q25"] : ["H1 2026", "H1 2025"];
      expect([d.current.label, d.prior.label], d.companyId).toEqual(expected);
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
  it("never call a line direct when it names something outside its comparator", () => {
    // LG H&H China was 'direct' until the history verifier showed Hong Kong
    // customers may be booked in it: a line with `outside` is approximate at best.
    for (const c of COMPANY_DRIVERS) {
      for (const l of c.lines) {
        if (l.outside) expect(l.mapping, `${c.companyId}/${l.id}`).not.toBe("direct");
      }
    }
    const china = driverById("lg-hnh")!.lines.find((l) => l.id === "china")!;
    expect(china.mapping).toBe("approximate");
    expect(china.regions).toEqual(["CN"]);
  });

  it("describe Cosmax's Hong Kong-registered revenue as China business, not the Hong Kong market", () => {
    const asia = driverById("cosmax")!.lines.find((l) => l.note?.includes("COS HONGKONG BUSINESS"));
    expect(asia?.note).toMatch(/China business booked through COS HONGKONG BUSINESS/);
    expect(asia?.note).toMatch(/not the Customs Hong Kong market/);
    expect(asia?.mapping).toBe("none");
  });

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
   * India, Africa, Oceania other than Australia, Türkiye, non-EU Europe — a
   * large block. Summed
   * into "North America" to stand for Canada it would make the comparator
   * mostly not North America. It is summed only into "Other"-type lines.
   */
  it("sum Rest of world only into lines that are mostly outside the named regions", () => {
    const withRow = COMPANY_DRIVERS.flatMap((d) => d.lines.filter((l) => l.regions.includes("ROW")).map((l) => `${d.companyId}:${l.id}`));
    expect(withRow.sort()).toEqual(["apr:other", "dalba-global:others", "vt:other"]);
  });

  it("add Australia beside Rest of world wherever Rest of world is summed: until it became a destination it was inside it, so the sums are unchanged", () => {
    for (const d of COMPANY_DRIVERS) for (const l of d.lines) if (l.regions.includes("ROW")) expect(l.regions, `${d.companyId}:${l.id}`).toContain("AU");
  });

  it("compare a line with Australia only where a filing names it there, or where it keeps a Rest of world sum", () => {
    const ap = driverById("amorepacific")!.lines.find((l) => l.id === "japan_apac")!;
    expect(ap.regions).toEqual(["JP", "ASEAN", "AU"]);
    expect(ap.outside).toBe("India, in Rest of world");
    // Manyo's Other is Europe including Russia: no filing places Australia there, so it is not compared, and the
    // outside text no longer puts it in Rest of world.
    const manyo = driverById("manyo")!.lines.find((l) => l.id === "other")!;
    expect(manyo.regions).toEqual(["EU27", "UK", "RUCA"]);
    expect(manyo.outside).toBe("Australia, a destination of its own; New Zealand and the rest of Oceania, Latin America, Türkiye and non-EU Europe, in Rest of world");
    const withAu = COMPANY_DRIVERS.flatMap((d) => d.lines.filter((l) => l.regions.includes("AU")).map((l) => `${d.companyId}:${l.id}`));
    expect(withAu.sort()).toEqual(["amorepacific:japan_apac", "apr:other", "dalba-global:others", "vt:other"]);
    for (const d of COMPANY_DRIVERS) for (const l of d.lines) expect(l.outside ?? "", `${d.companyId}:${l.id}`).not.toMatch(/Australia[^;]*in Rest of world|(^|, )Oceania\b[^;]*in Rest of world/);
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
    expect(odms.filter((d) => d.secondary).map((d) => d.companyId)).toEqual(["cnc-intl", "genic"]);
  });

  it("carries Genic's own categories — Skincare + Functional & sun care + Sheet masks — as a labelled secondary, not the default", () => {
    const g = driverById("genic")!;
    expect(g.secondary?.label).toBe("Skincare, Functional & sun care and Sheet masks exports (context)");
    // One summed group: how the hydrogel volume splits between Skincare and Functional is not disclosed.
    expect(g.secondary!.categories.groups).toHaveLength(1);
    expect(g.secondary!.categories.groups[0].buckets).toEqual(["skincare", "functional", "sheet_masks"]);
    expect(g.secondary!.categories.groups[0].weight).toBeUndefined();
    // The PRIMARY comparison is still the ODM default: the Korea entity against all cosmetics to the World.
    expect(new Set(g.categories.groups.filter((x) => x.compared).flatMap((x) => x.buckets))).toEqual(BUCKET_KEYS);
    expect(g.lines.find((l) => l.id === "parent")!.regions).toEqual(["WORLD"]);
    expect(g.categories.rationale).toMatch(/World default is kept so every ODM is read on one rule/);
    expect(g.categories.rationale).toMatch(/carried beside it as a labelled context comparison\.$/);
    expect(g.categories.rationale).not.toMatch(/it is not used/);
  });

  it("words and shows every context comparison the same way", () => {
    const withSecondary = COMPANY_DRIVERS.filter((d) => d.secondary);
    for (const d of withSecondary) {
      expect(d.kind, d.companyId).toBe("odm");
      expect(d.secondary!.label, d.companyId).toMatch(/ exports \(context\)$/);
      expect(d.secondary!.note, d.companyId).toMatch(/ Context beside the ODM default, not a replacement for it\.$/);
      expect(d.secondary!.categories.rationale, d.companyId).toMatch(/, shown as context only\.$/);
      expect(d.secondary!.categories.groups.every((x) => x.compared && x.buckets.length > 0), d.companyId).toBe(true);
    }
    // One block in the card renders whichever company carries one — no company is special-cased.
    const panel = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/CompaniesPanel.tsx"), "utf8");
    expect(panel).toMatch(/Context, not the default: \{f\.secondary\.label\}/);
    expect(panel).not.toMatch(/companyId === "(cnc-intl|genic)"/);
  });

  it("compares Cosmecca's Korean entities net of the sales between them", () => {
    const cm = driverById("cosmecca")!;
    const parent = cm.lines.find((l) => l.id === "parent")!;
    const intra = cm.lines.find((l) => l.id === "parent_intra")!;
    // Separate revenue as filed = external + intra-group.
    // 3Q26 (three months, 9M less H1): separate revenue ₩201,093,231,960 and ₩129,839,189,153.
    // Each line is rounded on its own, so their sum is within ₩0.1mn.
    expect(Math.abs(parent.current + intra.current - 201_093.2)).toBeLessThanOrEqual(0.11);
    expect(Math.abs(parent.prior + intra.prior - 129_839.2)).toBeLessThanOrEqual(0.11);
    expect(parent.current / parent.prior - 1).toBeCloseTo(0.736, 3);
    const elk = cm.lines.find((l) => l.id === "englewood_korea")!;
    expect(elk.regions).toEqual(["US"]);
    expect(elk.current / elk.prior - 1).toBeCloseTo(-0.508, 3);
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
    // The factsheet's 3Q column (₩mn), 3Q25 and 3Q26.
    expect([line("asean").prior, line("asean").current]).toEqual([14_428, 22_406]);
    expect([line("europe").prior, line("europe").current]).toEqual([6_241, 16_444]);
    expect([line("pan_china").prior, line("pan_china").current]).toEqual([3_398, 7_940]);
    expect([line("others").prior, line("others").current]).toEqual([1_756, 6_839]);
    // Factsheet North America (USA + Canada) less DART United States.
    expect(line("canada").current).toBeCloseTo(23_218 - 19_221.4, 1);
    expect(line("canada").prior).toBeCloseTo(17_631 - 15_644.8, 1);
  });

  it("flags Silicon2's single-country lines as partial members of their regions", () => {
    const s = driverById("silicon2")!;
    for (const id of ["uae", "russia", "indonesia"]) expect(s.lines.find((l) => l.id === id)!.mapping, id).toBe("partial");
    // Malaysia was named at H1 2026 but not at 9M 2026: on 3Q26 it is inside other countries, never a line of its own.
    expect(s.lines.find((l) => l.id === "malaysia")).toBeUndefined();
  });

  it("does not compare LG H&H's Japan and North America (weakly linked: mostly local businesses), nor CLIO's EMEA", () => {
    const lg = driverById("lg-hnh")!;
    for (const id of ["japan", "north_america"]) {
      const l = lg.lines.find((x) => x.id === id)!;
      expect(l.mapping, id).toBe("none");
      expect(l.regions, id).toEqual([]);
      expect(l.exportLinked, id).toBe(true);
      expect(l.notComparedWhy, id).toMatch(/^Not compared: /);
    }
    // Ratio wording only, never "largely" or "mostly" (the 10-year record's skeptic-confirmed figures).
    expect(lg.lines.find((x) => x.id === "japan")!.notComparedWhy).toMatch(/94\.5% of FY2025 Japan revenue/);
    expect(lg.lines.find((x) => x.id === "north_america")!.notComparedWhy).toMatch(/63\.2% of FY2025 North America \(Avon US alone 42\.1%\)/);
    for (const l of lg.lines) expect(l.notComparedWhy ?? "", l.id).not.toMatch(/\b(largely|mostly)\b/);
    const clio = driverById("clio")!.lines.find((x) => x.id === "emea")!;
    expect(clio.mapping).toBe("none");
    expect(clio.notComparedWhy).toMatch(/duty-free/);
    // Silicon2's Indonesia stays compared: its sales are Silicon2's own Korean exports.
    const idn = driverById("silicon2")!.lines.find((x) => x.id === "indonesia")!;
    expect(idn.mapping).toBe("partial");
    expect(idn.note).toMatch(/97\.8%/);
    // No line anywhere carries a caveated comparison any more.
    for (const d of COMPANY_DRIVERS) for (const l of d.lines) expect("weakLink" in l, `${d.companyId} ${l.id}`).toBe(false);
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

  it("Genic: the context note's shares are the H1 2026 product table's, all six rows", () => {
    // H1 2026 half-year report, II.4 품목별 매출 현황 (₩ thousand).
    const t = {
      face: 62_884_316,
      eye: 3_417_985,
      essenceMasks: 4_259_307,
      skincare: 6_054_045,
      filmNosePacks: 464_860, // 필름/코팩류
      other: 1_485_862, // 기타매출, main item 원부재료
      total: 78_566_375,
    };
    expect(t.face + t.eye + t.essenceMasks + t.skincare + t.filmNosePacks + t.other).toBe(t.total);
    const pct = (v: number) => ((v / t.total) * 100).toFixed(1);
    const note = driverById("genic")!.secondary!.note;
    expect(note).toContain(`Hydrogel masks are ${pct(t.face + t.eye)}% of revenue (face ${pct(t.face)}%, eye patches ${pct(t.eye)}%; H1 2026)`);
    expect(note).toContain(`Essence sheet masks (${pct(t.essenceMasks)}%)`);
    expect(note).toContain(`Other skincare (${pct(t.skincare)}%)`);
    // The last 2.5% is named as the filing names it, so the shares a reader
    // adds up reach 100%, not 97.5%.
    expect(note).toContain(`film and nose packs (${pct(t.filmNosePacks)}%)`);
    expect(note).toContain(`other sales (${pct(t.other)}%), whose main item it gives as raw materials and components`);
    const quoted = [Number(note.match(/Hydrogel masks are (\d+\.\d)%/)![1]), ...[...note.matchAll(/\((\d+\.\d)%\)/g)].map((m) => Number(m[1]))];
    expect(quoted).toEqual([84.4, 5.4, 7.7, 0.6, 1.9]);
    expect(quoted.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
    // The table's total is the H1 2026 record's revenue (archived since the 3Q26 record replaced it; the context note
    // keeps the half-year's shares, which the quarterly report does not print).
    const h1 = COMPANY_DRIVERS_ARCHIVE.find((a) => a.record.companyId === "genic" && a.record.current.label === "H1 2026")!.record;
    expect(t.total / 1000).toBeCloseTo(h1.total.current, 0);
  });

  it("Genic: the context note does not deny a product its own filing names", () => {
    // The H1 2026 report's R&D results list a sunscreen reported to the MFDS
    // as a UV-protection functional cosmetic (시아베리어 인텐시브 리페어 선) and
    // a barrier cream that passed functional review; its patents include a
    // registered sunscreen composition applied in product. The note once said
    // Genic does not make sunscreens.
    const g = driverById("genic")!;
    const note = g.secondary!.note;
    expect(note).not.toMatch(/does not make|doesn['’]t make|no sun(screen|care)/i);
    expect(note).toMatch(/a barrier cream that passed MFDS functional review and a sunscreen reported as a UV-protection functional cosmetic/);
    expect(g.sources.some((s) => /II\.6/.test(s.where ?? "") && /sunscreen/.test(s.what))).toBe(true);
  });

  it("Genic: the customs line is the rulings' classification, not a declaration the board has seen", () => {
    // Exporters self-declare, and ~92% of Genic's revenue is sold in Korea to
    // a customer that does the exporting; the board knows the rule, not the
    // declarations.
    const g = driverById("genic")!;
    for (const text of [g.secondary!.note, g.categories.rationale]) {
      expect(text).not.toMatch(/declared under/);
      expect(text).toMatch(/fall under 3304\.99 in the customs rulings/);
    }
  });

  it("APR: the period note's two Asia readings are the 2Q line's own and the deck's 1H residual", () => {
    const apr = driverById("apr")!;
    const asia = apr.lines.find((l) => l.id === "asia")!;
    const korea = apr.lines.find((l) => l.id === "korea")!;
    // 1Q26 deck p.7 (1Q26 / 1Q25 total and Korea) and 2Q26 deck p.8, the 1H appendix (North America, Europe, Other), ₩mn.
    const q1 = { total: { current: 593_356, prior: 266_033 }, korea: { current: 65_291, prior: 77_363 } };
    const h1Printed = { current: 647_849 + 228_856 + 98_633, prior: 179_701 + 49_475 + 29_411 };
    const h1Asia = {
      current: q1.total.current + apr.total.current - (q1.korea.current + korea.current) - h1Printed.current,
      prior: q1.total.prior + apr.total.prior - (q1.korea.prior + korea.prior) - h1Printed.prior,
    };
    expect(h1Asia).toEqual({ current: 256_945, prior: 183_768 });
    // The 1H totals are the DART half-year income statement's (₩, 누적), which
    // equal the 1Q and 2Q deck totals summed.
    const dartH1 = { current: 1_360_888_888_861, prior: 593_767_620_563 };
    expect(Math.round(dartH1.current / 1e6)).toBe(q1.total.current + apr.total.current);
    expect(Math.round(dartH1.prior / 1e6)).toBe(q1.total.prior + apr.total.prior);
    const fmt = (g: number) => `+${(g * 100).toFixed(1)}%`;
    expect(fmt(h1Asia.current / h1Asia.prior - 1)).toBe("+39.8%");
    expect(fmt(asia.current / asia.prior - 1)).toBe("+14.5%");
    // Both are KRW growth (the deck's ₩mn), and the card is USD-first — its
    // Asia row reads "USD (KRW)" — so the note names the currency.
    expect(apr.periodNote).toContain(`in KRW, 1H ${fmt(h1Asia.current / h1Asia.prior - 1)} against 2Q ${fmt(asia.current / asia.prior - 1)}`);
    // The same quarter a year apart: year on year. "Quarter on quarter" (QoQ)
    // would mean the sequential change, 2Q26 against 1Q26.
    expect(apr.periodNote).toMatch(/^Compared as single quarters, year on year \(2Q26 against 2Q25\): the only period the deck discloses on one regional taxonomy for every region/);
    expect(apr.periodNote).not.toMatch(/quarter on quarter|quarter-on-quarter|\bQoQ\b/i);
    expect([apr.current.label, apr.prior.label]).toEqual(["2Q26", "2Q25"]);
    // The Asia line's own note carries the same two figures, also labelled KRW,
    // and the implied 1Q (1H less 2Q) it quotes.
    expect(asia.note).toMatch(/in KRW, 2Q is \+14\.5%, while 1H .*₩183\.8bn → ₩256\.9bn\) is \+39\.8%/);
    const q1Asia = { current: h1Asia.current - asia.current, prior: h1Asia.prior - asia.prior };
    expect(asia.note).toContain(`the implied 1Q ${fmt(q1Asia.current / q1Asia.prior - 1)}`);
    // The 1H total's source is told one way in both notes, and listed.
    const source = "the 1H total in the DART half-year income statement";
    expect(apr.periodNote).toContain(`1H Asia is derived: ${source}, less Korea`);
    expect(asia.note).toContain(`residual of ${source}`);
    expect(`${apr.periodNote} ${asia.note}`).not.toMatch(/half-year total less|against DART 1H totals/);
    const h1Report = apr.sources.find((s) => s.url.endsWith("20260814002503"))!;
    expect(h1Report.where).toMatch(/consolidated income statement/);
    expect(h1Report.what).toMatch(/1H totals \(₩1,360,889mn and ₩593,768mn\)/);
    // A neutral note: no verdict on which period is right.
    expect(apr.periodNote).not.toMatch(/better|worse|correct|misleading|understate|overstate|strong|weak/i);
  });

  it("CLIO: the 3Q26 lines are the deck's p.6 table, both quarters, tied to DART three-month revenue", () => {
    // 3Q26 IR deck p.6 (₩mn): 3Q26 / 3Q25. DART 3Q26 report: revenue ₩80,235,265,471 / ₩83,815,552,800 (three months).
    const deck: Record<string, [number, number]> = {
      domestic: [45_405, 47_682], asia: [12_018, 14_599], greater_china: [7_880, 7_610], north_america: [8_589, 7_547], emea: [2_374, 3_490], other: [3_968, 2_889],
    };
    const c = driverById("clio")!;
    expect(c.lines.map((l) => l.id)).toEqual(Object.keys(deck));
    for (const l of c.lines) expect([l.current, l.prior], l.id).toEqual(deck[l.id]);
    expect(c.total).toEqual({ current: 80_235, prior: 83_816 });
    expect(Math.round(80_235_265_471 / 1e6)).toBe(c.total.current);
    expect(Math.round(83_815_552_800 / 1e6)).toBe(c.total.prior);
    // The playbook's one firm 3Q25 figure: domestic ₩47,682mn.
    expect(c.lines[0].prior).toBe(47_682);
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
      const text = [...d.lines.map((l) => l.note), ...d.caveats, d.categories.rationale, d.secondary?.note ?? "", d.periodNote ?? ""].join(" ");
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

describe("customer concentration, as filed (Release 2)", () => {
  const PERIOD = /^H1 202[56]( report)?$/;

  it("gives every company a customers entry with a basis, a measure, both periods and a DART source with its note", () => {
    all((d) => {
      const c = d.customers;
      expect(c, d.companyId).toBeDefined();
      expect(["consolidated", "parent"], d.companyId).toContain(c.basis);
      expect(["largest", "largest_named", "top3", "top5", "each_at_10pct"], d.companyId).toContain(c.measure);
      expect(c.current.period, d.companyId).toMatch(PERIOD);
      expect(c.prior.period, d.companyId).toMatch(PERIOD);
      expect(c.current.period.startsWith("H1 2026"), d.companyId).toBe(true);
      expect(c.prior.period.startsWith("H1 2025"), d.companyId).toBe(true);
      expect(c.sources.length, d.companyId).toBeGreaterThan(0);
      for (const s of c.sources) {
        expect(s.url, d.companyId).toMatch(/^https:\/\/dart\.fss\.or\.kr\/dsaf001\/main\.do\?rcpNo=\d{14}$/);
        expect(s.where, `${d.companyId}: ${s.what}`).toMatch(/note|II\.4/);
      }
    });
  });

  it("states absence in one of the two states, never a blank or a zero", () => {
    all((d) => {
      for (const f of [d.customers.current, d.customers.prior]) {
        expect(["value", "below_threshold", "not_recorded"], d.companyId).toContain(f.state);
        if (f.state === "value") {
          expect(f.pct, d.companyId).toBeGreaterThan(0);
          expect(f.pct!, d.companyId).toBeLessThanOrEqual(100);
          expect(f.how, d.companyId).toBeDefined();
        } else {
          expect(f.pct, d.companyId).toBeUndefined();
          expect(f.krwMn, d.companyId).toBeUndefined();
        }
      }
      // The ¶34 statement measures only whether any customer reached 10%: no value under it.
      if (d.customers.measure === "each_at_10pct") {
        expect(d.customers.current.state, d.companyId).not.toBe("value");
        expect(d.customers.prior.state, d.companyId).not.toBe("value");
      }
    });
  });

  it("carries the arithmetic for every derived percentage, and the arithmetic reproduces it", () => {
    all((d) => {
      for (const f of [d.customers.current, d.customers.prior]) {
        if (f.how !== "derived") continue;
        expect(f.derived, d.companyId).toMatch(/÷/);
        // "₩a ÷ … ₩b = x%": the two ₩ figures divide to the stated percentage.
        const nums = [...f.derived!.matchAll(/₩([\d,]+)(k?)/g)].map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1));
        const pct = Number(/= ([\d.]+)%/.exec(f.derived!)![1]);
        expect(Math.abs((100 * nums[0]) / nums[1] - pct), `${d.companyId} ${f.period}`).toBeLessThan(0.005);
        expect(pct, d.companyId).toBeCloseTo(f.pct!, 2);
      }
    });
  });

  it("transcribes the checked figures, with the second pass's corrections applied", () => {
    const c = (id: string) => driverById(id)!.customers;
    // Genic: customer A, derived, both halves.
    expect([c("genic").current.pct, c("genic").prior.pct]).toEqual([69.8, 68.91]);
    // CLIO: 35.74% with its prior found (31.58%).
    expect([c("clio").current.pct, c("clio").prior.pct]).toEqual([35.74, 31.58]);
    // Manyo: the LARGEST customer is at 10%+ in both halves (20.64% vs 18.09%), not "below 10%".
    expect([c("manyo").current.pct, c("manyo").prior.pct, c("manyo").current.how]).toEqual([20.64, 18.09, "stated"]);
    expect(c("manyo").sources.some((s) => /B 사 '-' \/ ₩8,328,341k/.test(s.what))).toBe(true);
    expect(c("manyo").sources.some((s) => /B 사 ₩8,328,341k/.test(s.what) && /H1 2025/.test(s.where!))).toBe(true);
    // C&C: top three STATED as approximate, prior 27.97% (not a derived 28.0%).
    expect(c("cnc-intl")).toMatchObject({ measure: "top3", current: { pct: 24.5, how: "stated", approximate: true }, prior: { pct: 27.97, how: "stated", approximate: true } });
    // Cosmecca: parent basis, prior below the threshold (H1 2025 stated none at 10%+).
    expect(c("cosmecca")).toMatchObject({ basis: "parent", current: { pct: 15.95, how: "derived" }, prior: { state: "below_threshold" } });
    expect(c("cosmecca").notes.join(" ")).toMatch(/12\.45% of consolidated revenue \(derived; the filing states no consolidated percentage\)/);
    // VT: the printed ratio, with the derived check beside it.
    expect(c("vt").current).toMatchObject({ pct: 11.6, how: "stated" });
    expect(c("vt").current.derived).toMatch(/11\.57%/);
    // Kolmar: parent, top five, named.
    expect(c("kolmar-korea")).toMatchObject({ basis: "parent", measure: "top5", current: { pct: 36.0 }, prior: { pct: 34.2 } });
    expect(c("kolmar-korea").current.named).toHaveLength(5);
    // Filled: Amorepacific, LG H&H and Cosmax state no customer at 10%+.
    for (const id of ["amorepacific", "lg-hnh", "cosmax"]) {
      expect([c(id).current.state, c(id).prior.state], id).toEqual(["below_threshold", "below_threshold"]);
    }
    // APR: same-basis % derived from the same filing's revenue.
    expect(c("apr").current).toMatchObject({ pct: 11.78, krwMn: 160_298.5, how: "derived" });
    expect(c("dalba-global")).toMatchObject({ current: { pct: 10.12 }, prior: { state: "below_threshold" } });
    expect(c("ifamily-sc")).toMatchObject({ current: { pct: 29.79 }, prior: { pct: 42.52 } });
    expect(c("silicon2").current.named).toEqual(["Boots UK"]);
  });

  it("describes a customer matched across reports by amount as inferred, never as the same customer stated", () => {
    expect(driverById("genic")!.customers.notes.join(" ")).toMatch(/inferred, not stated/);
    expect(driverById("ifamily-sc")!.customers.notes.join(" ")).toMatch(/inferred, not stated/);
    expect(driverById("cnc-intl")!.customers.notes.join(" ")).toMatch(/no period heading/);
    // The revenue line's prose says the same: the H1 2026 filing states A사's prior figure; the H1 2025 label is matched by amount.
    const genicLine = driverById("genic")!.lines.find((l) => l.id === "parent")!.note;
    expect(genicLine).toMatch(/the H1 2025 report's C사 carries the identical ₩29\.3bn, so it is inferred to be the same customer, not stated/);
    expect(genicLine).not.toMatch(/the same customer under a different label/);
  });

  it("footnotes where a filing's own label and amount disagree, and keeps each check beside a printed ratio", () => {
    const c = (id: string) => driverById(id)!.customers;
    // Cosmecca: the H1 2026 row labelled "10% or more" also prints the customer's H1 2025
    // ₩2.3bn (1.27% of parent revenue); the prior stays the H1 2025 report's own statement.
    const cosmecca = c("cosmecca").notes.join(" ");
    expect(cosmecca).toMatch(/'당사 매출액 10% 이상 차지하는 고객1'/);
    expect(cosmecca).toMatch(/₩2,335,846,898 .*1\.27% of H1 2025 parent revenue \(derived\).*below the 10% its label states/);
    expect(c("cosmecca").prior.state).toBe("below_threshold");
    // Silicon2: the 5% footnote is the table's claim, not a completeness guarantee.
    const silicon2 = c("silicon2").sources.map((s) => s.what).join(" ");
    expect(silicon2).not.toMatch(/\(lists customers at 5% or more\)/);
    expect(silicon2).toMatch(/footnote says customers at 5% or more; it also lists smaller ones/);
    // VT: both printed ratios carry the derived check on the same filing's revenue.
    expect(c("vt").prior.derived).toMatch(/₩40,785,876k ÷ consolidated revenue ₩211,970,485,800 = 19\.24%/);
  });

  it("keeps the prose figures in line with the structured field", () => {
    const manyo = driverById("manyo")!.caveats.join(" ");
    expect(manyo).toMatch(/20\.64% of H1 2026 revenue against 18\.09%/);
    expect(manyo).not.toMatch(/fell below the 10% disclosure threshold/);
    expect(driverById("cnc-intl")!.lines.find((l) => l.id === "parent")!.note).toMatch(/about 25% of revenue in the 3Q26 report \(H1 2026 report: about 24\.5%; H1 2025 report: about 28\.0%\)/);
  });
});

describe("the 3Q26 re-transcription (2026-11-21): every line from the filings, re-derived", () => {
  const mn = (won: number) => Math.round(won / 1e5) / 10;

  it("Manyo: note 15(3)'s printed three-month lines, each equal to nine months less the half-year", () => {
    // 3Q26 report note 15(3) (₩k): [3Q26 3-month, 9M 2026, 3Q25 3-month, 9M 2025]; H1 2026 report note 15(3) (₩k): [H1 2026, H1 2025].
    const q: Record<string, [number, number, number, number, number, number]> = {
      korea: [8_120_251, 25_968_332, 13_055_886, 34_459_996, 17_848_080, 21_404_110],
      asia: [10_197_976, 31_059_613, 9_703_715, 30_197_866, 20_861_640, 20_494_150],
      north_america: [5_689_920, 15_132_556, 2_468_094, 13_597_018, 9_442_635, 11_128_925],
      other: [635_482, 5_208_158, 3_474_570, 9_010_079, 4_572_675, 5_535_509],
    };
    const m = driverById("manyo")!;
    for (const l of m.lines) {
      const [c3, c9, p3, p9, h26, h25] = q[l.id];
      expect([l.current, l.prior], l.id).toEqual([Math.round(c3 / 100) / 10, Math.round(p3 / 100) / 10]);
      // Each table rounds to ₩1k on its own, so nine months less the half-year lands within a few ₩k of the printed
      // quarter (Asia 3Q26: ₩3k); the record carries the printed quarter.
      expect(Math.abs(c9 - h26 - c3), l.id).toBeLessThanOrEqual(5);
      expect(Math.abs(p9 - h25 - p3), l.id).toBeLessThanOrEqual(5);
    }
    // Income statement, three months (₩): 24,643,628,716 and 28,702,264,604.
    expect(m.total).toEqual({ current: mn(24_643_628_716), prior: mn(28_702_264_604) });
  });

  it("Silicon2: nine months less the half-year on the lines named in both reports; Malaysia and Mexico in other countries", () => {
    // Note 4(1), ₩: [9M 2026, H1 2026, 9M 2025 (3Q26 report's comparative), H1 2025 (H1 2026 report's comparative)].
    const n: Record<string, [number, number, number, number]> = {
      eu: [366_067_455_005, 249_319_496_255, 226_823_956_915, 147_766_347_779],
      us: [235_014_495_819, 135_004_798_010, 145_033_825_790, 80_534_306_838],
      uk: [103_443_788_479, 68_751_666_247, 49_681_197_540, 31_025_248_561],
      uae: [52_537_282_406, 34_522_994_301, 59_474_415_362, 38_913_871_298],
      russia: [37_183_244_789, 23_782_647_125, 16_484_816_772, 7_691_329_084],
      indonesia: [27_476_968_908, 17_072_319_199, 31_476_560_451, 16_334_211_849],
      canada: [25_012_103_616, 16_522_155_399, 21_747_491_202, 13_635_512_598],
      // 9M: Mexico + other countries; H1: Malaysia + other countries.
      other: [24_646_298_257 + 277_180_991_402, 14_635_821_445 + 174_898_484_963, 19_961_136_266 + 209_176_349_220, 18_076_481_861 + 136_013_084_795],
      korea: [24_953_326_576, 14_642_860_085, 30_478_463_921, 20_972_674_554],
    };
    const s2 = driverById("silicon2")!;
    expect(s2.lines.map((l) => l.id)).toEqual(Object.keys(n));
    for (const l of s2.lines) {
      const [c9, c6, p9, p6] = n[l.id];
      expect([l.current, l.prior], l.id).toEqual([mn(c9 - c6), mn(p9 - p6)]);
    }
    // The lines tie to the income statement's three months (₩424,362,712,228 / ₩299,375,144,222) and to its 9M and H1.
    const sum = (i: number) => Object.values(n).reduce((a, r) => a + r[i], 0);
    expect([sum(0), sum(1), sum(2), sum(3)]).toEqual([1_173_515_955_257, 749_153_243_029, 810_338_213_439, 510_963_069_217]);
    expect(sum(0) - sum(1)).toBe(424_362_712_228);
    expect(sum(2) - sum(3)).toBe(299_375_144_222);
    expect(s2.total).toEqual({ current: mn(424_362_712_228), prior: mn(299_375_144_222) });
    // The deck's cross-check (p.5, ₩bn): North America = US + Canada.
    const na = (k: "current" | "prior") => s2.lines.filter((l) => l.id === "us" || l.id === "canada").reduce((a, l) => a + l[k], 0);
    expect(Math.round(na("current") / 100) / 10).toBe(108.5);
    expect(Math.round(na("prior") / 100) / 10).toBe(72.6);
  });

  it("d'Alba: nine months less the half-year from note 26, 3Q25 on the amended 9M 2025; the factsheet's 3Q column inside other countries", () => {
    // ₩k: [9M 2026, H1 2026, 9M 2025 (3Q26 report's comparative, amended), H1 2025 (H1 2026 report's comparative)].
    const n: Record<string, [number, number, number, number]> = {
      korea: [137_939_552, 98_902_436, 138_022_764, 97_321_259],
      japan: [95_773_426, 72_809_625, 66_322_714, 47_880_753],
      us: [69_519_390, 50_297_984, 34_337_621, 18_692_847],
      russia: [37_983_668, 22_978_530, 40_874_271, 29_304_471],
    };
    const d = driverById("dalba-global")!;
    const line = (id: string) => d.lines.find((l) => l.id === id)!;
    const k = (x: number) => Math.round(x / 100) / 10;
    for (const [id, [c9, c6, p9, p6]] of Object.entries(n)) expect([line(id).current, line(id).prior], id).toEqual([k(c9 - c6), k(p9 - p6)]);
    // The derived totals equal the printed three-month revenue (₩155,591,233k and ₩114,165,749k) within the ₩1k each
    // table rounds to; other countries is the rest.
    const other = [172_478_139 - 113_114_366, 76_740_954 - 48_933_246];
    const sum = (i: number) => Object.values(n).reduce((a, r) => a + r[2 * i] - r[2 * i + 1], 0) + other[i];
    expect(Math.abs(sum(0) - 155_591_233)).toBeLessThanOrEqual(1);
    expect(Math.abs(sum(1) - 114_165_749)).toBeLessThanOrEqual(1);
    expect(d.total).toEqual({ current: k(155_591_233), prior: k(114_165_749) });
    // As first filed, 9M 2025 Russia was ₩44,048,936k: the record reads the amended ₩40,874,271k.
    expect(line("russia").prior).toBeLessThan(k(44_048_936 - 29_304_471));
  });

  it("Cosmecca: every line nine months less the half-year, tied to the income statement's three months", () => {
    // ₩: [9M 2026 − H1 2026] and [9M 2025 − H1 2025]; 2025 subsidiary revenue in ₩k (note 1-3 of the 3Q25 and amended H1 2025 reports).
    const w = (a: number, b: number) => mn(a - b);
    const kk = (a: number, b: number) => Math.round(a - b) / 1000;
    const sep = [522_133_040_926 - 321_039_808_966, 314_173_424_827 - 184_334_235_674];
    const intraW = [24_750_092_512 - 19_210_738_965, 37_529_427_392 - 20_341_019_937];
    const intra = intraW.map((x) => mn(x));
    const cm = driverById("cosmecca")!;
    const line = (id: string) => cm.lines.find((l) => l.id === id)!;
    expect([line("parent_intra").current, line("parent_intra").prior]).toEqual(intra);
    // Separate revenue (its three months printed: ₩201,093,231,960 and ₩129,839,189,153) less the intra-group sales.
    expect([sep[0], sep[1]]).toEqual([201_093_231_960, 129_839_189_153]);
    expect([line("parent").current, line("parent").prior]).toEqual([mn(sep[0] - intraW[0]), mn(sep[1] - intraW[1])]);
    expect([line("englewood_korea_intra").current, line("englewood_korea_intra").prior]).toEqual([w(8_508_407_566, 5_497_019_229), w(855_568_651, 706_554_107)]);
    expect(line("englewood_us").current).toBe(w(89_653_807_446, 62_372_364_574));
    expect(line("englewood_us").prior).toBeCloseTo(kk(89_343_318, 59_001_951), 1);
    expect(line("china").current).toBe(w(23_711_775_879, 14_114_434_982));
    expect(line("china").prior).toBeCloseTo(kk(25_455_610, 17_314_026), 1);
    // Income statement, three months (₩247,544,457,039 and ₩182,371,114,252); the adjustments line is the rest.
    expect(cm.total).toEqual({ current: mn(247_544_457_039), prior: mn(182_371_114_252) });
    // The lines, each rounded to ₩0.1mn on its own, sum to it within that rounding.
    for (const p of ["current", "prior"] as const) expect(Math.abs(cm.lines.reduce((a, l) => a + l[p], 0) - cm.total[p]), p).toBeLessThanOrEqual(0.21);
  });

  it("Amorepacific: the 3Q26 deck's p.5 table, both quarters, tied to the income statement's three months", () => {
    // 3Q26 IR deck p.5 (₩bn): [3Q26, 3Q25]. Revenue includes other subsidiaries and intercompany (footnote 1).
    const deck: Record<string, [number, number]> = { korea: [620.5, 556.6], americas: [183.2, 156.8], emea: [57.9, 52.7], greater_china: [104.4, 106.0], japan_apac: [149.9, 125.4] };
    const ap = driverById("amorepacific")!;
    for (const [id, [c, p]] of Object.entries(deck)) expect([ap.lines.find((l) => l.id === id)!.current, ap.lines.find((l) => l.id === id)!.prior], id).toEqual([Math.round(c * 1000), Math.round(p * 1000)]);
    expect(ap.total).toEqual({ current: 1_129_500, prior: 1_016_900 });
    // The residual is the total less the five lines; the lines sum to the total.
    for (const k of ["current", "prior"] as const) expect(ap.lines.reduce((x, l) => x + l[k], 0), k).toBe(ap.total[k]);
    // Income statement, three months (₩1,129,492,646,397 and ₩1,016,903,549,806): within the deck's ₩0.1bn rounding.
    expect(Math.abs(ap.total.current - mn(1_129_492_646_397))).toBeLessThan(50);
    expect(Math.abs(ap.total.prior - mn(1_016_903_549_806))).toBeLessThan(50);
    // 3Q25 Japan & APAC is the restated Other Asia (4Q25 deck p.4 footnote 3: ₩125.4bn).
    expect(ap.lines.find((l) => l.id === "japan_apac")!.prior).toBe(125_400);
  });

  it("LG H&H: every line nine months less the half-year from note 4, tied to the income statement's three months", () => {
    // Note 4 (₩mn): [9M 2026, H1 2026, 9M 2025, H1 2025].
    const n: Record<string, [number, number, number, number]> = {
      korea: [3_284_294, 2_130_750, 3_333_391, 2_243_418],
      china: [425_963, 323_653, 472_622, 341_587],
      japan: [303_618, 203_277, 320_304, 219_706],
      other_asia: [206_316, 145_536, 228_125, 159_448],
      north_america: [539_758, 395_584, 468_029, 297_549],
      latin_america: [1_919, 1_203, 9_867, 7_577],
      europe: [40_054, 27_797, 39_333, 26_336],
      other: [9_454, 6_211, 11_029, 7_129],
    };
    const lg = driverById("lg-hnh")!;
    expect(lg.lines.map((l) => l.id)).toEqual(Object.keys(n));
    for (const l of lg.lines) {
      const [c9, c6, p9, p6] = n[l.id];
      expect([l.current, l.prior], l.id).toEqual([c9 - c6, p9 - p6]);
    }
    // Income statement, three months (₩1,577,365,237,343 and ₩1,579,950,874,205), within the table's ₩1mn rounding.
    expect(Math.abs(lg.total.current - mn(1_577_365_237_343))).toBeLessThanOrEqual(1);
    expect(Math.abs(lg.total.prior - mn(1_579_950_874_205))).toBeLessThanOrEqual(1);
    for (const k of ["current", "prior"] as const) expect(lg.lines.reduce((x, l) => x + l[k], 0), k).toBe(lg.total[k]);
  });

  it("Cosmax: the parent's printed quarter, note 34 nine months less the half-year, tied to the income statement to the won", () => {
    // ₩: [9M 2026, H1 2026, 9M 2025, H1 2025].
    const parent = [1_557_804_565_960, 941_655_358_865, 1_166_727_152_481, 783_233_590_160];
    const dom = [1_684_708_479_780, 1_018_892_306_270, 1_286_424_984_516, 868_793_677_863];
    const n: Record<string, number[]> = {
      asia: [805_386_210_516, 548_181_586_775, 683_691_810_036, 479_507_866_459],
      us: [200_829_013_116, 119_118_661_839, 125_240_204_678, 79_317_540_858],
      elimination: [-338_232_018_178, -209_278_025_756, -297_605_571_096, -215_484_329_995],
    };
    const cx = driverById("cosmax")!;
    const line = (id: string) => cx.lines.find((l) => l.id === id)!;
    // The parent's three months are printed (₩616,149,207,095 and ₩383,493,562,321) and equal 9M less H1.
    expect(parent[0] - parent[1]).toBe(616_149_207_095);
    expect(parent[2] - parent[3]).toBe(383_493_562_321);
    expect([line("parent").current, line("parent").prior]).toEqual([mn(616_149_207_095), mn(383_493_562_321)]);
    expect([line("korea_other").current, line("korea_other").prior]).toEqual([mn(dom[0] - dom[1] - (parent[0] - parent[1])), mn(dom[2] - dom[3] - (parent[2] - parent[3]))]);
    for (const [id, [c9, c6, p9, p6]] of Object.entries(n)) expect([line(id).current, line(id).prior], id).toEqual([mn(c9 - c6), mn(p9 - p6)]);
    // Consolidated three months (₩875,777,156,106 and ₩585,616,672,949) = the note's lines, to the won.
    const q = (i: number) => dom[i] + Object.values(n).reduce((x, r) => x + r[i], 0);
    expect(q(0) - q(1)).toBe(875_777_156_106);
    expect(q(2) - q(3)).toBe(585_616_672_949);
    expect(cx.total).toEqual({ current: mn(875_777_156_106), prior: mn(585_616_672_949) });
  });

  it("dates each 3Q26 record by its first disclosure, and archives the record it replaced", () => {
    expect(ON_3Q26.map((id) => [id, driverById(id)!.firstDisclosure.date, driverById(id)!.firstDisclosure.kind])).toEqual([
      ["dalba-global", "2026-11-12", "preliminary"],
      ["clio", "2026-11-12", "preliminary"],
      ["ifamily-sc", "2026-11-16", "report"],
      ["manyo", "2026-11-16", "report"],
      ["silicon2", "2026-11-11", "preliminary"],
      ["amorepacific", "2026-10-29", "preliminary"],
      ["lg-hnh", "2026-11-03", "preliminary"],
      ["cosmax", "2026-11-11", "preliminary"],
      ["kolmar-korea", "2026-11-06", "preliminary"],
      ["cosmecca", "2026-11-06", "preliminary"],
      ["cnc-intl", "2026-11-09", "preliminary"],
      ["genic", "2026-11-16", "report"],
    ]);
  });

  it("Genic: note 4(3)'s printed quarter, tied to both income statements' three months", () => {
    // Note 4(3) (₩k): [3Q26, 3Q25], three-month columns.
    const n: Record<string, [number, number]> = { korea: [48_865_650, 21_975_091], asia: [447_071, 253_858], europe: [2_742_089, 1_206_653], north_america: [761_569, 119_846] };
    const g = driverById("genic")!;
    expect(g.lines.map((l) => l.id)).toEqual(["parent"]);
    // Consolidated and separate income statements print the same three-month revenue (₩52,816,379,143 and ₩23,555,447,939).
    expect(Object.values(n).reduce((a, [c]) => a + c, 0)).toBe(52_816_379);
    expect(Object.values(n).reduce((a, [, p]) => a + p, 0)).toBe(23_555_448);
    expect(g.total).toEqual({ current: mn(52_816_379_143), prior: mn(23_555_447_939) });
    expect([g.lines[0].current, g.lines[0].prior]).toEqual([g.total.current, g.total.prior]);
    // Nine months less the H1 record's revenue (₩78,566,374,757 and ₩42,476,915,748) is the printed quarter.
    expect(mn(131_382_753_900 - 78_566_374_757)).toBe(g.total.current);
    expect(mn(66_032_363_687 - 42_476_915_748)).toBe(g.total.prior);
  });

  it("Kolmar Korea: the parent's printed quarter, II.4 entities and note 23 nine months less the half-year, tied to the consolidated three months", () => {
    // II.4 revenue by entity (₩mn): [9M26, H1 26, 9M25 (3Q25 report), H1 25 (H1 2025 report)].
    const e: Record<string, [number, number, number, number]> = {
      wuxi: [135_561, 105_168, 123_361, 91_539],
      usa: [49_220, 31_179, 48_144, 40_025],
      canada: [25_738, 17_615, 27_971, 18_732],
      // HK inno.N cosmetics, MOD Materials, Kolmar UX, Kolmask, Beijing, Seokoh Canada.
      other_subs: [2_923 + 12_019 + 64_155 + 25_545 + 12 + 706, 2_052 + 12_022 + 40_307 + 16_778 + 8 + 476, 3_530 + 11_401 + 11_045 + 11 + 600, 17_406],
    };
    const k = driverById("kolmar-korea")!;
    const line = (id: string) => k.lines.find((l) => l.id === id)!;
    for (const [id, [c9, c6, p9, p6]] of Object.entries(e)) expect([line(id).current, line(id).prior], id).toEqual([c9 - c6, p9 - p6]);
    // The parent's three months are printed (₩433,674,694,933 and ₩321,983,266,764) and equal nine months (separate income
    // statement, won) less the half-year (separate note 23, ₩k: 773,447,684 and 602,472,593) within the thousand-won rounding.
    expect(Math.abs(1_207_122_378_472 - 773_447_684_000 - 433_674_694_933)).toBeLessThan(1000);
    expect(Math.abs(924_455_859_299 - 602_472_593_000 - 321_983_266_764)).toBeLessThan(1000);
    expect([line("parent").current, line("parent").prior]).toEqual([mn(433_674_694_933), mn(321_983_266_764)]);
    // Non-cosmetics: note 23 (₩k) nine months less the H1 record's segment.
    expect(line("non_cosmetics").current).toBeCloseTo((725_403_248 + 57_962_280 + 191_075_546) / 1000 - 647_977.2, 1);
    expect(line("non_cosmetics").prior).toBeCloseTo((714_767_464 + 52_974_530 + 173_838_187) / 1000 - 629_942.3, 1);
    // Consolidated three months (₩828,165,850,065 and ₩683,014,538,376), within the ₩0.1mn of the H1 record's rounding.
    expect(k.total).toEqual({ current: mn(828_165_850_065), prior: mn(683_014_538_376) });
    for (const p of ["current", "prior"] as const) expect(Math.abs(k.lines.reduce((a, l) => a + l[p], 0) - k.total[p]), p).toBeLessThanOrEqual(0.11);
  });

  it("C&C International: the parent's printed quarter and Shanghai's note 1 nine months less the half-year, tied to the consolidated three months", () => {
    const c = driverById("cnc-intl")!;
    const line = (id: string) => c.lines.find((l) => l.id === id)!;
    expect([line("parent").current, line("parent").prior]).toEqual([mn(68_384_340_081), mn(71_704_304_678)]);
    // Note 1(2) (₩k): 9M26 14,904,444 less H1 26 12,256,675; 9M25 16,183,049 less H1 25 12,140,094.
    expect([line("shanghai").current, line("shanghai").prior]).toEqual([mn((14_904_444 - 12_256_675) * 1000), mn((16_183_049 - 12_140_094) * 1000)]);
    expect(c.total).toEqual({ current: mn(70_783_782_116), prior: mn(75_360_612_333) });
    for (const p of ["current", "prior"] as const) expect(Math.abs(c.lines.reduce((a, l) => a + l[p], 0) - c.total[p]), p).toBeLessThanOrEqual(0.11);
  });

  it("iFamily SC: II.4's sub-rows nine months less the half-year, tied to the income statement's three months", () => {
    // II.4 sub-rows (₩k): [9M26, H1 26, 9M25, H1 25]; the 3Q25 report's totals row (exports ₩113,387,892k) is not used.
    const r: Record<string, [number, number, number, number]> = {
      exports: [105_883_500, 71_171_059, 111_484_683, 77_513_884],
      domestic: [55_107_302, 36_725_876, 49_086_963, 31_601_084],
      non_cosmetics: [8_084_014, 5_610_497, 4_948_988, 2_938_440],
    };
    const f = driverById("ifamily-sc")!;
    expect(f.regionalSplit).toBe("not_disclosed");
    for (const l of f.lines) {
      const [c9, c6, p9, p6] = r[l.id];
      expect([l.current, l.prior], l.id).toEqual([Math.round((c9 - c6) / 100) / 10, Math.round((p9 - p6) / 100) / 10]);
    }
    expect(f.total).toEqual({ current: mn(55_567_383_707), prior: mn(53_467_225_918) });
    for (const p of ["current", "prior"] as const) expect(Math.abs(f.lines.reduce((a, l) => a + l[p], 0) - f.total[p]), p).toBeLessThanOrEqual(0.11);
  });
});
