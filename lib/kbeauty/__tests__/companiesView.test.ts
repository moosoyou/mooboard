import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ABOUT_THE_DATA } from "../aboutData";
import { COMPANY_DRIVERS as LIVE_DRIVERS } from "../companyDrivers";
import { buildCompaniesPayload, marketContext, spanKey, type CompaniesParts, type CompaniesPayload, type CompanyEntry, type MarketRead } from "../companyFold";
import {
  COMPANIES_IDENTITY,
  COMPANIES_LEDE,
  andList,
  comparedGrowthLabel,
  companyGrowthCell,
  contributionTotals,
  fxText,
  krwMn,
  marketCell,
  marketCellOf,
  mixBar,
  mixCell,
  mixLegend,
  nowcastCell,
  odmNote,
  pct,
  ppNum,
  quarterName,
  readsAs,
  regionsPhrase,
  rowCautions,
  tabHasCaution,
  rowModel,
  shortLineLabel,
  sparkGeometry,
  stop,
  usdMn,
} from "../companiesView";
import { PERIOD_IDS, type EquityIndexResult } from "../equityIndex";
import type { FxAverage } from "../fx";
import { KBEAUTY_COMPANIES } from "../universe";
import { filingLine } from "../overviewText";
import { boardBefore3Q26, fxAt, line, syntheticCells, testDriver } from "./companyFixtures";

/**
 * The Companies tab's render rules, pinned on REAL folds: the 14 declared
 * companies run through the data layer's own fold over the synthetic customs
 * cells (companyFixtures.ts), complete and with one destination unread.
 */

const NOW = new Date("2026-10-02T12:00:00Z");
/** Pinned on 2 Oct 2026 with customs read through Aug 2026: the board as it stood then (before the 3Q26 re-transcription). */
const COMPANY_DRIVERS = boardBefore3Q26(LIVE_DRIVERS);
const driverById = (id: string) => COMPANY_DRIVERS.find((d) => d.companyId === id);
const GROWTH = { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } } as const;
const SPANS = [...new Map(COMPANY_DRIVERS.flatMap((d) => [d.current, d.prior]).map((s) => [spanKey(s), s])).values()];
const fxMap = (rate: (label: string) => number | null = () => 1400) =>
  new Map<string, FxAverage>(SPANS.map((s) => [spanKey(s), fxAt(rate(s.label), s, rate(s.label) == null ? "the USD/KRW read failed (HTTP 429)" : undefined)]));

const ret = { mom: null, qoq: null, ytd: 0.1, yoy: null, "1m": 0.01, "3m": 0.03, "6m": null, "1y": 0.2 };
const PRICES = {
  asOf: "2026-10-01",
  periods: PERIOD_IDS.map((id) => ({ id, label: id, detail: "", from: "2025-10-01", to: "2026-10-01" })),
  members: COMPANY_DRIVERS.map((d) => ({ symbol: d.ticker, returns: ret, flags: [] })),
  benchmarks: [
    { symbol: "^KS11", label: "KOSPI", returns: ret, levels: [] },
    { symbol: "^KQ11", label: "KOSDAQ", returns: ret, levels: [] },
  ],
  excluded: [],
} as unknown as EquityIndexResult;

function payload(opts: { skip?: Parameters<typeof syntheticCells>[3]; fx?: Map<string, FxAverage>; prices?: CompaniesParts["prices"] } = {}): CompaniesPayload {
  const ctx = marketContext(syntheticCells("2025-01", "2026-08", GROWTH, opts.skip));
  return buildCompaniesPayload({
    now: NOW,
    drivers: COMPANY_DRIVERS,
    exports: { ctx, source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false },
    fx: opts.fx ?? fxMap(),
    prices: opts.prices ?? { result: PRICES, failed: [] },
  });
}
const by = (p: CompaniesPayload, id: string): CompanyEntry => p.companies.find((c) => c.companyId === id)!;

const FULL = payload();
// Germany unread for May 2026: every line mapped to EU-27 is withheld.
const PARTIAL = payload({ skip: (partner, _hs, period) => partner === "DE" && period === "2026-05" });

/**
 * Words that pass judgement. Whole words only: the data layer's limit sentence
 * rightly says exports "include other companies' goods and miss output made
 * abroad", which is a statement of coverage, not a verdict on the company;
 * and an ODM's plants "make and sell locally", which is not advice.
 */
const VERDICT = /outperform|underperform|\bbeats?\b|\bstrong(er)?\b|\bweak(er)?\b(?! export link)|\bgood\b|\bbad\b|\bwinners?\b|\blosers?\b|\b(?:buy|sell|hold) (?:rating|call|signal)\b|\bscore\b|\brating\b/i;

describe("formatting", () => {
  it("prints company money, held in USD millions, in USD mn/bn", () => {
    expect(usdMn(511.6)).toBe("$512mn");
    expect(usdMn(1234.5)).toBe("$1.23bn");
    expect(usdMn(48.04)).toBe("$48.0mn");
    expect(usdMn(null)).toBe("—");
  });

  it("prints KRW millions as filed, as bn or tn", () => {
    expect(krwMn(767_533)).toBe("₩767.5bn");
    expect(krwMn(2_311_700)).toBe("₩2.31tn");
    expect(krwMn(-209_278)).toBe("−₩209.3bn");
    expect(krwMn(880)).toBe("₩880mn");
  });

  it("names quarters the way the board does, and lists in English", () => {
    expect(quarterName("2026-Q3")).toBe("3Q26");
    expect(quarterName(null)).toBe("—");
    expect(andList(["Europe"])).toBe("Europe");
    expect(andList(["Europe", "Other"])).toBe("Europe and Other");
    expect(andList(["A", "B", "C"])).toBe("A, B and C");
    expect(ppNum(-11.23)).toBe("−11.2");
  });

  it("ends a sentence once, after a registered name that carries its own full stop", () => {
    expect(stop("changed to APR Corp")).toBe("changed to APR Corp.");
    expect(stop("changed to GOODAI GLOBAL INC.")).toBe("changed to GOODAI GLOBAL INC.");
    expect(stop("Equity-accounted, not counted: VT Co.")).toBe("Equity-accounted, not counted: VT Co.");
  });

  it("names export regions for a sentence, with the article where English needs one", () => {
    expect(regionsPhrase([{ key: "US", label: "United States" }])).toBe("the United States");
    expect(regionsPhrase([{ key: "JP", label: "Japan" }])).toBe("Japan");
    expect(
      regionsPhrase([
        { key: "EU27", label: "EU-27" },
        { key: "UK", label: "United Kingdom" },
        { key: "ME", label: "Middle East" },
        { key: "ROW", label: "Rest of world" },
      ]),
    ).toBe("EU-27, the United Kingdom, the Middle East and the rest of the world");
  });

  it("shortens a disclosed label to its English head for a legend", () => {
    expect(shortLineLabel("Korea (한국)")).toBe("Korea");
    expect(shortLineLabel("Korea parent, Cosmax Inc. (코스맥스㈜, separate)")).toBe("Korea parent");
    expect(shortLineLabel("Asia: Japan, Southeast Asia (아시아)")).toBe("Asia");
    expect(shortLineLabel("Non-cosmetics segments: pharma (HK inno.N), food, packaging (Yonwoo)")).toBe("Non-cosmetics segments");
    expect(shortLineLabel("ASEAN (in 기타 국가; company factsheet)")).toBe("ASEAN");
    expect(shortLineLabel("Greater China / North Asia")).toBe("Greater China / North Asia");
    expect(shortLineLabel("EMEA")).toBe("EMEA");
  });
});

