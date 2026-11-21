import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ABOUT_THE_DATA, LEAVES_OUT_HEADING, deniedNamesSentence, territorySentences } from "../aboutData";
import { aliasesFrom } from "../attribution";
import { concentrationRows, fxText, nowcastCell, readsAs, regionLine, rowModel } from "../companiesView";
import { COMPANY_DRIVERS, driverById, type CompanyDriver, type RevenueLine } from "../companyDrivers";
import { COMPANY_HISTORIES, historyRecord } from "../companyHistory";
import { COMPANIES_METHOD, applyRegister, foldCompany, isCompared, marketContext, registerTouches } from "../companyFold";
import { foldCompanyHistory, historyFxKeys, type CompanyHistoryFold } from "../companyHistoryFold";
import * as historyView from "../companyHistoryView";
import { NOT_FULLY_READ_RULE, REGISTER_RULE, SMALL_LINE_LABEL, WEAK_LINK_RULE, dayLabel } from "../companyRules";
import { HELD_FLAGS, chartDomain, chartLabel, chartModel, drawnLines, exportsLegend, mixText, readout, runningText, shareText, statBoxes } from "../companyHistoryView";
import type { FxAverage } from "../fx";
import { MIN_CLOSES_PER_MONTH } from "../fx";
import { BARE_TOLERANCE, WINDOW_OK_DAYS } from "../history";
import { MIN_HISTORY_DAYS } from "../historyNodes";
import { NODES } from "../nodes";
import { marketInProse } from "../marketplaces";
import { CROSS_MARKETS, companiesRead, crossCheck, demandRead } from "../overview";
import * as overviewText from "../overviewText";
import { breadthLine, companiesText, demandText } from "../overviewText";
import { INCUMBENCY_MIN_SPAN } from "../shelfConcentration";
import * as signalsText from "../signalsText";
import { breadthText, unitValueText } from "../signalsText";
import { SMALL_BASE_RULE, SMALL_BASE_USD, UNWEIGHED_MAX, buildTradePayload } from "../trade";
import { MIN_READABLE_SLOTS, breadthAt, contributions, unitValueBasisReason, unitValueOffered, unitValueSplit } from "../tradeBreadth";
import { CODE_SPLITS } from "../tradeCodes";
import { monthLabel } from "../tradePeriods";
import * as tradeView from "../tradeView";
import { KBEAUTY_COMPANIES } from "../universe";
import { boardBefore3Q26, fxAt, syntheticCells } from "./companyFixtures";
import { GERMANY_UNREAD, companiesPayload, cube, shelfRead } from "./overviewFixtures";

/**
 * FACT-ONLY (2026-10-05): "We want clear/fact only data to be presented — if
 * data isn't complete we can just decide to not put it." The board's face
 * shows complete facts only: a figure whose inputs are incomplete is left out,
 * with no placeholder, chip or hatch in its place, and the omission is stated
 * once, in the Reference ("What the board leaves out, and why"), from the same
 * constants and rules that decide it.
 *
 * These are the change's guards: the face's source carries no placeholder;
 * the face's sentences, fed incomplete inputs, name nothing incomplete; the
 * Reference's list is generated from the deciding constants; and the
 * weak-line and register changes move the company numbers by exactly what
 * the records say (pinned before and after).
 */

const ROOT = path.resolve(__dirname, "../../..");
const DIR = path.join(ROOT, "components/kbeauty");

/** The Reference and maintainer-only views: the one place an omission may be named. */
const NOT_FACE = new Set(["ReferenceDrawer.tsx", "LongRunDisclosure.tsx", "UniverseRows.tsx", "ReferenceLinks.tsx", "UnmappedPanel.tsx", "MaintFlag.tsx"]);
const FACE_FILES = fs.readdirSync(DIR).filter((f) => f.endsWith(".tsx") && !NOT_FACE.has(f));

