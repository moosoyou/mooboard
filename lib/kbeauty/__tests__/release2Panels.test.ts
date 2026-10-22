import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildTradePayload } from "../trade";
import { breadthChartMonths, breadthSeries, hasBreadthReading } from "../tradeBreadth";
import { syntheticCells } from "./companyFixtures";

/**
 * Release 2's sections, guarded at the source: where they sit, what they are
 * called, and which hues they may wear. The arithmetic and the sentences are
 * pinned by their own modules' tests (tradeBreadth, companyShelf,
 * shelfConcentration, companiesView, signalsText); these guards keep the
 * panels from drifting off them — a hand-written green, a section renamed to
 * a verdict, a fetch that bypasses the Shelf tab's cache.
 */
const ROOT = path.resolve(__dirname, "../../..");
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");
const C = (f: string) => read(`components/kbeauty/${f}`);
const R2 = ["ExportsBreadth.tsx", "ExportsUnitValue.tsx", "ShelfConcentration.tsx", "CompanyShelf.tsx", "CompanyConcentration.tsx", "SignalBits.tsx"];

describe("Release 2 sections — placement", () => {
  it("orders the Exports tab in chapters: World (series, calendar year) → Destinations (YTD, grid, breadth, mix) → Countries → Products (unit value, devices) → method", () => {
    const s = C("ExportsPanel.tsx");
    const at = (needle: string) => {
      const i = s.indexOf(needle);
      expect(i, needle).toBeGreaterThan(-1);
      return i;
    };
    const order = [
      at('<Chapter id="world"'),
      at("<ExportsSeriesChart series={world}"),
      at("<ExportsSeasonal "),
      at('<Chapter id="destinations"'),
      at("<ExportsYtd "),
      at('title="Destination × category"'),
      at("<ExportsBreadth "),
      at("<ExportsMixShift "),
      at('<Chapter id="countries"'),
      at("<ExportsCountries "),
      at('<Chapter id="products"'),
      at("<ExportsUnitValue "),
      at("<ExportsDevices "),
      at(">Method</summary>"),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("asks for the whole bank on the Exports tab and leaves the Overview on the default window", () => {
    expect(C("ExportsPanel.tsx")).toMatch(/useTrade\(EXPORTS_TAB_MONTHS\)/);
    expect(C("OverviewPanel.tsx")).toMatch(/useTrade\(\)/);
  });

  it("puts Who holds the K-beauty shelf between the backdrop and the owner scorecard", () => {
    const s = C("ShelfHistoryPanel.tsx");
    const b = s.indexOf("<Backdrop data={data} />");
    const c = s.indexOf("<ShelfConcentration ");
    const sc = s.indexOf("<Scorecard ");
    expect(b).toBeGreaterThan(-1);
    expect(b < c && c < sc).toBe(true);
  });

  it("orders the driver card: revenue lines → Concentration → the section grid → On Amazon → the 10-year link", () => {
    const s = C("CompaniesPanel.tsx");
    const lines = s.indexOf("<LinesTable e={e} totals={totals} />");
    const conc = s.indexOf('<Fold title="Concentration"');
    const grid = s.indexOf('<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">');
    // On Amazon's fold is CompanyShelf's own, so a company with no complete read has no empty fold.
    const shelf = s.indexOf("<CompanyShelf e={e} wide={wide} />");
    // Release 3's link to the four names' 10-year card stays last in the card.
    const history = s.indexOf("10-year view →");
    expect(lines > -1 && history > -1).toBe(true);
    expect(lines < conc && conc < grid && grid < shelf && shelf < history).toBe(true);
    // Open in the lg table, folded on a phone.
    expect(s).toMatch(/<DriverCard e=\{e\} data=\{p\.data\} companyLink=\{p\.companyLink\} wide \/>/);
    expect(s).toMatch(/<DriverCard e=\{e\} data=\{p\.data\} companyLink=\{p\.companyLink\} wide=\{false\} \/>/);
    // No new column, micro-line or sort in the Companies table.
    expect(s).not.toMatch(/CompanyShelf[^\n]*<td|<th[^>]*>\s*Concentration/);
  });

  it("reads the company's shelf through the Shelf tab's own queries, and only for a card on screen", () => {
    const s = C("CompanyShelf.tsx");
    expect(s).toMatch(/useShelfHistories\(COMPANY_SHELF_NODES\)/);
    expect(s).not.toMatch(/fetch\(/);
    expect(s).toMatch(/useDisplayed/);
  });
});

describe("Release 2 sections — words", () => {
  it("names each section as the spec does", () => {
    expect(C("ExportsBreadth.tsx")).toContain('title="Breadth and concentration"');
    expect(C("ExportsUnitValue.tsx")).toContain('title="Volume and unit value"');
    expect(C("ShelfConcentration.tsx")).toContain(">Who holds the K-beauty shelf<");
    expect(C("CompanyShelf.tsx")).toContain('const FOLD_TITLE = "On Amazon · last 30 days";');
    expect(C("CompaniesPanel.tsx")).toContain('title="Concentration"');
  });

  it("never says 'sustainability' on screen", () => {
    for (const f of [...R2, "ExportsPanel.tsx", "OverviewPanel.tsx", "CompaniesPanel.tsx", "ShelfHistoryPanel.tsx", "ReferenceDrawer.tsx"]) {
      expect(C(f), f).not.toMatch(/sustainab/i);
    }
  });

  it("prints every section's limit line, never only as a tooltip", () => {
    expect(C("ExportsBreadth.tsx")).toMatch(/Limit\.<\/span> \{breadthLimit\(/);
    expect(C("ExportsUnitValue.tsx")).toMatch(/Limit\.<\/span> \{UNIT_VALUE_LIMIT\}/);
    expect(C("ShelfConcentration.tsx")).toMatch(/Limit\.<\/span> \{SHELF_CONCENTRATION_LIMIT\}/);
    expect(C("CompanyShelf.tsx")).toMatch(/Limit\.<\/span> \{t\.limit\}/);
    expect(C("CompanyConcentration.tsx")).toMatch(/Limit\.<\/span> \{CONCENTRATION_LIMIT\}/);
  });
});

describe("Breadth · months without a reading", () => {
  it("draws no hatch and no legend for them: a month without a complete reading is a plain gap, and the chart starts at the first reading", () => {
    const s = C("ExportsBreadth.tsx");
    expect(s).not.toMatch(/BREADTH_HATCH_LEGEND|HatchPattern|UNREAD_HATCH|url\(#bh-|never counted as falling/);
    expect(s).toMatch(/if \(!hasBreadthReading\(m\)\) return null;/);
    // Sheet masks around Oct 2019: every member read, but the code split sits inside the windows — no reading there.
    const cells = syntheticCells("2018-01", "2021-09", { month: {} });
    const p = buildTradePayload({ cells, runs: [], now: new Date("2021-10-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2018-01" });
    const series = breadthSeries(p.bases.all, p.periods, "sheet_masks");
    const broken = series.filter((m) => m.state === "break");
    expect(broken.length).toBeGreaterThan(0);
    for (const m of broken) expect(hasBreadthReading(m), m.period).toBe(false);
    expect(series.some((m) => m.state === "world_unread")).toBe(false);
    // The chart's months start at the first reading, so the split's months before it are not an empty run on the axis.
    const shown = breadthChartMonths(series);
    expect(shown.length === 0 || hasBreadthReading(shown[0])).toBe(true);
  });
});

describe("Release 2 sections — hues", () => {
  it("maps each tone to the one hue that means it", () => {
    const s = C("SignalBits.tsx");
    for (const [tone, cls] of [
      ["tradable", "text-tradable"],
      ["caution", "text-caution"],
      ["up", "text-up"],
      ["down", "text-down"],
      ["flat", "text-text-dim"],
      ["neutral", "text-text-faint"],
      ["tradable", "fill-tradable-mark"],
      ["caution", "fill-caution-mark"],
      ["up", "fill-up-mark"],
      ["down", "fill-down-mark"],
      ["flat", "fill-faint-mark"],
      ["neutral", "fill-faint-mark"],
    ]) {
      expect(s, `${tone} → ${cls}`).toMatch(new RegExp(`\\b${tone}: "${cls}"`));
    }
  });

  it("writes no movement or tradable class by hand: tones come from signalsText through SignalBits", () => {
    for (const f of R2.filter((f) => f !== "SignalBits.tsx")) {
      expect(C(f), f).not.toMatch(/\b(?:text|bg|fill|stroke|border)-(?:up|down)\b/);
      expect(C(f), f).not.toMatch(/\b(?:text|bg|fill|stroke|border)-tradable/);
    }
  });

  it("keeps concentration as filed neutral: no amber, no green or red, no blue", () => {
    const s = C("CompanyConcentration.tsx");
    expect(s).not.toMatch(/\b(?:text|bg|fill|stroke|border)-(?:caution|tradable|up|down)|CautionChip|TONE_|MOVEMENT_TONE|moveText|TICKER_CHIP/);
    // The bar is the shared one, left on its neutral default.
    expect(s).toMatch(/<ShareBar /);
    expect(s).not.toMatch(/tradable(=|:)/);
  });

  it("draws the top owner's bar blue only when it can be bought today", () => {
    const s = C("ShelfConcentration.tsx");
    expect(s).toMatch(/tradable=\{tone === "tradable"\}/);
    expect(s).toMatch(/const tone = ownerTone\(t\)/);
  });

  it("keeps blue off the Exports sections entirely", () => {
    for (const f of ["ExportsBreadth.tsx", "ExportsUnitValue.tsx"]) expect(C(f), f).not.toMatch(/tradable|TICKER_CHIP/);
  });
});

describe("Release 2 sections — widths", () => {
  it("shows Who holds the K-beauty shelf as a table only from lg: at 768px its eight columns pushed the History panel 2px sideways", () => {
    const s = C("ShelfConcentration.tsx");
    expect(s).toMatch(/className="hidden lg:block"/);
    expect(s).toMatch(/lg:hidden"/);
    expect(s).not.toMatch(/\bmd:(?:block|hidden)\b/);
  });

  it("leaves one space before 'How this is counted →', not a space and a margin", () => {
    for (const f of R2) expect(C(f), f).not.toMatch(/<AboutLink [^>]*className="[^"]*\bml-/);
  });
  it("keeps a market's date in the Overview Shelf tile on one line ('Japan · 4 / Oct' split it at 375px)", () => {
    expect(C("OverviewPanel.tsx")).toMatch(/<span className="num whitespace-nowrap text-micro text-text-faint">· \{dayMonthLabel\(m\.latest\.date\)\}<\/span>/);
  });
  it("writes a month on the breadth matrix's axis as 'Sep ’24' — 'Sep 24' read as the board's day-month dates", () => {
    const s = C("ExportsBreadth.tsx");
    expect(s).toMatch(/`\$\{shortMonth\(m\.period\)\} ’\$\{String\(periodYear\(m\.period\)\)\.slice\(2\)\}`/);
    expect(s).toMatch(/const ticks = contributionTicks\(lo, hi, k\);/);
  });
  it("keeps the shelf table's window on one line beside a cell of ticker chips ('to 5' / 'Oct' at 1440) — dated, its days read only when fewer, as Korea's share prints them", () => {
    const s = C("ShelfConcentration.tsx");
    // 21 Oct 2026: every Amazon mean names its window ("15–21 Oct"), and "2 of 7 days read" only when a day was not read.
    expect(s).toMatch(/<span className=\{`num whitespace-nowrap text-micro font-normal text-text-faint \$\{inline \? "" : "block"\}`\}>\s*\{spanText\(l\.window\.from, l\.window\.to\)\}\s*\{readOf\(l\.window\)\}/);
    expect(s).toContain("const readOf = (w: { days: number }) => (w.days < SHELF_WINDOW_DAYS ? ` · ${w.days} of ${SHELF_WINDOW_DAYS} days read` : \"\");");
    expect(s).not.toMatch(/collected since/);
  });
});

describe("Release 1's driver card at 320px", () => {
  it("lets the share-price table wrap under its spark and scroll in its own box — the page never scrolls sideways", () => {
    // Live at 320: the 'Share price vs KOSPI/KOSDAQ' table (162px) beside the 150px spark pushed the page 31–37px wide.
    const s = C("CompaniesPanel.tsx");
    const i = s.indexOf("function StockDetail");
    const body = s.slice(i, s.indexOf("\n}\n", i));
    expect(body).toMatch(/<div className="flex flex-wrap items-start gap-3">\s*<Spark /);
    expect(body).toMatch(/<div className="min-w-0 max-w-full overflow-x-auto">\s*<table /);
  });
});

describe("Release 2 sections — marks", () => {
  it("labels the unit-value axis with the set that fits at its own widths — no fixed 260px rule", () => {
    const s = C("ExportsUnitValue.tsx");
    expect(s).toMatch(/unitAxisLabels\(pw\)\.map\(/);
    expect(s).not.toMatch(/pw < 260/);
    expect(s).toMatch(/const x = \(v: number\) => unitAxisX\(v, pw\);/);
  });

  it("draws the kilograms ring under the $/kg dot, and around it where the two meet (live: China Skincare, both −14%)", () => {
    const s = C("ExportsUnitValue.tsx");
    const ring = s.indexOf("<Dot v={r.k}");
    const dot = s.indexOf("<Dot v={r.p}");
    expect(ring).toBeGreaterThan(-1);
    expect(dot).toBeGreaterThan(ring);
    expect(s).toMatch(/around=\{meets\(r\.k, r\.p, x\)\}/);
    expect(s).toMatch(/r=\{around \? AROUND_R : 4\}/);
  });
});