describe("the revenue mix bar", () => {
  it("draws every company's latest period as shares of its positive lines, in declared order", () => {
    for (const e of FULL.companies) {
      const bar = mixBar(e.fold);
      expect(bar.period, e.companyId).toBe(e.fold.current.label);
      expect(bar.segments.reduce((s, x) => s + x.share, 0), e.companyId).toBeCloseTo(1, 9);
      const declared = e.fold.lines.filter((l) => l.krw.current > 0).map((l) => l.id);
      expect(bar.segments.map((s) => s.id), e.companyId).toEqual(declared);
    }
  });

  it("fills compared lines on a lightness ramp, darkest first, and outlines the rest", () => {
    const bar = mixBar(by(FULL, "apr").fold);
    const cmp = bar.segments.filter((s) => s.compared);
    expect(cmp.map((s) => s.id)).toEqual(["north_america", "europe", "asia", "other"]);
    for (let i = 1; i < cmp.length; i++) expect(cmp[i].opacity!).toBeLessThan(cmp[i - 1].opacity!);
    expect(bar.segments.find((s) => s.id === "korea")).toMatchObject({ compared: false, opacity: null });
    expect(bar.comparedShare).toBeCloseTo(1 - 63_315 / 767_533, 9);
  });

  it("says, in USD, what a negative line it cannot draw was", () => {
    const bar = mixBar(by(FULL, "cosmax").fold);
    expect(bar.segments.some((s) => s.id === "elimination")).toBe(false);
    expect(bar.grossNote).toMatch(/^Shares of the positive lines' gross sum; inter-segment elimination \(−\$\d+mn\) cannot be drawn as a share and is left out\.$/);
    expect(mixBar(by(FULL, "apr").fold).grossNote).toBeNull();
  });

  it("says under the bar when its shares are of the gross, before eliminations", () => {
    const cosmax = mixBar(by(FULL, "cosmax").fold);
    expect(cosmax.caption).toBe("H1 2026 revenue, shares before eliminations");
    // Not the driver card's share of revenue — which is why the caption says so.
    const parent = cosmax.segments.find((s) => s.id === "parent")!;
    expect(Math.round(parent.share * 100)).toBe(56);
    expect(Math.round(by(FULL, "cosmax").fold.lines.find((l) => l.id === "parent")!.share.current * 100)).toBe(64);
    expect(mixBar(by(FULL, "apr").fold).caption).toBe("2Q26 revenue");
  });

  it("names the largest segments in a one-line legend and counts the rest", () => {
    const leg = mixLegend(mixBar(by(FULL, "dalba-global").fold));
    expect(leg.top.map((s) => s.short)).toEqual(["Korea", "Japan", "United States"]);
    expect(leg.more).toBe(mixBar(by(FULL, "dalba-global").fold).segments.length - 3);
  });
});

describe("market cells", () => {
  const read = (over: Partial<MarketRead>): MarketRead => ({ growth: null, weighted: false, groups: [], ...over });

  it("print a rate when there is one", () => {
    expect(marketCellOf(read({ growth: 0.268 }))).toMatchObject({ value: 0.268, text: "+26.8%" });
  });

  it("are blank — no word, no amber — when the rate is not complete, whatever the reason", () => {
    for (const kind of ["unread", "unavailable", "definition_break", "small_base"] as const) {
      expect(marketCellOf(read({ withheld: { kind, text: `why ${kind}`, gaps: ["EU-27: 26 of 27 read in May 2026"] } })), kind).toEqual({ value: null, text: "", title: "" });
    }
  });

  it("are blank for a line not compared (its reason is in the Reference profile)", () => {
    const korea = by(FULL, "apr").fold.lines.find((l) => l.id === "korea")!;
    expect(marketCell(korea)).toEqual({ value: null, text: "", title: "" });
    const canada = by(FULL, "silicon2").fold.lines.find((l) => l.id === "canada")!;
    expect(marketCell(canada).text).toBe("");
    expect(canada.notCompared).toMatch(/no export region represents it/);
  });
});

describe("the row", () => {
  it("prints the identity's three numbers from the fold, unchanged", () => {
    const e = by(FULL, "cosmax");
    const m = mixCell(e);
    expect(m.state).toBe("ok");
    expect(m.marketGrowth).toBe(e.fold.mix!.marketGrowth);
    expect(m.outgrowthPp).toBe(e.fold.mix!.outgrowthPp);
    // One line against the World is not a mix: the cell names the series instead.
    expect(m.weights).toBe("World cosmetics exports");
    expect(mixCell(by(FULL, "apr")).weights).toBe("at 2Q25 mix");
    // Cosmecca compares two lines (the Korea parent with the World, Englewood Lab Korea with the US): it keeps its mix.
    expect(mixCell(by(FULL, "cosmecca")).weights).toBe("at H1 2025 mix");
    expect("linesText" in m).toBe(false);
    const g = rowModel(e).companyGrowth;
    expect(g.usd).toBe(e.fold.mix!.company.usd.growth);
    expect(g.period).toBe("H1 2026 vs H1 2025");
    expect(rowModel(by(FULL, "apr")).companyGrowth.period).toBe("2Q26 vs 2Q25");
    expect(g.scope).toMatch(/^Korea entity · \d+% of H1 2025 revenue$/);
    expect(g.total).toBe(e.fold.total.usd.growth);
    // company growth = market growth at its mix + outgrowth, exactly.
    expect(g.usd! * 100).toBeCloseTo(m.marketGrowth! * 100 + m.outgrowthPp!, 9);
  });

  it("leaves the mix and outgrowth blank — no count of lines read, no amber — when a market is not fully read", () => {
    const e = by(PARTIAL, "silicon2");
    expect(mixCell(e)).toEqual({ state: "none", marketGrowth: null, outgrowthPp: null, weights: null, oneLine: false, title: "" });
    // The company's own growth is still there: it is complete.
    expect(rowModel(e).companyGrowth.usd).not.toBeNull();
  });

  it("shows only the total for a company that discloses no regional split", () => {
    const e = by(FULL, "ifamily-sc");
    expect(mixCell(e).state).toBe("none");
    expect(rowModel(e).companyGrowth).toMatchObject({ period: "H1 2026 vs H1 2025", scope: "", usd: null, krw: null, total: e.fold.total.usd.growth });
    expect(nowcastCell(e.nowcast)).toBeNull();
    expect(rowCautions(e)).toEqual([]);
  });

  it("leaves the USD figures out, with no chip, when a USD/KRW average is missing — KRW stays", () => {
    const p = payload({ fx: fxMap((label) => (label === "H1 2025" ? null : 1400)) });
    const e = by(p, "cosmax");
    expect(mixCell(e).state).toBe("none");
    expect(rowCautions(e)).toEqual([]);
    const g = rowModel(e).companyGrowth;
    expect(g.usd).toBeNull();
    expect(g.krw).not.toBeNull();
    expect(fxText(e.fold.fx.prior, "H1 2025")).toBeNull();
  });
});

describe("the quarter-not-yet-filed cell", () => {
  it("names the quarter and the months published first — '3Q26 · Jul–Aug 2026 (2 of 3 months)' — then the value and its weights", () => {
    const n = by(FULL, "apr").nowcast!;
    const c = nowcastCell(n)!;
    expect(c).toMatchObject({ period: "3Q26 · Jul–Aug 2026 (2 of 3 months)", weights: "weights 2Q25", linesDiffer: false });
    expect(c.value).toBe(n.marketGrowth);
    expect(c.lead).toBe("3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months)");
    expect(c.line).toBe(`3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): its markets ${pct(n.marketGrowth)} · weights 2Q25`);
    // The tooltip names every line it covers, with its weight — a share of THESE lines' base revenue, which
    // live read 41% for North America beside the line table's 31% of total revenue — and market, then the fold's note.
    expect(c.title).toMatch(/^Lines covered, each weighted by its share of these lines' 2Q25 revenue: North America \d+% \([+−]\d+\.\d%\) · /);
    expect(c.title).not.toMatch(/\d+% of 2Q25/);
    expect(c.title).toMatch(/A market reading, not a revenue estimate\.$/);
    expect(nowcastCell(by(FULL, "dalba-global").nowcast)!.weights).toBe("weights H1 2025");
  });

  it("reads 'World cosmetics exports' for a one-line ODM — no mix to name — and keeps Cosmecca's", () => {
    for (const id of ["cosmax", "kolmar-korea", "cnc-intl", "genic"]) {
      const c = nowcastCell(by(FULL, id).nowcast)!;
      expect(c.weights, id).toBe("World cosmetics exports");
      // One line: no weight to print — a "100%" says nothing.
      expect(c.title, id).toMatch(/^Line covered: [^:]+ \([+−]\d+\.\d%\)\./);
      expect(c.title, id).not.toMatch(/100%/);
      // Nor does the card's note under it name regions or a weighting: the World is the comparator, as in the identity.
      expect(by(FULL, id).nowcast!.note, id).toBe(
        "3Q26, Jul–Aug 2026 (2 of 3 months): Korea's total cosmetics exports to the World against Jul–Aug 2025, the filed comparison's own comparator. A market reading, not a revenue estimate.",
      );
    }
    // Cosmecca compares two lines: its note keeps the weighting.
    expect(by(FULL, "cosmecca").nowcast!.note).toContain("weighted by H1 2025 revenue shares, as the filed comparison beside it is.");
    // The card's line table names one compared line as such, with no "(H1 2025 weights)" — desktop and phone alike.
    for (const id of ["cosmax", "kolmar-korea", "cnc-intl", "genic"]) expect(by(FULL, id).fold.mix!.comparedLines, id).toBe(1);
    const panel = readFileSync(join(__dirname, "../../../components/kbeauty/CompaniesPanel.tsx"), "utf8");
    expect(panel).toContain("const oneLine = f.mix?.comparedLines === 1;");
    expect(panel.match(/oneLine \? "The compared line" : /g)).toHaveLength(2);
    expect(nowcastCell(by(FULL, "cosmecca").nowcast)!.weights).toBe("weights H1 2025");
    // The World one-liner's line leads with its comparator, once — never "its markets … · World cosmetics exports".
    const cosmax = nowcastCell(by(FULL, "cosmax").nowcast)!;
    expect(cosmax).toMatchObject({ market: "World cosmetics exports", oneLine: true });
    expect(cosmax.line).toBe(`3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): World cosmetics exports ${pct(cosmax.value)}`);
    expect(nowcastCell(by(FULL, "apr").nowcast)).toMatchObject({ market: "its markets", oneLine: false });
    expect(mixCell(by(FULL, "cosmax")).oneLine).toBe(true);
    expect(mixCell(by(FULL, "cosmecca")).oneLine).toBe(false);
  });

  it("keys the one-line wording on the NUMBER of compared lines, never on the World: one regional line names its comparator", () => {
    const drivers = COMPANY_DRIVERS.map((d) =>
      d.companyId !== "cosmax" ? d : { ...d, lines: d.lines.map((l) => (l.id === "parent" ? { ...l, regions: ["US" as const], mapping: "direct" as const } : l)) },
    );
    const ctx = marketContext(syntheticCells("2025-01", "2026-08", GROWTH));
    const p = buildCompaniesPayload({
      now: NOW,
      drivers,
      exports: { ctx, source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false },
      fx: fxMap(),
      prices: { result: PRICES, failed: [] },
    });
    const e = by(p, "cosmax");
    expect(e.fold.mix!.comparedLines).toBe(1);
    // The mix cell, the quarter's cell and its tooltip all agree: one line, no mix, no weight.
    expect(mixCell(e)).toMatchObject({ state: "ok", weights: "exports to the United States", oneLine: true });
    const n = nowcastCell(e.nowcast)!;
    expect(n).toMatchObject({ weights: "exports to the United States", market: "exports to the United States", oneLine: true });
    expect(n.line).toBe(`3Q26 not yet filed · Jul–Aug 2026 (2 of 3 months): exports to the United States ${pct(n.value)}`);
    expect(n.title).toMatch(/^Line covered: /);
    expect(e.nowcast!.note).not.toMatch(/weighted/);
    expect(readsAs(e)!.text).not.toMatch(/mix/);
    expect(filingLine(e)).toMatch(/; exports to the United States [+−]\d+\.\d%; outgrowth /);
    // The card's identity and line table key on the count too (CompaniesPanel).
    const panel = readFileSync(join(__dirname, "../../../components/kbeauty/CompaniesPanel.tsx"), "utf8");
    expect(panel).not.toMatch(/WORLD_ONLY/);
    expect(panel).toContain("{cell.oneLine ? `${cell.weights} ` : `market growth at its ${f.prior.label} mix `}");
    expect(panel).toContain('{row.mix.oneLine ? "Market" : "Market at its mix"}');
    // The table's headers sit above one-line rows too: no "at its mix" header, no "weighted" sub-label.
    expect(panel).toMatch(/Market growth\s*<span className="block font-normal normal-case tracking-normal">at its mix, or its one comparator · exports, same months<\/span>/);
    expect(panel).toMatch(/Quarter not yet filed\s*<span className="block font-normal normal-case tracking-normal">its markets, YoY<\/span>/);
    expect(panel).not.toMatch(/Market growth at its mix|weighted like the filed comparison|market growth at each company’s mix/);
    // The customs entry's "Read on" names the same column the same way.
    expect(ABOUT_THE_DATA.find((s) => s.id === "customs")!.feeds).toContain("Companies (each company's market growth, at its mix or its one comparator);");
    // So does the Overview's intro, which describes the Companies tile's two sources.
    const overview = readFileSync(join(__dirname, "../../../components/kbeauty/OverviewPanel.tsx"), "utf8");
    expect(overview).toContain("Companies tile combines two (exports weighted by each company’s filed revenue mix, or its one comparator), under the rule printed on that tab");
  });

  it("says 'all 3 months' once the quarter is read in full", () => {
    const ctx = marketContext(syntheticCells("2025-01", "2026-09", GROWTH));
    const p = buildCompaniesPayload({ now: NOW, drivers: COMPANY_DRIVERS, exports: { ctx, source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false }, fx: fxMap(), prices: { result: PRICES, failed: [] } });
    expect(nowcastCell(by(p, "vt").nowcast)!.period).toBe("3Q26 · Jul–Sep 2026 (all 3 months)");
  });

  it("is blank when a month of the quarter is not fully read", () => {
    // Germany unread for July 2026, inside 3Q26 (August, the board month, is read).
    const p = payload({ skip: (partner, _hs, period) => partner === "DE" && period === "2026-07" });
    expect(by(p, "silicon2").nowcast!.state).toBe("partial");
    expect(nowcastCell(by(p, "silicon2").nowcast)).toBeNull();
  });

  it("is blank when exports could not be read at all", () => {
    expect(nowcastCell(null)).toBeNull();
  });
});

describe("row cautions — the one must-not-miss caution only", () => {
  it("flags no provenance: VT's derived shares, a composite line or a price note are not row chips", () => {
    expect(rowCautions(by(FULL, "vt"))).toEqual([]);
    expect(rowCautions(by(FULL, "lg-hnh"))).toEqual([]);
    expect(rowCautions(by(FULL, "clio"))).toEqual([]);
  });

  it("flag nothing for an ODM read in full: the World proxy is the stated method, not a caution", () => {
    for (const id of ["cosmax", "kolmar-korea", "cnc-intl", "genic"]) expect(rowCautions(by(FULL, id)), id).toEqual([]);
  });

  it("flag a comparison that is composite only — and nothing for a missing price", () => {
    const d = testDriver([line("a", ["JP", "CN"], 10_000, 12_000), line("b", ["EU27", "UK"], 10_000, 11_000), line("korea", [], 10_000, 10_000)]);
    const p = buildCompaniesPayload({
      now: NOW,
      drivers: [d],
      exports: { ctx: marketContext(syntheticCells("2025-01", "2026-08", GROWTH)), source: "banked", banner: null, state: "current", message: "", behind: false, readFailed: false },
      fx: fxMap(),
      prices: { result: null, failed: [] },
    });
    expect(rowCautions(p.companies[0]).map((c) => c.label)).toEqual(["Composite only"]);
    expect(tabHasCaution(p.companies)).toBe(true);
  });

  it("explains amber in the legend only when the tab shows some: a composite chip, a composite-only row, a ±30% start", () => {
    const parts = (lines: Parameters<typeof testDriver>[0]) =>
      buildCompaniesPayload({
        now: NOW,
        drivers: [testDriver(lines)],
        exports: { ctx: marketContext(syntheticCells("2025-01", "2026-08", GROWTH)), source: "banked", banner: null, state: "current", message: "", behind: false, readFailed: false },
        fx: fxMap(),
        prices: { result: null, failed: [] },
      });
    const direct = parts([line("a", ["JP"], 10_000, 12_000), line("korea", [], 10_000, 10_000)]);
    expect(tabHasCaution(direct.companies)).toBe(false);
    // One composite line beside a direct one: no row chip, but the line's chip is amber.
    const mixed = parts([line("a", ["JP"], 10_000, 12_000), line("b", ["EU27", "UK"], 10_000, 11_000)]);
    expect(rowCautions(mixed.companies[0])).toEqual([]);
    expect(tabHasCaution(mixed.companies)).toBe(true);
    // Live data has composites (APR, CLIO, Amorepacific), so the key stays there.
    expect(tabHasCaution(FULL.companies)).toBe(true);
  });

  it("leaves a stale price's and a break-spanning period's excess out of the stock cell", () => {
    const stale = { ...PRICES, members: PRICES.members.map((m) => (m.symbol === "114840.KQ" ? { ...m, flags: [{ kind: "stale", caution: true, text: "carried" }] } : m)) } as unknown as EquityIndexResult;
    const e = by(payload({ prices: { result: stale, failed: [] } }), "ifamily-sc");
    expect(e.stock.stale).toBe(true);
    expect(e.stock.periods.every((p) => p.excessPp == null && p.stock == null)).toBe(true);
    expect(rowCautions(e)).toEqual([]);
  });
});

describe("the driver card's sentence", () => {
  it("is the fold's own sentence when every number is in", () => {
    expect(readsAs(by(FULL, "cosmax"))).toEqual(by(FULL, "cosmax").fold.readsAs);
  });

  it("keeps only the complete clauses when a market is not fully read — no word about what is missing", () => {
    const e = by(PARTIAL, "silicon2");
    const t = readsAs(e)!.text;
    expect(t).toMatch(/^Silicon2's compared revenue \(the lines with an export comparator\) rose \d+\.\d% in USD \(H1 2026 against H1 2025\)\.$/);
    expect(t).not.toMatch(/withheld|estimated|not read/);
  });

  it("reads iFamily SC's total revenue only", () => {
    expect(readsAs(by(FULL, "ifamily-sc"))!.text).toMatch(/^iFamily SC's total revenue (rose|fell) \d+\.\d% in USD \(H1 2026 against H1 2025\)\.$/);
  });

  it("never carries a verdict word, for any company, complete or partial", () => {
    for (const p of [FULL, PARTIAL]) {
      for (const e of p.companies) {
        const r = readsAs(e);
        expect(`${r?.text ?? ""} ${r?.limit ?? ""}`, e.companyId).not.toMatch(VERDICT);
      }
    }
    expect(COMPANIES_LEDE).not.toMatch(VERDICT);
    for (const e of FULL.companies.filter((c) => c.record.kind === "odm")) expect(odmNote(e.fold), e.companyId).not.toMatch(VERDICT);
  });

  it("states the method's identity in the tab header", () => {
    expect(COMPANIES_LEDE).toMatch(/market growth at its mix/);
    expect(COMPANIES_LEDE).toMatch(/outgrowth, the difference in percentage points/);
    // The identity sits above the four one-comparator ODM rows too, which have no mix: it names none.
    expect(COMPANIES_IDENTITY).toBe("Compared revenue growth = market growth + outgrowth");
    expect(COMPANIES_IDENTITY).not.toMatch(/mix|weight/);
  });
});

describe("compared revenue, never called the company's growth", () => {
  it("prints the compared lines' growth with the filing's total beside it — they differ when a line is left out", () => {
    // APR's Korea line has no export comparator, so its compared growth is not
    // its total growth: the cell must carry both, labelled apart.
    const e = by(FULL, "apr");
    const g = companyGrowthCell(e);
    expect(g.usd).toBe(e.fold.mix!.company.usd.growth);
    expect(g.total).toBe(e.fold.total.usd.growth);
    expect(g.usd).not.toBeCloseTo(g.total!, 3);
    expect(g.scope).toMatch(/^\d+% of 2Q25 revenue$/);
    expect(g.basis).toMatch(/^The 4 compared lines together, \d+% of 2Q25 revenue: the revenue the market comparison covers, not total revenue\.$/);
    expect(comparedGrowthLabel(e)).toBe("Compared revenue growth");
  });

  it("says Korea entity for an ODM — plural for Cosmecca, which compares two", () => {
    expect(companyGrowthCell(by(FULL, "cosmax")).basis).toMatch(/^The Korea entity only \(1 compared line\), \d+% of H1 2025 revenue/);
    expect(comparedGrowthLabel(by(FULL, "cosmax"))).toBe("Korea-entity revenue growth");
    expect(companyGrowthCell(by(FULL, "cosmecca")).scope).toMatch(/^Korea entities · \d+% of H1 2025 revenue$/);
    expect(comparedGrowthLabel(by(FULL, "cosmecca"))).toBe("Korea entities' revenue growth");
  });

  it("leaves the USD growth out — no reason printed — when a USD/KRW average is missing", () => {
    const p = payload({ fx: fxMap((label) => (label === "H1 2025" ? null : 1400)) });
    const g = companyGrowthCell(by(p, "cosmax"));
    expect(g).toMatchObject({ usd: null, total: null });
    expect("reason" in g).toBe(false);
  });

  it("states in the lede that compared revenue is not total revenue", () => {
    expect(COMPANIES_LEDE).toMatch(/^Compared revenue is the part of a company's revenue that has an export comparator/);
    expect(COMPANIES_LEDE).toMatch(/not its total revenue/);
    expect(COMPANIES_LEDE).toMatch(/Total revenue growth is printed beside it/);
    expect(`${COMPANIES_IDENTITY} ${COMPANIES_LEDE}`).not.toMatch(/company growth|Company growth/);
  });
});

describe("the ODM note on the card", () => {
  it("states the World rule for an ODM whose only compared line is its Korea parent", () => {
    for (const id of ["cosmax", "kolmar-korea", "cnc-intl", "genic"]) {
      expect(odmNote(by(FULL, id).fold), id).toBe(
        "ODM: only the Korea entity is compared, with Korea's total cosmetics exports to the World (most sales go to brand owners whose onward destinations are not disclosed). Overseas plants make and sell locally, so they are listed without an export comparison.",
      );
    }
  });

  it("names Cosmecca's US comparison — the note never says World-only above a line compared with the United States", () => {
    const f = by(FULL, "cosmecca").fold;
    expect(f.lines.filter((l) => l.compared).map((l) => [l.id, l.regions.map((r) => r.key)])).toEqual([
      ["parent", ["WORLD"]],
      ["englewood_korea", ["US"]],
    ]);
    expect(odmNote(f)).toBe(
      "ODM: only the Korea entities are compared — Korea parent with Korea's total cosmetics exports to the World; Englewood Lab Korea with total cosmetics exports to the United States. The World stands in where most sales go to brand owners whose onward destinations are not disclosed. Overseas plants make and sell locally, so they are listed without an export comparison.",
    );
  });

  it("builds the note from the lines for any mixed-region ODM", () => {
    const d = testDriver([line("parent", ["WORLD"], 10_000, 12_000, "proxy", { label: "Korea parent, Test (separate)" }), line("jp", ["JP"], 5_000, 5_500, "proxy", { label: "Tokyo export plant (Korea)" }), line("plant", [], 3_000, 3_000)], { kind: "odm" });
    const p = buildCompaniesPayload({
      now: NOW,
      drivers: [d],
      exports: { ctx: marketContext(syntheticCells("2025-01", "2026-08", GROWTH)), source: "banked", banner: null, state: "current", message: "", behind: false, readFailed: false },
      fx: fxMap(),
      prices: { result: null, failed: [] },
    });
    expect(odmNote(p.companies[0].fold)).toMatch(/^ODM: only the Korea entities are compared — Korea parent with Korea's total cosmetics exports to the World; Tokyo export plant with total cosmetics exports to Japan\. /);
  });
});

describe("the card's sum row", () => {
  it("prints the fold's own totals, which the lines' contributions add up to", () => {
    for (const e of FULL.companies.filter((c) => c.fold.mix?.comparedLines)) {
      const t = contributionTotals(e.fold)!;
      const cmp = e.fold.lines.filter((l) => l.compared);
      const sum = (k: "companyPp" | "marketPp" | "outgrowthPp") => cmp.reduce((s, l) => s + l.contribution![k]!, 0);
      expect(sum("companyPp"), e.companyId).toBeCloseTo(t.companyPp!, 9);
      expect(sum("marketPp"), e.companyId).toBeCloseTo(t.marketPp!, 9);
      expect(sum("outgrowthPp"), e.companyId).toBeCloseTo(t.outgrowthPp!, 9);
    }
    expect(contributionTotals(by(FULL, "ifamily-sc").fold)).toBeNull();
  });

  it("is left out unless all three terms are complete", () => {
    expect(contributionTotals(by(PARTIAL, "silicon2").fold)).toBeNull();
  });
});

describe("FX text", () => {
  it("names the rate, the closes behind it and the source — and is left out when the average was not read", () => {
    const s = SPANS[0];
    expect(fxText(fxAt(1481.558, s), "H1 2026")).toEqual({ text: "H1 2026: ₩1,481.6 per US$, mean of 120 daily closes (Yahoo KRW=X)." });
    expect(fxText(fxAt(null, s, "the period has not ended"), "H1 2026")).toBeNull();
    expect(fxText(null, "H1 2026")).toBeNull();
  });
});

describe("the sparkline's geometry", () => {
  it("keeps the 100 start line in view and puts both ends on the same x", () => {
    const g = sparkGeometry([100, 110, 120], [100, 105, 103], 100, 30);
    expect(g.stock.startsWith("M")).toBe(true);
    expect(g.index!.startsWith("M")).toBe(true);
    expect(g.y100).toBeGreaterThanOrEqual(0);
    expect(g.y100).toBeLessThanOrEqual(30);
    expect(g.end.stockY!).toBeLessThan(g.end.indexY!); // higher value, higher on screen
  });

  it("lifts the pen over a gap, and survives a flat line or a missing index", () => {
    const g = sparkGeometry([null, 100, 100, null, 100], null, 100, 30);
    expect(g.stock.match(/M/g)).toHaveLength(2);
    expect(g.index).toBeNull();
    expect(Number.isFinite(g.y100)).toBe(true);
  });
});

describe("every row can open its Reference profile", () => {
  it("because every declared company is in the universe map", () => {
    const ids = new Set(KBEAUTY_COMPANIES.map((c) => c.id));
    for (const d of COMPANY_DRIVERS) expect(ids.has(d.companyId), d.companyId).toBe(true);
  });
});

// ─── Release 2: concentration as filed ──────────────────────────────────────

import { concentrationRows, customerLine, historyLinkText, regionLine } from "../companiesView";
import { CONCENTRATION_LIMIT } from "../signalsText";
import { historyRecord } from "../companyHistory";

import { companiesPayload } from "./overviewFixtures";

describe("the 10-year link beside a driver card", () => {
  it("says what the card compares: an ODM's parent against the World, never 'the regions it maps to'", () => {
    for (const id of ["cosmax", "kolmar-korea"]) {
      expect(driverById(id)!.kind, id).toBe("odm");
      // Every compared line of an ODM's history is set against the World alone.
      for (const s of historyRecord(id)!.series) if (s.comparator.link !== "none") expect(s.comparator.regions, s.id).toEqual(["WORLD"]);
      expect(historyLinkText(driverById(id)!.kind)).toBe("the Korea parent’s lines, quarter by quarter, against Korea’s total cosmetics exports to the World");
    }
    for (const id of ["amorepacific", "lg-hnh"]) expect(historyLinkText(driverById(id)!.kind), id).toMatch(/to the regions it maps to$/);
  });
});

describe("concentration as filed — the driver card's block (neutral by rule)", () => {
  const rows = (id: string) => {
    const d = driverById(id)!;
    const fold = companiesPayload().companies.find((c) => c.companyId === id)!.fold;
    return concentrationRows(d, fold);
  };

  it("prints the largest customer with its basis, period, whether it is named, a derived mark and the prior", () => {
    expect(rows("clio").customers!.text).toBe("Largest customer: 35.7% of revenue, H1 2026 (consolidated, unnamed, derived); H1 2025: 31.6%");
    expect(rows("clio").customers!.bar).toBeCloseTo(0.3574, 6);
    expect(rows("clio").customers!.tick).toBeCloseTo(0.3158, 6);
    expect(rows("clio").customers!.derived[0]).toBe("H1 2026: ₩59,030,832k ÷ consolidated revenue ₩165,153,041,056 = 35.74%");
    expect(rows("vt").customers!.text).toBe("Largest customer: 11.6% of revenue, H1 2026 (consolidated, unnamed); H1 2025: 19.2%");
    expect(rows("vt").customers!.derived[0]).toMatch(/Printed ratio 0\.1160/);
    // Silicon2's figure is the largest of the customers II.4 NAMES, per business unit: no more than that is claimed.
    expect(rows("silicon2").customers!.text).toBe("Largest named customer: 4.1% of revenue, H1 2026 (consolidated, Boots UK); H1 2025: 5.5% (Orien Trade Group)");
    expect(driverById("silicon2")!.customers.measure).toBe("largest_named");
  });

  it("prints top-N shares as stated, approximate where the filing says so, named where it names them", () => {
    expect(rows("cnc-intl").customers!.text).toBe("Top three customers: about 24.5% of revenue, H1 2026 report (consolidated, unnamed); H1 2025 report: about 28.0%");
    expect(rows("kolmar-korea").customers!.text).toBe("Top five customers: 36.0% of revenue, H1 2026 report (parent, named in the filing); H1 2025 report: 34.2%");
    expect(rows("kolmar-korea").customers!.title).toContain("H1 2026 report: Atomy, Goodai Global, CJ Olive Young, The Pure Lab, The Founders");
  });

  it("states the two absences in words — never a blank, never 0% — and prints no prior that was not disclosed", () => {
    expect(rows("amorepacific").customers!.text).toBe("No customer at 10% of revenue or more is disclosed (H1 2026); H1 2025 likewise");
    expect(rows("dalba-global").customers!.text).toBe("Largest customer: 10.1% of revenue, H1 2026 (consolidated, unnamed, derived); none at 10% or more in H1 2025");
    expect(rows("dalba-global").customers!.tick).toBeNull();
    expect(rows("cosmecca").customers!.text).toBe("Largest customer: 16.0% of revenue, H1 2026 (parent, unnamed, derived); none at 10% or more in H1 2025");
    // Nothing recorded: the line is left out, never "Customers: not recorded".
    const nr = customerLine({ ...driverById("cosmax")!.customers, current: { state: "not_recorded", period: "H1 2026" }, prior: { state: "not_recorded", period: "H1 2025" } });
    expect(nr).toBeNull();
  });

  it("prints the largest disclosed region line, export-linked and compared shares", () => {
    const apr = rows("apr").region!;
    expect(apr.text).toMatch(/^Largest region line: \S.* \d+% of 2Q26 revenue \(2Q25 \d+%\) · 2Q26: export-linked \d+% · compared \d+% \(2Q25 \d+%\)$/);
    expect(rows("ifamily-sc").region).toBeNull();
    // Without a fold (not loaded yet) the compared share is left out, not guessed.
    expect(regionLine(driverById("lg-hnh")!, null)!.text).toBe("Largest region line: Korea 66% of H1 2026 revenue (H1 2025 68%) · H1 2026: export-linked 34%");
  });

  it("names the period of every share, and prints the prior compared share the identity's 'Covers x%' states", () => {
    // Live, APR's card read "Covers 77% of 2Q25 revenue" beside an unlabelled "compared 92%" (2Q26): two "compared" shares.
    for (const id of ["apr", "silicon2", "amorepacific", "lg-hnh", "clio"]) {
      const d = driverById(id)!;
      const fold = companiesPayload().companies.find((c) => c.companyId === id)!.fold;
      const t = rows(id).region!.text;
      expect(t, id).toContain(` · ${d.current.label}: export-linked `);
      expect(t, id).toContain(` · compared ${Math.round(fold.mix!.coverage.current * 100)}% (${d.prior.label} ${Math.round(fold.mix!.coverage.prior * 100)}%)`);
      expect(fold.readsAs!.limit, id).toContain(`Covers ${Math.round(fold.mix!.coverage.prior * 100)}% of ${d.prior.label} revenue.`);
    }
    expect(rows("apr").region!.text).toMatch(/ · 2Q26: export-linked 92% · compared 92% \(2Q25 77%\)$/);
  });

  it("puts a line's share on the revenue bar's basis where an elimination line exists — never a gross line over net revenue", () => {
    // Cosmax's Korea parent is separate revenue, sales to its own subsidiaries included; only the −₩209.3bn
    // inter-segment elimination removes them. ₩941.7bn ÷ consolidated ₩1,476.9bn printed "64%" beside the bar's 56%.
    const cosmax = driverById("cosmax")!;
    const parent = cosmax.lines.find((l) => l.id === "parent")!;
    expect(Math.round((parent.current / cosmax.total.current) * 100)).toBe(64);
    expect(rows("cosmax").region!.text).toMatch(/^Largest disclosed line: Korea parent 56% of H1 2026 revenue before eliminations \(H1 2025 55%\) · H1 2026: compared via a proxy 56% · compared 56% \(after eliminations: 64% of H1 2026 revenue, 65% of H1 2025\)$/);
    expect(rows("kolmar-korea").region!.text).toMatch(/^Largest disclosed line: Korea parent 47% of H1 2026 revenue before eliminations /);
    let checked = 0;
    for (const d of COMPANY_DRIVERS) {
      if (d.regionalSplit === "not_disclosed") continue;
      const fold = companiesPayload().companies.find((c) => c.companyId === d.companyId)!.fold;
      const r = concentrationRows(d, fold).region!;
      const bar = mixBar(fold, "current");
      const top = [...bar.segments].sort((a, b) => b.share - a.share)[0];
      if (!d.lines.some((l) => l.current < 0)) {
        expect(r.text, d.companyId).not.toMatch(/before eliminations/);
        continue;
      }
      // The same share, and the same words, as the bar beside it.
      expect(r.bar, d.companyId).toBeCloseTo(top.share, 12);
      expect(bar.caption, d.companyId).toMatch(/shares before eliminations$/);
      expect(r.text, d.companyId).toContain(" revenue before eliminations ");
      expect(r.barOf, d.companyId).toMatch(/before eliminations$/);
      expect(r.title, d.companyId).toMatch(/Before eliminations: shares of the positive lines' gross sum/);
      if (fold.mix) expect(r.text, d.companyId).toContain(` · compared ${Math.round(bar.comparedShare * 100)}% `);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(4);
  });

  it("brackets the identity's own 'Covers x%' on every card — an ODM with an elimination line included", () => {
    // Live, Cosmax read "compared 56% (H1 2025 55%)" — the bar's gross basis — beside "Covers 65% of H1 2025
    // revenue" and the table's "Korea entity · 65% of H1 2025 revenue": two H1 2025 compared shares, 10pp apart.
    // Then "compared 56% (65% of H1 2025 revenue)": a before-eliminations share beside an after-eliminations one,
    // so coverage seemed to fall 9pp. The bracket now gives both periods on the identity's basis (64%, 65%).
    expect(rows("cosmax").region!.text).toContain(" · compared 56% (after eliminations: 64% of H1 2026 revenue, 65% of H1 2025)");
    // Kolmar Korea's line table reads the parent 44% → 49%; the bracket says the same, not "47% (44% …)".
    expect(rows("kolmar-korea").region!.text).toMatch(/ · compared \d+% \(after eliminations: 49% of H1 2026 revenue, 44% of H1 2025\)$/);
    expect(companiesPayload().companies.find((c) => c.companyId === "cosmax")!.fold.readsAs!.limit).toContain("Covers 65% of H1 2025 revenue.");
    let elims = 0;
    for (const d of COMPANY_DRIVERS) {
      if (d.regionalSplit === "not_disclosed") continue;
      const fold = companiesPayload().companies.find((c) => c.companyId === d.companyId)!.fold;
      if (!fold.mix) continue;
      const covers = Math.round(fold.mix.coverage.prior * 100);
      expect(fold.readsAs!.limit, d.companyId).toContain(`Covers ${covers}% of ${d.prior.label} revenue.`);
      const r = concentrationRows(d, fold).region!;
      if (d.lines.some((l) => l.current < 0)) {
        // The line's own shares are before eliminations; the bracket gives both periods on the identity's basis, in its words.
        const now = Math.round(fold.mix.coverage.current * 100);
        expect(r.text, d.companyId).toMatch(new RegExp(` · compared \\d+% \\(after eliminations: ${now}% of ${d.current.label} revenue, ${covers}% of ${d.prior.label}\\)$`));
        expect(r.title, d.companyId).toContain(`in brackets their share of ${d.current.label} and ${d.prior.label} revenue after eliminations`);
        elims++;
      } else {
        expect(r.text, d.companyId).toMatch(new RegExp(` · compared ${Math.round(fold.mix.coverage.current * 100)}% \\(${d.prior.label} ${covers}%\\)$`));
      }
    }
    // Cosmax, Cosmecca, Kolmar Korea and C&C International carry an elimination or adjustment line.
    expect(elims).toBeGreaterThanOrEqual(4);
  });

  it("calls the bracket a weighting basis only where the comparison has a mix — one compared line has no weights", () => {
    // The tooltip read "the basis the comparison weights by" on Cosmax, Kolmar Korea, C&C and Genic, whose
    // comparison is one line set against its comparator alone. It keys on the number of lines, as the cells do.
    const one: string[] = [];
    for (const d of COMPANY_DRIVERS) {
      if (d.regionalSplit === "not_disclosed") continue;
      const fold = companiesPayload().companies.find((c) => c.companyId === d.companyId)!.fold;
      if (!fold.mix?.comparedLines) continue;
      const title = concentrationRows(d, fold).region!.title;
      if (fold.lines.filter((l) => l.compared).length === 1) {
        one.push(d.companyId);
        expect(title, d.companyId).not.toMatch(/weights by|weighted|mix/);
        expect(title, d.companyId).toMatch(/the (basis|period) of the identity's "Covers"/);
      } else {
        expect(title, d.companyId).toMatch(/the (basis|period) the comparison weights by/);
      }
    }
    expect(one).toEqual(expect.arrayContaining(["cosmax", "kolmar-korea"]));
    expect(concentrationRows(driverById("cosmax")!, companiesPayload().companies.find((c) => c.companyId === "cosmax")!.fold).region!.title).toContain(
      `in brackets their share of H1 2026 and H1 2025 revenue after eliminations, the basis of the identity's "Covers" (its H1 2025 share).`,
    );
  });

  it("reads export-linked from each line's own flag, as the revenue table does — Silicon2's Canada and Other countries count", () => {
    const s2 = driverById("silicon2")!;
    // The revenue table calls these two "no comparator": exported, but no export region represents them.
    for (const id of ["canada", "other"]) expect(s2.lines.find((l) => l.id === id), id).toMatchObject({ exportLinked: true, mapping: "none" });
    // Everything but Korea (₩14.6bn of ₩749.2bn) is exported: 98%, not the 72% the mapped lines alone sum to.
    const korea = s2.lines.find((l) => l.id === "korea")!;
    expect(s2.lines.filter((l) => !l.exportLinked)).toEqual([korea]);
    expect(Math.round((1 - korea.current / s2.total.current) * 100)).toBe(98);
    expect(regionLine(s2, null)!.text).toBe("Largest region line: EU 33% of H1 2026 revenue (H1 2025 29%) · H1 2026: export-linked 98%");
    expect(rows("silicon2").region!.text).toBe("Largest region line: EU 33% of H1 2026 revenue (H1 2025 29%) · H1 2026: export-linked 98% · compared 72% (H1 2025 67%)");
    // d'Alba's Canada (₩8.8bn) is the same case: 72%, beside 70% compared.
    // Its shares are before eliminations, so the bracket gives both periods on the identity's basis ("Covers 59% of H1 2025 revenue").
    expect(rows("dalba-global").region!.text).toMatch(/ · H1 2026: export-linked 72% · compared 70% \(after eliminations: 70% of H1 2026 revenue, 59% of H1 2025\)$/);
  });

  it("never prints an export-linked share below the compared share for a company whose lines are regions", () => {
    for (const d of COMPANY_DRIVERS) {
      if (d.kind === "odm" || d.regionalSplit === "not_disclosed") continue;
      const m = rows(d.companyId).region!.text.match(/ · [^·:]+: export-linked (\d+)% · compared (\d+)% \([^)]+\)$/);
      expect(m, d.companyId).not.toBeNull();
      expect(Number(m![1]), d.companyId).toBeGreaterThanOrEqual(Number(m![2]));
    }
  });

  it("names the parent basis where the lines are not consolidated — VT's regions are its IR deck's separate split", () => {
    expect(COMPANY_DRIVERS.filter((d) => d.linesBasis).map((d) => d.companyId)).toEqual(["vt"]);
    expect(driverById("vt")!.basis).toMatch(/Separate \(parent\) basis/);
    const vt = rows("vt");
    // Beside it, the customer line names its own (consolidated) basis.
    expect(vt.customers!.text).toMatch(/\(consolidated, unnamed\)/);
    expect(vt.region!.text).toBe("Largest region line: Japan 29% of H1 2026 parent revenue (H1 2025 41%) · H1 2026: export-linked 65% · compared 65% (H1 2025 68%)");
    expect(vt.region!.title).toContain("Parent (separate) basis: shares of the parent company's own revenue, not consolidated revenue.");
    for (const id of ["apr", "silicon2", "lg-hnh", "cosmax"]) {
      expect(rows(id).region!.text, id).not.toMatch(/parent revenue/);
      expect(rows(id).region!.title, id).not.toMatch(/Parent \(separate\)/);
    }
  });

  it("never counts an ODM's proxy line as export-linked — Genic books about 92% of revenue in Korea", () => {
    // The whole Korea parent, domestic sales included, is compared with World
    // exports only because onward destinations are not disclosed.
    expect(regionLine(driverById("genic")!, null)!.text).toBe("Largest disclosed line: Korea parent 100% of H1 2026 revenue (H1 2025 100%) · H1 2026: compared via a proxy 100%");
    // Cosmecca's consolidation adjustments (−₩34.2bn) put its shares on the bar's gross basis, as the bar says.
    expect(regionLine(driverById("cosmecca")!, null)!.text).toBe("Largest disclosed line: Korea parent 68% of H1 2026 revenue before eliminations (H1 2025 53%) · H1 2026: compared via a proxy 76%");
    expect(rows("genic").region!.text).toMatch(/ · H1 2026: compared via a proxy 100% · compared \d+% \(H1 2025 \d+%\)$/);
    expect(rows("genic").region!.title).toMatch(/Compared via a proxy: .*not counted as export-linked\./);
    for (const d of COMPANY_DRIVERS) {
      const t = regionLine(d, null)?.text ?? "";
      if (d.kind === "odm") {
        expect(t, d.companyId).toMatch(/^Largest disclosed line: /);
        expect(t, d.companyId).not.toMatch(/export-linked/);
      } else if (d.regionalSplit !== "not_disclosed") {
        // A brand, distributor or conglomerate's lines are regions; none has a proxy line.
        expect(t, d.companyId).toMatch(/^Largest region line: .* · [^·:]+: export-linked \d+%$/);
      }
    }
  });

  it("prints export-linked beside the proxy clause when an entity has region-mapped lines too", () => {
    const d = driverById("cosmecca")!;
    const mixed = { ...d, lines: d.lines.map((l) => (l.id === d.lines[2].id ? { ...l, mapping: "direct" as const } : l)) };
    expect(regionLine(mixed, null)!.text).toBe("Largest disclosed line: Korea parent 68% of H1 2026 revenue before eliminations (H1 2025 53%) · H1 2026: export-linked 8% · compared via a proxy 68%");
  });

  it("is neutral for every company — never amber, never green or red — with one Limit for the 10% rule", () => {
    for (const d of COMPANY_DRIVERS) {
      const r = concentrationRows(d, null);
      if (r.customers) expect(r.customers.tone, d.companyId).toBe("neutral");
      if (r.region) expect(r.region.tone, d.companyId).toBe("neutral");
      expect("footnote" in r).toBe(false);
      if (r.customers) expect(r.customers.text.length, d.companyId).toBeGreaterThan(10);
    }
  });

  it("states the 10% rule once, in the Limit — as what the notes must disclose", () => {
    expect(rows("silicon2").customers!.text).toMatch(/^Largest named customer: 4\.1% of revenue/);
    expect(CONCENTRATION_LIMIT).toMatch(/The notes must disclose a customer at 10% of revenue or more/);
    expect(CONCENTRATION_LIMIT).toMatch(/'no customer at 10% or more' means none that large, not none/);
    expect(CONCENTRATION_LIMIT).not.toMatch(/only at 10%/);
  });
});