/** Source with comments blanked (line numbers kept), so a comment may explain what the code no longer prints. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/** The placeholders the face used to print beside an incomplete figure — and the marks drawn for them. */
const SOURCE_PLACEHOLDERS: [string, RegExp][] = [
  ["hatch pattern", /\bHatchPattern\b|\bUNREAD_HATCH\b|url\(#(?:bh|hatch|unread)-/],
  ["'withheld'", /withheld/i],
  ["'not read'", /\bnot read\b/i],
  ["'n of m read'", /\bof \$\{[^}]+\} read\b|\b\d+ of \d+ read\b/i],
  ["'small base'", /small base/i],
  ["'not comparable'", /\bnot comparable\b/i],
  ["'too few days'", /too few days/i],
  ["'under 30 days'", /under 30 days/i],
  ["'not collected'", /not (?:yet )?collected/i],
  ["'prior unread'", /prior unread|no prior on the axis/i],
  ["'parent not verified'", /parent not verified/i],
  ["'Weak export link'", /weak export link|weakLink/i],
  ["'FX withheld'", /fx withheld/i],
  ["'Price not read'", /price not read/i],
  ["'not offered yet'", /not offered yet|not shown yet/i],
  ["'outside coverage'", /outside coverage/i],
];

/**
 * Words that name a figure as incomplete — none may reach a face sentence.
 * "Not yet filed" is exempt: it names the quarter a company has not reported
 * (a fact about its filings, the Companies cell's own label), not a figure
 * the board is missing.
 */
const INCOMPLETE = /withheld|not read|unread|not fully read|no prior|incomplete|small base|not comparable|not collected|too few|not yet(?! filed)|n\/a\b|no figure|not available|not loaded|exports not|USD\/KRW not/i;

/** Every string leaf of a value (keys are not text). */
function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === "string") out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === "object") for (const v of Object.values(x)) strings(v, out);
  return out;
}

const expectFactsOnly = (texts: (string | null | undefined)[], where: string) => {
  const xs = texts.filter((t): t is string => !!t);
  for (const t of xs) expect(t, `${where}: "${t}"`).not.toMatch(INCOMPLETE);
  return xs.length;
};

// ─── 1. The face's source ────────────────────────────────────────────────────

describe("the face's source carries no incomplete-data placeholder", () => {
  it("scans every component on the board's face (the Reference and the maintainers' views excepted)", () => {
    expect(FACE_FILES.length).toBeGreaterThan(20);
    for (const f of ["OverviewPanel.tsx", "ExportsPanel.tsx", "ShelfPanel.tsx", "ShelfHistoryPanel.tsx", "CompaniesPanel.tsx", "CompanyHistoryView.tsx", "GrowthPairChart.tsx", "HistoryTable.tsx"]) expect(FACE_FILES).toContain(f);
    for (const f of FACE_FILES) {
      const src = stripComments(fs.readFileSync(path.join(DIR, f), "utf8"));
      for (const [name, re] of SOURCE_PLACEHOLDERS) expect(src, `${f}: ${name}`).not.toMatch(re);
    }
  });

  it("keeps no placeholder builder in the shared modules: no hatch, no caution chip, no 'why' for a blank", () => {
    const bits = fs.readFileSync(path.join(DIR, "ExportsBits.tsx"), "utf8");
    expect(bits).not.toMatch(/export (?:function|const) (?:HatchPattern|UNREAD_HATCH)/);
    expect(fs.readFileSync(path.join(DIR, "SignalBits.tsx"), "utf8")).not.toMatch(/export function CautionChip/);
    for (const k of ["BREADTH_HATCH_LEGEND", "foldedSlotText", "unitWhyText"]) expect(Object.keys(signalsText), k).not.toContain(k);
    for (const k of ["coverageText", "shareWithheld"]) expect(Object.keys(tradeView), k).not.toContain(k);
    for (const k of ["SMALL_BASE_LEGEND", "TABLE_WHY_HEADER", "TABLE_WHY_TITLE", "reasonsText", "reasonCodes", "listedLines", "listedSummary", "smallBaseClause"]) expect(Object.keys(historyView), k).not.toContain(k);
    for (const k of ["demandChips", "shelfChips", "brandsChips", "companiesChips"]) expect(Object.keys(overviewText), k).not.toContain(k);
  });

  it("keeps amber where it marks a caution about a complete figure (rule 7): the composite chip on both cards, the ±30% start note", () => {
    for (const f of ["CompaniesPanel.tsx", "CompanyHistoryView.tsx"]) {
      const src = fs.readFileSync(path.join(DIR, f), "utf8");
      expect(src, f).toMatch(/const composite = [^;]*=== "composite";[\s\S]{0,240}composite \? "border-caution-mark bg-caution-tint font-semibold text-caution" : "border-border text-text-faint"/);
    }
    expect(fs.readFileSync(path.join(DIR, "CompaniesPanel.tsx"), "utf8")).toMatch(/startNote\.caution \? "text-caution" : "text-text-faint"/);
  });

  it("prints a $ per kg only for a series of at most two customs lines, and no clause whose figure is missing", () => {
    expect([0, 1, 2, 3, 33].map(unitValueOffered)).toEqual([false, true, true, false, false]);
    const panel = stripComments(fs.readFileSync(path.join(DIR, "ExportsPanel.tsx"), "utf8"));
    // The headline's volume is tonnes only — the all-cosmetics $/kg pools 33 lines.
    expect(panel).not.toMatch(/formatPerKg\(h\.perKg\)/);
    expect(panel).toMatch(/\{h\.kg != null && \(/);
    expect(panel).toMatch(/\{h\.ytd\.value != null && \(/);
    const chart = stripComments(fs.readFileSync(path.join(DIR, "ExportsSeriesChart.tsx"), "utf8"));
    expect(chart).toMatch(/perKgShown=\{unitValueOffered\(lines\)\}/);
    expect(chart).not.toMatch(/`\$\{formatTonnes\(p\.kg\)\} · \$\{formatPerKg\(p\.perKg\)\}`/);
    expect(fs.readFileSync(path.join(DIR, "ExportsDevices.tsx"), "utf8")).toMatch(/lines=\{1\}/);
  });

  it("states the small-base bar once under each table it can blank, and gives a cell with no rate the panel's fill", () => {
    expect(SMALL_BASE_RULE).toBe("YoY is shown where the year-earlier base averages $1mn a month or more.");
    expect(SMALL_BASE_RULE).not.toMatch(INCOMPLETE);
    for (const f of ["ExportsGrid.tsx", "ExportsDevices.tsx"]) expect(fs.readFileSync(path.join(DIR, f), "utf8"), f).toMatch(/\{SMALL_BASE_RULE\}/);
    expect(fs.readFileSync(path.join(DIR, "ExportsGrid.tsx"), "utf8")).toMatch(/cell\?\.movement \? MOVEMENT_TONE\[cell\.movement\]\.tint : "bg-panel"/);
  });

  it("gives every section that fails to load one neutral line, and no setup hint outside development", () => {
    // The words live once, in lib/kbeauty/unavailable.ts (pinned in unavailable.test.ts); the tabs import them.
    const lines = fs.readFileSync(path.join(__dirname, "../unavailable.ts"), "utf8");
    expect(lines).toMatch(/"The export series could not be loaded\."/);
    expect(lines).toMatch(/"The Companies view is not available right now\."/);
    expect(fs.readFileSync(path.join(DIR, "ExportsPanel.tsx"), "utf8")).toMatch(/\{EXPORTS_UNAVAILABLE\}/);
    expect(fs.readFileSync(path.join(DIR, "CompaniesPanel.tsx"), "utf8")).toMatch(/\{COMPANIES_UNAVAILABLE\}/);
    expect(fs.readFileSync(path.join(DIR, "CompanyHistoryView.tsx"), "utf8")).toMatch(/10-year view could not be loaded\./);
  });
});

// ─── 2. The face's sentences, fed incomplete inputs ─────────────────────────

describe("the face's sentences name nothing incomplete, whatever is missing", () => {
  it("Overview and Exports: a destination not read, a bloc not drawn, a failed index", () => {
    let n = 0;
    const c = cube({ WORLD: 1.3, US: 1.2, JP: 0.9 }, { unread: { UK: { from: "2026-08", missing: [0, 1] } } });
    const d = demandRead(c.cube, c.periods, c.destinations)!;
    const t = demandText(d);
    n += expectFactsOnly([t.text, t.limit, breadthLine(d)], "Exports tile");
    const rows = crossCheck({ cube: c.cube, periods: c.periods, end: c.periods.length - 1 }, [shelfRead("UK", "UK", 9, -2), shelfRead("US", "US", 15, null)]);
    // The UK's exports are not read and the US shelf has no change: no row at all.
    expect(rows).toEqual([]);
    for (const p of [companiesPayload({ skip: GERMANY_UNREAD }), companiesPayload({ fxRate: null }), companiesPayload({ noExports: true })]) {
      const r = companiesText(companiesRead(p));
      n += expectFactsOnly([r?.text, r?.limit], "Companies tile");
    }
    // The Exports tab's breadth and unit value at a month with a hole: no sentence rather than a caveated one.
    const cells = syntheticCells("2024-01", "2026-08", { region: { US: 1.3 } }, (partner, _hs, per) => partner === "RU" && per === "2025-02");
    const p = buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2024-01" });
    const at = p.periods.indexOf("2025-03");
    expect(breadthText(breadthAt(p.bases.all, p.periods, at), contributions(p.bases.all, p.periods, at, 3))).toBeNull();
    const end = p.periods.length - 1;
    const b = breadthText(breadthAt(p.bases.all, p.periods, end), contributions(p.bases.all, p.periods, end, 3));
    n += expectFactsOnly([b?.text, b?.limit, unitValueText(unitValueSplit(p.bases.all, p.periods, end, 12, "skincare"), "Skincare")?.text], "Exports tab");
    expect(n).toBeGreaterThan(5);
  });

  it("Companies: every cell, sentence and tooltip, with an export month not read, no USD/KRW, or no export store", () => {
    let n = 0;
    for (const p of [companiesPayload({ skip: GERMANY_UNREAD }), companiesPayload({ fxRate: null }), companiesPayload({ noExports: true })])
      for (const e of p.companies) {
        const d = driverById(e.companyId)!;
        n += expectFactsOnly(
          [...strings(rowModel(e)), ...strings(readsAs(e)), ...strings(nowcastCell(e.nowcast)), ...strings(fxText(e.fold.fx.current, e.fold.current.label)), ...strings(concentrationRows(d, e.fold))],
          e.companyId,
        );
      }
    expect(n).toBeGreaterThan(100);
  });

  it("the 10-year card: the store down, Russia never read, or USD/KRW short — the drawn lines' words and numbers only", () => {
    const flat = (r: ReturnType<typeof historyRecord>, over: Record<string, number | null> = {}) =>
      new Map<string, FxAverage>(historyFxKeys(r!).map((k) => [k, { rate: k in over ? over[k] : 1400 } as FxAverage]));
    const cells = syntheticCells("2016-09", "2026-08", { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } });
    const faceOf = (f: CompanyHistoryFold): string[] => {
      const out: string[] = [];
      for (const v of f.views) {
        out.push(v.header, v.coverage ?? "");
        for (const l of drawnLines(v)) {
          out.push(l.text.summary ?? "", l.text.trailingSummary ?? "", l.text.readsAs ?? "", l.text.trailingReadsAs ?? "", l.text.limit, exportsLegend(l), shareText(l) ?? "", mixText(l)?.text ?? "");
          for (const m of ["quarter", "trailing"] as const) {
            const s = statBoxes(f, l, m);
            if (s) out.push(s.period, ...s.boxes.flatMap((b) => [b.label, b.value, b.sub]));
            out.push(chartLabel(f.name, l, m, f));
            const domain = chartDomain(v, m);
            if (!domain.length) continue;
            const model = chartModel(l, m, domain);
            for (const slot of model.slots) {
              const r = readout(f, l, slot, m);
              out.push(r.head, ...r.parts.map((x) => x.text));
            }
            if (model.running) out.push(runningText(model.running).text);
          }
        }
      }
      return out;
    };
    let n = 0;
    for (const r of COMPANY_HISTORIES) {
      const record = historyRecord(r.companyId)!;
      for (const [tag, f] of [
        ["store down", foldCompanyHistory({ record, market: null, marketUnavailable: "Export store could not be read: timeout", fx: flat(record) })],
        ["Russia never read", foldCompanyHistory({ record, market: marketContext(cells.filter((c) => c.partner !== "RU")), fx: flat(record) })],
        ["USD/KRW short", foldCompanyHistory({ record, market: marketContext(cells), fx: flat(record, { "2024-Q3": null, "2025-Q3": null }) })],
      ] as const)
        n += expectFactsOnly(faceOf(f), `${r.companyId} (${tag})`);
    }
    expect(n).toBeGreaterThan(300);
  });
});

// ─── 3. The Reference: what the board leaves out, and why ───────────────────

describe("the Reference states every omission once, from the constants that decide it", () => {
  const entry = (id: string) => ABOUT_THE_DATA.find((s) => s.id === id)!;
  const out = (id: string) => entry(id).leavesOut.join(" ");

  it("gives every source its list, under one heading the drawer renders", () => {
    for (const s of ABOUT_THE_DATA) expect(s.leavesOut.length, s.id).toBeGreaterThan(0);
    expect(LEAVES_OUT_HEADING).toBe("What the board leaves out, and why");
    const drawer = fs.readFileSync(path.join(DIR, "ReferenceDrawer.tsx"), "utf8");
    expect(drawer).toMatch(/\{LEAVES_OUT_HEADING\}/);
    expect(drawer).toMatch(/s\.leavesOut\.map\(/);
  });

  it("Korea Customs: the small-base bar, the readable-slot floor, each code split, the weight rule and each basis's unit-value reason", () => {
    const c = out("customs");
    expect(c).toContain(`under $${SMALL_BASE_USD / 1e6}mn a month`);
    expect(c).toContain(`fewer than ${MIN_READABLE_SLOTS} destination slots readable`);
    expect(CODE_SPLITS.length).toBeGreaterThan(0);
    for (const s of CODE_SPLITS) expect(c, s.period).toContain(`in ${monthLabel(s.period)} (from ${s.from.replace(/^ex(\S+) \((.*)\)$/, "part of subheading $1, $2")})`);
    expect(c).toContain(`more than ${Number((UNWEIGHED_MAX * 100).toFixed(2))}% of either window's value`);
    expect(c).toContain(unitValueBasisReason("hs3304"));
    expect(c).toContain("board month");
  });

  it("Amazon: the window gates, the history minimum, the incumbency span, the late markets and every brand with no established parent", () => {
    const a = out("amazon");
    expect(a).toContain(`at least ${WINDOW_OK_DAYS} days read`);
    expect(a).toContain(`differ by less than ${BARE_TOLERANCE}`);
    expect(a).toContain(`fewer than ${MIN_HISTORY_DAYS} banked days`);
    expect(a).toContain(`${INCUMBENCY_MIN_SPAN} days of collection`);
    // Dated as the entry dates its days ("20 Sep 2026"), never an ISO date beside "8 Oct" and "22 Sep–7 Oct".
    for (const n of NODES) for (const [m, d] of Object.entries(n.since ?? {})) expect(a, `${n.key} ${m}`).toContain(`${marketInProse(m)} on ${n.label.split("·")[0].trim()} from ${dayLabel(d)}`);
    expect(a).not.toMatch(/from \d{4}-\d{2}-\d{2}/);
    const unresolved = KBEAUTY_COMPANIES.filter((c) => c.confidence === "unresolved").flatMap((c) => c.brands.map((b) => b.brand));
    expect(unresolved.length).toBeGreaterThan(0);
    for (const b of unresolved) expect(a, b).toContain(b);
  });

  it("Amazon: every territory-scoped brand, in its filed words, saying how it is counted and nothing more", () => {
    const a = out("amazon");
    const scoped = KBEAUTY_COMPANIES.flatMap((c) => c.brands.filter((b) => b.rights).map((b) => ({ c, b })));
    expect(scoped.length).toBeGreaterThan(0);
    for (const { c, b } of scoped) {
      expect(a, b.brand).toContain(`${c.nameEn}'s ${b.brand} rights cover ${b.rights!.territory} (as filed)`);
    }
    expect(a).toContain(
      "LG H&H's Physiogel rights cover Asia-Pacific and North America (as filed), so a Physiogel listing counts as a K-brand slot on Amazon US and Japan only; on Amazon UK, Germany, France and Spain it is not counted.",
    );
    // Who holds the name outside the territory is not established for every
    // marketplace (the UK), and a parallel import would be LG H&H's own pack:
    // the Reference says how the board counts, not whose product it is.
    const t = territorySentences();
    expect(t.length).toBe(scoped.length);
    for (const line of t) {
      expect(a).toContain(line);
      expect(line).not.toContain("another company's product");
      // Not "LG H&H's only …", which first reads as "LG H&H's only brand".
      expect(line).not.toMatch(/'s only in /);
    }
  });

  it("Amazon: every denied name, stated as never matched, with what each brand is left to be read by", () => {
    const a = out("amazon");
    const s = deniedNamesSentence();
    expect(a).toContain(s);
    // Flat, not conditional on the title.
    expect(s).toMatch(/^These names are never matched, because ordinary copy or another company's product can write them too: /);
    expect(s).not.toContain("where ordinary copy");
    // English body copy: no Hangul or katakana printed, a non-Latin denial
    // named by its script instead.
    expect(s).not.toMatch(/[가-힣ァ-ヺ]/);
    const brands = KBEAUTY_COMPANIES.flatMap((c) => c.brands.filter((b) => b.neverMatch?.length));
    expect(brands.length).toBeGreaterThan(0);
    for (const b of brands) {
      for (const n of b.neverMatch!.filter((n) => /[a-z]/i.test(n))) expect(s, n).toContain(n);
      if (b.neverMatch!.some((n) => /[가-힣]/.test(n))) expect(s, b.brand).toContain(`${b.brand} (in Latin and Korean)`);
    }
    // Every one of those brands appears in the second sentence, which says how
    // it is still read (or that it is not).
    const second = s.slice(s.indexOf(". ") + 2);
    for (const b of brands) expect(second, b.brand).toContain(b.brand);
    // The exact wording, so a change to it is a decision.
    expect(s).toBe(
      "These names are never matched, because ordinary copy or another company's product can write them too: " +
        "NDY, Happy Bath, Beyond, AMUSE, Real Barrier, It's Skin, LUNA (in Latin and Korean), Skinfood, TORRIDEN's Dive-In, Free Moment and B_LAB. " +
        "In Latin script, NDY is read as NERDY, Real Barrier and Skinfood are read only by their product lines (e.g. Real Barrier Extreme, SKINFOOD Black Sugar) and TORRIDEN is read by its brand name; " +
        "Happy Bath, Beyond, AMUSE, It's Skin, Free Moment and B_LAB are read only by their Korean names, so a listing that names them in Latin script alone is not counted; " +
        "LUNA has no name left to match, so it is never counted.",
    );
  });

  it("Amazon: the denied-names reading agrees with the matcher, brand by brand", () => {
    const A = aliasesFrom(KBEAUTY_COMPANIES);
    const s = deniedNamesSentence();
    const latinKeys = (brand: string) => A.filter((x) => x.brand === brand && /[a-z]/.test(x.needle ?? ""));
    // "Never counted": no key at all.
    expect(A.some((x) => x.brand === "LUNA")).toBe(false);
    expect(s).toContain("LUNA has no name left to match");
    // "Only by their Korean names": no Latin key left.
    for (const b of ["Happy Bath", "Beyond", "AMUSE", "It's Skin", "Free Moment", "B_LAB"]) {
      expect(latinKeys(b), b).toEqual([]);
      expect(A.some((x) => x.brand === b), b).toBe(true);
    }
    // "Only by their product lines": every Latin key is brand name + line.
    for (const b of ["Real Barrier", "Skinfood"]) {
      const keys = latinKeys(b);
      expect(keys.length, b).toBeGreaterThan(0);
      for (const k of keys) expect(k.needle, b).toMatch(new RegExp(`^${b.toLowerCase()} \\S`));
    }
    expect(latinKeys("NDY").map((x) => x.alias)).toEqual(["NERDY"]);
    expect(latinKeys("TORRIDEN").map((x) => x.alias)).toEqual(["TORRIDEN"]);
  });

  it("prices, the 10-year card and the derived readings: the close floor, the held flags, the cross-check's markets", () => {
    expect(out("yahoo")).toContain(`fewer than ${MIN_CLOSES_PER_MONTH} closes`);
    for (const f of HELD_FLAGS) expect(out("history"), f).toContain(f.replace(/_/g, " "));
    const sig = out("signals");
    for (const m of CROSS_MARKETS) expect(sig, m.key).toContain(m.label);
    expect(sig).toContain(`${CROSS_MARKETS.length} markets are read`);
    expect(CROSS_MARKETS.some((m) => m.key === "CN")).toBe(false);
    expect(sig).toContain("China has no row");
  });

  it("company revenue: the same rule constants the Companies method prints, word for word", () => {
    const r = entry("revenue").leavesOut;
    for (const rule of [NOT_FULLY_READ_RULE, WEAK_LINK_RULE]) {
      expect(r).toContain(rule);
      expect(COMPANIES_METHOD).toContain(rule);
    }
    expect(r.some((x) => x.startsWith(REGISTER_RULE))).toBe(true);
    expect(COMPANIES_METHOD).toContain(REGISTER_RULE);
    expect(r.join(" ")).toContain(`under ${SMALL_LINE_LABEL} a month`);
  });

  it("names exactly the companies left with no compared line on the declared records and the register", () => {
    const registers = new Map(COMPANY_HISTORIES.map((h) => [h.companyId, h.events] as const));
    const none = COMPANY_DRIVERS.filter((d) => !applyRegister(d, registers.get(d.companyId)).lines.some(isCompared)).map((d) => d.name);
    // LG H&H compared none while LG Pra.L (June 2025) sat in its H1 2025–H1 2026 window; its 3Q26 record's window
    // (Jul 2025 – Sep 2026) is clear of it, so China and Other Asia are compared.
    expect(none.sort()).toEqual(["iFamily SC"]);
    const sentence = entry("revenue").leavesOut.find((x) => x.startsWith("A company with no compared line"))!;
    for (const n of none) expect(sentence, n).toContain(n);
    expect(sentence).not.toContain("LG H&H");
  });
});

// ─── 4. Weak links and the register: pinned before and after ────────────────

describe("weak links leave the comparison, and the register holds a line its window touches — pinned before and after", () => {
  const CTX = marketContext(syntheticCells("2024-01", "2026-08", { region: { US: 1.3, EU27: 1.2, JP: 1.1, ROW: 1.25 } }));
  const REGISTERS = new Map(COMPANY_HISTORIES.map((r) => [r.companyId, r.events] as const));
  /** The records as they stood when the change shipped (5–6 Oct 2026), before the 3Q26 re-transcription. */
  const THEN = boardBefore3Q26(COMPANY_DRIVERS);
  const recordThen = (id: string) => THEN.find((d) => d.companyId === id);
  const restore = (d: CompanyDriver, fix: Record<string, Partial<RevenueLine>>): CompanyDriver => ({
    ...d,
    lines: d.lines.map((l) => (fix[l.id] ? { ...l, ...fix[l.id], notComparedWhy: undefined } : l)),
  });
  /** The record-side numbers only: they do not depend on the synthetic market. */
  const read = (d: CompanyDriver) => {
    const f = foldCompany({ driver: d, market: CTX, fx: { current: fxAt(1400, d.current), prior: fxAt(1400, d.prior) } });
    const m = f.mix!;
    return {
      lines: f.lines.filter((l) => l.compared).map((l) => l.id),
      coverage: Number((m.coverage.prior * 100).toFixed(2)),
      composite: Number((m.compositeShare * 100).toFixed(2)),
      krw: m.company.krw.growth == null ? null : Number((m.company.krw.growth * 100).toFixed(3)),
    };
  };

  it("CLIO: EMEA (duty-free inside) leaves — 4 lines on 42.80% of prior revenue → 3 lines on 38.98%", () => {
    const clio = recordThen("clio")!;
    expect(read(restore(clio, { emea: { mapping: "composite", regions: ["EU27", "UK", "ME", "RUCA"] } }))).toEqual({ lines: ["asia", "greater_china", "north_america", "emea"], coverage: 42.8, composite: 83.61, krw: 8.38 });
    expect(read(applyRegister(clio, REGISTERS.get("clio")))).toEqual({ lines: ["asia", "greater_china", "north_america"], coverage: 38.98, composite: 82, krw: 7.943 });
  });

  it("LG H&H: Japan, North America and then Europe leave (5 lines, 31.63% → 2, 15.17%), then LG Pra.L holds the rest (0)", () => {
    const lg = recordThen("lg-hnh")!;
    expect(
      read(restore(lg, { japan: { mapping: "direct", regions: ["JP"] }, north_america: { mapping: "approximate", regions: ["US"] }, europe: { mapping: "composite", regions: ["EU27", "UK"] } })),
    ).toEqual({
      lines: ["china", "japan", "other_asia", "north_america", "europe"],
      coverage: 31.63,
      composite: 17.78,
      krw: 4.903,
    });
    // Release 1 → fact-only (2026-10-05): Japan and North America leave.
    expect(read(restore(lg, { europe: { mapping: "composite", regions: ["EU27", "UK"] } }))).toEqual({ lines: ["china", "other_asia", "europe"], coverage: 15.97, composite: 35.23, krw: -5.762 });
    // 2026-10-06: Europe leaves too, as in the 10-year view — China and Other Asia remain.
    expect(read(lg)).toEqual({ lines: ["china", "other_asia"], coverage: 15.17, composite: 31.82, krw: -6.356 });
    const held = applyRegister(lg, REGISTERS.get("lg-hnh"));
    expect(held.lines.filter(isCompared)).toEqual([]);
    for (const id of ["china", "other_asia"]) expect(held.lines.find((l) => l.id === id)!.notComparedWhy, id).toMatch(/LG Pra\.L/);
    // With no line compared, the region line states no "compared 0%", and the card heads its categories as a record.
    const fold = foldCompany({ driver: held, market: CTX, fx: { current: fxAt(1400, held.current), prior: fxAt(1400, held.prior) } });
    expect(fold.mix?.comparedLines ?? 0).toBe(0);
    expect(regionLine(held, fold)!.text).toMatch(/^Largest region line: Korea \d+% of H1 2026 revenue \(H1 2025 \d+%\) · H1 2026: export-linked \d+%$/);
    const panel = fs.readFileSync(path.join(DIR, "CompaniesPanel.tsx"), "utf8");
    expect(panel).toMatch(/f\.disclosure === "not_disclosed" \|\| !f\.mix\?\.comparedLines \? "Customs categories \(recorded, not compared\)" : "Customs categories compared"/);
  });

  it("Amorepacific: the Goutal exit holds EMEA — 4 lines, 43.53%, KRW +16.238% → 3 lines, 38.74%, KRW +13.640%", () => {
    const ap = recordThen("amorepacific")!;
    expect(read(ap)).toEqual({ lines: ["americas", "emea", "greater_china", "japan_apac"], coverage: 43.53, composite: 67.68, krw: 16.238 });
    expect(read(applyRegister(ap, REGISTERS.get("amorepacific")))).toEqual({ lines: ["americas", "greater_china", "japan_apac"], coverage: 38.74, composite: 63.68, krw: 13.64 });
  });

  it("Silicon2: Indonesia stays compared (its own Korean exports); nothing in the register — 7 lines, 66.61%, unchanged", () => {
    const s2 = recordThen("silicon2")!;
    const before = read(s2);
    expect(before).toMatchObject({ coverage: 66.61 });
    expect(before.lines).toHaveLength(7);
    expect(before.lines).toContain("indonesia");
    expect(read(applyRegister(s2, REGISTERS.get("silicon2")))).toEqual(before);
  });

  it("touches a window exactly as the 10-year rule does — start exclusive, end inclusive — and lifts once the window moves on", () => {
    const prael = { date: { from: "2025-06-01", to: "2025-06-30" }, effect: "withhold" as const };
    expect(registerTouches(prael, { from: "2025-01", to: "2026-06" })).toBe(true); // H1 2026 against H1 2025
    expect(registerTouches(prael, { from: "2025-07", to: "2026-12" })).toBe(false); // H2 2026 against H2 2025: lifted
    expect(registerTouches({ ...prael, date: { from: "2025-01-01", to: "2025-01-01" } }, { from: "2025-01", to: "2026-06" })).toBe(false);
    expect(registerTouches({ ...prael, date: { from: "2025-01-02", to: "2025-01-02" } }, { from: "2025-01", to: "2026-06" })).toBe(true);
    expect(registerTouches({ ...prael, date: { from: "2026-06-30", to: "2026-06-30" } }, { from: "2025-01", to: "2026-06" })).toBe(true);
    expect(registerTouches({ ...prael, effect: "note" as never }, { from: "2025-01", to: "2026-06" })).toBe(false);
    // Moved to H2: LG H&H's China line is compared again.
    const lg = recordThen("lg-hnh")!;
    const h2 = { ...lg, current: { ...lg.current, from: "2026-07", to: "2026-12", label: "H2 2026" }, prior: { ...lg.prior, from: "2025-07", to: "2025-12", label: "H2 2025" } };
    expect(applyRegister(h2, REGISTERS.get("lg-hnh")).lines.filter(isCompared).map((l) => l.id)).toEqual(["china", "other_asia"]);
  });

  it("ties every compared line of a company with a 10-year record to a series that record holds", () => {
    for (const r of COMPANY_HISTORIES) {
      const d = recordThen(r.companyId)!;
      const ids = new Set(r.series.map((s) => s.id));
      for (const l of d.lines.filter(isCompared)) {
        expect(l.historySeries, `${d.companyId} ${l.id}`).toBeTruthy();
        expect(ids.has(l.historySeries!), `${d.companyId} ${l.id} → ${l.historySeries}`).toBe(true);
      }
    }
  });

  it("says why LG H&H's Japan, North America and Europe are not compared in the 10-year record's own words", () => {
    const lg = recordThen("lg-hnh")!;
    const rec = historyRecord("lg-hnh")!;
    const why = (series: string) => rec.series.find((s) => s.id === series)!.notCompared!;
    expect(lg.lines.find((l) => l.id === "japan")!.notComparedWhy).toBe(why("lghh.dart.japan"));
    expect(lg.lines.find((l) => l.id === "europe")!.notComparedWhy).toBe(why("lghh.dart.europe"));
    // The two views on one tab compare the same LG H&H lines: the latest period's compared lines are the 10-year record's.
    const tenYear = new Set(rec.series.filter((s) => s.compared && s.basis === "dart_consolidated").map((s) => s.lineId));
    expect(lg.lines.filter(isCompared).map((l) => l.id)).toEqual([...tenYear].filter((id) => lg.lines.some((l) => l.id === id)));
    expect(why("lghh.dart.north_america").startsWith(lg.lines.find((l) => l.id === "north_america")!.notComparedWhy!.replace(/\.$/, ""))).toBe(true);
  });
});
