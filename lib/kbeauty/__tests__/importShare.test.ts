import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { censusFixtureRows, importFixtureRows, readImportFixture } from "../fixtures/importFixture";
import { chartLabel, gainedOnYearBefore, hasImportChart, importChartLayout, othersKey, rankText as trailText, readout, readouts, stepPoint, windowKey } from "../importChart";
import { CENSUS_NOTICE, FELL_MAX, FELL_MIN_PP, US_KG_FROM, fellReadsAs } from "../importRules";
import {
  IMPORT_FIXTURE_BANNER,
  IMPORT_MARKETS,
  IMPORT_US_FIXTURE_BANNER,
  behindText,
  buildImportPayload,
  buildMarketView,
  censusSourceLine,
  changeText,
  fellText,
  firstWholeYear,
  inText,
  longRunText,
  printedPp,
  marketDecl,
  monthPos,
  ordinal,
  rankText,
  streakText,
  weightSharesText,
  weightText,
  type ImportMarketView,
  type ImportObs,
  type ImportPoint,
} from "../importShare";
import { addMonths, periodRange } from "../tradePeriods";

/**
 * The Korea's share fold (formerly Share of imports). The plan's headlines are re-derived here from the
 * captured public files through the REAL parsers — the same rows the dev
 * fixture serves and the backfill will bank — so a wrong parser, a wrong
 * denominator or a wrong rank rule fails a named figure.
 */

const payload = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
const jp = payload.markets.find((m) => m.reporter === "JP")!;
const eu = payload.markets.find((m) => m.reporter === "EU27")!;
const us = payload.markets.find((m) => m.reporter === "US")!;
const pct = (x: number) => Math.round(x * 1000) / 10;
const year = (m: ImportMarketView, y: number) => m.years.find((p) => p.label === String(y))!;
/** JSON with sorted keys, so a digest does not depend on the order fields were set in. */
const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
          .join(",")}}`
      : JSON.stringify(v);
/** The first 10 hex digits of the SHA-256. */
const digest = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 10);
type PlainGeo = Omit<NonNullable<ReturnType<typeof importChartLayout>>, "y">;
/** A chart's geometry as JSON would carry it: without y(). */
const plainGeo = (m: ImportMarketView, w: number): PlainGeo => {
  const { y: _y, ...geo } = importChartLayout(m, w)!;
  return JSON.parse(JSON.stringify(geo)) as PlainGeo;
};

describe("the plan's headlines, re-derived from the captured files", () => {
  it("Japan: 44.6% to Aug 2026, 43.3% a year earlier; France 23.1, China 8.0; 7.6% in 2015; 2020 France 29.5 vs Korea 28.8", () => {
    expect(jp.latest.end).toBe("2026-08");
    expect(pct(jp.latest.korea)).toBe(44.6);
    expect(jp.prior!.end).toBe("2025-08");
    expect(pct(jp.prior!.korea)).toBe(43.3);
    expect(jp.others.map((o) => o.name)).toEqual(["France", "China"]);
    expect(jp.latest.others.map(pct)).toEqual([23.1, 8.0]);
    expect(pct(year(jp, 2015).korea)).toBe(7.6);
    expect(pct(year(jp, 2020).korea)).toBe(28.8);
    expect(pct(year(jp, 2020).others[0])).toBe(29.5);
    expect(year(jp, 2020).rank.n).toBe(2);
  });

  it("Japan's rank trail: 3rd 2015-17, 2nd 2018-20, 1st since 2021 and in the latest window", () => {
    expect(jp.years.map((y) => y.label)).toEqual(Array.from({ length: 11 }, (_, k) => String(2015 + k)));
    expect(jp.years.map((y) => y.rank.n)).toEqual([3, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1]);
    expect(jp.latest.rank).toEqual({ n: 1, joint: [], ahead: [] });
    // The origins above Korea are named with its rank — the US is never drawn, yet was 2nd in 2015-17.
    expect(jp.years.map((y) => y.rank.ahead.join("+"))).toEqual(["France+US", "France+US", "France+US", "France", "France", "France", "", "", "", "", ""]);
  });

  it("EU-27: 25.1% to Jul 2026, 18.4% a year earlier; China 20.3, US 16.9; 6.9% in 2021; ranks 5th 5th 5th 4th 1st", () => {
    expect(eu.latest.end).toBe("2026-07");
    expect(pct(eu.latest.korea)).toBe(25.1);
    expect(eu.prior!.end).toBe("2025-07");
    expect(pct(eu.prior!.korea)).toBe(18.4);
    expect(eu.others.map((o) => o.name)).toEqual(["China", "US"]);
    expect(eu.latest.others.map(pct)).toEqual([20.3, 16.9]);
    expect(pct(year(eu, 2021).korea)).toBe(6.9);
    expect(eu.years.map((y) => y.label)).toEqual(["2021", "2022", "2023", "2024", "2025"]);
    expect(eu.years.map((y) => y.rank.n)).toEqual([5, 5, 5, 4, 1]);
    // A year earlier Korea was third, behind the US and China.
    expect(eu.prior!.rank.n).toBe(3);
    expect(eu.prior!.rank.ahead).toEqual(["US", "China"]);
    // The UK and Switzerland, never drawn, were ahead of Korea in 2021-2024.
    expect(eu.years.map((y) => y.rank.ahead.join("+"))).toEqual(["US+UK+Switzerland+China", "US+UK+China+Switzerland", "US+UK+China+Switzerland", "US+China+UK", ""]);
  });

  it("prints the view's sentences exactly", () => {
    expect(jp.title).toBe("Japan · imports by country of origin, all origins");
    expect(jp.text.figure).toBe("44.6% of Japan's make-up and skin-care imports · 12 months to Aug 2026");
    expect(jp.text.rank).toBe("1st of all origins");
    expect(jp.text.change).toBe("+1.3pp of share on the 12 months to Aug 2025 (43.3%)");
    expect(jp.text.tone).toBe("up");
    expect(jp.text.readsAs).toEqual([
      "Ahead of France (23.1%).",
      "Largest every year since 2021 (2nd in 2020, behind France).",
      "A rising share means imports from Korea grew faster, or fell less, than imports from all other origins combined.",
    ]);
    expect(eu.title).toBe("EU-27 · imports from outside the EU, by country of origin");
    expect(eu.subLine).toBe("EU members such as France and Italy are not in this count.");
    expect(eu.text.figure).toBe("25.1% of EU make-up and skin-care imports from outside the EU · 12 months to Jul 2026");
    expect(eu.text.rank).toBe("1st of non-EU origins");
    expect(eu.text.change).toBe("+6.7pp of share on the 12 months to Jul 2025 (18.4%)");
    expect(eu.text.readsAs).toEqual([
      "Ahead of China (20.3%).",
      "Largest in 2025 and in the latest 12 months (4th in 2024).",
      "A rising share means imports from Korea grew faster, or fell less, than imports from all other non-EU origins combined.",
    ]);
  });

  it("ends a one-year run on the latest 12 months only when they are not that calendar year", () => {
    // Korea 4th in 2024, 1st in 2025: through Dec 2025 the latest 12 months are 2025 itself.
    const rows = (to: string) => jpRows("2024-01", to, (p) => (p < "2025-01" ? { "103": 10, "210": 40, "304": 30, "105": 20 } : { "103": 40, "210": 30, "304": 20, "105": 10 }));
    expect(buildMarketView(JP, rows("2025-12"))!.text.readsAs).toContain("Largest in 2025 (4th in 2024).");
    expect(buildMarketView(JP, rows("2026-03"))!.text.readsAs).toContain("Largest in 2025 and in the latest 12 months (4th in 2024).");
  });

  it("orders the markets as declared — Japan, the EU-27, the US, then Australia — and carries shares only, never a value or a Korean export figure", () => {
    expect(payload.markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US", "AU"]);
    expect(payload.banner).toBe(IMPORT_FIXTURE_BANNER);
    expect(payload.banner).toMatch(/^Fixture/);
    const json = JSON.stringify(payload);
    expect(json).not.toMatch(/"value"|USD|\$|kcs|customs/i);
    for (const m of payload.markets) for (const p of [...m.years, m.latest]) expect(p.korea).toBeLessThan(1);
  });

  it("stays within the row budgets the SQL files plan for: Japan and the EU-27 under 20,000, the US about 14,300", () => {
    const rows = importFixtureRows();
    expect(rows.filter((r) => r.reporter !== "US").length).toBeLessThan(20_000);
    expect(rows.filter((r) => r.reporter === "US")).toHaveLength(14_282);
  });
});

describe("the US, from the captured Census answers (Jan 2010–Aug 2026)", () => {
  it("27.1% to Aug 2026, 24.2% a year earlier; Canada 14.9, France 12.3; 24.8% and 1st in 2025; 5.5% and 6th in 2015", () => {
    expect(us.latest.end).toBe("2026-08");
    expect(pct(us.latest.korea)).toBe(27.1);
    expect(us.prior!.end).toBe("2025-08");
    expect(pct(us.prior!.korea)).toBe(24.2);
    expect(us.others.map((o) => o.name)).toEqual(["Canada", "France"]);
    expect(us.latest.others.map(pct)).toEqual([14.9, 12.3]);
    // The plan's pre-check through Comtrade's copy of the US data: 24.8% and 1st in 2025, 5.5% and 6th in 2015.
    expect([pct(year(us, 2025).korea), year(us, 2025).rank.n]).toEqual([24.8, 1]);
    expect([pct(year(us, 2015).korea), year(us, 2015).rank.n]).toEqual([5.5, 6]);
    expect(pct(year(us, 2010).korea)).toBe(1.9);
  });

  it("the US rank trail: 10th in 2010, 1st since 2024 and in the latest window — the origins ahead named, drawn or not", () => {
    expect(us.years.map((y) => y.label)).toEqual(Array.from({ length: 16 }, (_, k) => String(2010 + k)));
    expect(us.years.map((y) => y.rank.n)).toEqual([10, 9, 11, 11, 8, 6, 5, 5, 5, 5, 3, 3, 3, 2, 1, 1]);
    expect(us.latest.rank).toEqual({ n: 1, joint: [], ahead: [] });
    expect(year(us, 2014).rank.joint).toEqual(["Mexico"]);
    expect(year(us, 2023).rank.ahead).toEqual(["France"]);
    expect(year(us, 2020).rank.ahead).toEqual(["France", "Canada"]);
    expect(year(us, 2016).rank.ahead).toEqual(["China", "France", "Canada", "Italy"]);
  });

  it("prints the US block's sentences exactly, with the Census Bureau's notice as its source line", () => {
    expect(us.title).toBe("US · imports by country of origin, all origins");
    expect(us.subLine).toBeNull();
    expect(us.text.figure).toBe("27.1% of US make-up and skin-care imports · 12 months to Aug 2026");
    expect(us.text.rank).toBe("1st of all origins");
    expect(us.text.change).toBe("+2.9pp of share on the 12 months to Aug 2025 (24.2%)");
    expect(us.text.tone).toBe("up");
    expect(us.text.readsAs).toEqual([
      "Ahead of Canada (14.9%).",
      "Largest every year since 2024 (2nd in 2023, behind France).",
      "A rising share means imports from Korea grew faster, or fell less, than imports from all other origins combined.",
    ]);
    // Census figures, unaltered; the shares — and, with row C, its growth rates — are Mooboard's arithmetic on them: the line says which is which.
    expect(us.weight).not.toBeNull();
    expect(us.notice).toBe(`Source: US Census Bureau, general imports at CIF value and in kilograms; shares and growth rates computed by Mooboard. ${CENSUS_NOTICE}`);
    // Without row C (before the kg column, or its weights), the line is step 1's, word for word.
    const unweighed = buildMarketView(marketDecl("US"), censusFixtureRows().map(({ kg: _kg, ...r }) => r))!;
    expect(unweighed.weight).toBeNull();
    expect(unweighed.notice).toBe(`Source: US Census Bureau, general imports at CIF value; shares computed by Mooboard. ${CENSUS_NOTICE}`);
    expect(CENSUS_NOTICE).toBe("This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau.");
  });

  it("counts a US month only when its stored countries add up to its stored total — a month written in part never moves a share", () => {
    const US = marketDecl("US");
    const partial = censusFixtureRows().filter((r) => !(r.partner === "5800" && r.period === "2026-08"));
    const v = buildMarketView(US, partial)!;
    expect(v.newest).toBe("2026-07");
    expect(v.latest.end).toBe("2026-07");
    // The total alone, or countries without it, is no month either.
    const noTotal = censusFixtureRows().filter((r) => !(r.partner === "-" && r.period === "2026-08"));
    expect(buildMarketView(US, noTotal)!.latest.end).toBe("2026-07");
  });

  it("puts the US block after Japan's and the EU-27's, and only when its rows are there", () => {
    const withoutUs = buildImportPayload({ rows: importFixtureRows().filter((r) => r.reporter === "JP" || r.reporter === "EU27"), now: new Date(), source: "banked", provisioned: true });
    expect(withoutUs.markets.map((m) => m.reporter)).toEqual(["JP", "EU27"]);
    expect(withoutUs.banner).toBeUndefined();
    const preview = buildImportPayload({ rows: importFixtureRows(), now: new Date(), source: "banked", provisioned: true, usFixture: true });
    expect(preview.banner).toBe(IMPORT_US_FIXTURE_BANNER);
    expect(preview.bannerNote).toMatch(/Japan and the EU-27 are the stored figures/);
  });
});

describe("Japan's and the EU-27's blocks are unchanged by the US", () => {
  // Every field of both views, as main 6188b5c built them from the same captured files (written before the US was added).
  const before = JSON.parse(readImportFixture("views-jp-eu-6188b5c.json")) as ImportMarketView[];
  // The one label the audit fixes changed since main 6188b5c: a change in share reads "+2.9pp", the board's unit for a
  // difference of shares, where main printed "+2.9 pts". Read back in main's words, every field must still be main's.
  // Korea's share (step 1) ADDED the long run and row B (`fell`, `text.longRun`, `text.fellLabel`, `text.fellReadsAs`),
  // and step 2 row C (`weight`), each pinned in its own describe below: without them, every field main had is main's,
  // number for number — weight changes no share, rank or sentence that was there before.
  const ADDED = new Set(["fell", "longRun", "fellLabel", "fellReadsAs", "weight"]);
  const asMain = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (ADDED.has(k) ? undefined : v)).replace(/(\d)pp of share on /g, "$1 pts of share on "));

  it("builds the same Japan and EU-27 views, field for field, as before the US was added", () => {
    expect(before.map((m) => m.reporter)).toEqual(["JP", "EU27"]);
    expect(asMain(jp)).toEqual(before[0]);
    expect(asMain(eu)).toEqual(before[1]);
    // No source line on either: only a source whose terms ask for one carries it.
    expect("notice" in jp || "notice" in eu).toBe(false);
  });

  it("with or without the US rows beside them", () => {
    const alone = buildImportPayload({ rows: importFixtureRows().filter((r) => r.reporter === "JP" || r.reporter === "EU27"), now: new Date(), source: "fixture", provisioned: false });
    expect(asMain(alone.markets)).toEqual(before);
  });

  it("draws the same Japan and EU-27 charts, to the pixel, at every width checked — the US's wider first rank widens only its own margin", () => {
    // main 6188b5c's importChartLayout on the same views (written before the US was added), without the y() function —
    // at the chart widths of 320, 360, 375, 390 and 414px phones (288, 328, 343, 358, 382) and of wider cards.
    const charts = JSON.parse(readImportFixture("chart-jp-eu-6188b5c.json")) as Record<string, unknown>;
    expect(Object.keys(charts)).toHaveLength(18);
    for (const m of [jp, eu]) {
      for (const w of [288, 320, 328, 343, 358, 375, 382, 900, 1024]) {
        const { y: _y, ...geo } = importChartLayout(m, w)!;
        expect(JSON.parse(JSON.stringify(geo)), `${m.reporter} at ${w}px`).toEqual(charts[`${m.reporter}@${w}`]);
      }
    }
    // The US's first rank is "10th": its margin grows so the row's "rank" key still starts inside the card.
    expect(importChartLayout(jp, 343)!.padL).toBe(36);
    expect(importChartLayout(us, 343)!.padL).toBeGreaterThan(36);
  });

  it("draws them as main 6188b5c did at every width from a 320px phone (a 288px chart) to 1440px — one digest per width", () => {
    // main 6188b5c's importChartLayout on the same views, at every chart width from 288 to 1440px, without y(): the
    // first 10 hex digits of the SHA-256 of its JSON with sorted keys, one per width.
    const digests = JSON.parse(readImportFixture("chart-jp-eu-6188b5c-widths.json")) as { from: number; to: number } & Record<"JP" | "EU27", string>;
    expect([digests.from, digests.to]).toEqual([288, 1440]);
    for (const m of [jp, eu]) {
      const want = digests[m.reporter as "JP" | "EU27"].split(" ");
      expect(want).toHaveLength(digests.to - digests.from + 1);
      for (let w = digests.from; w <= digests.to; w++) {
        expect(digest(canon(plainGeo(m, w))), `${m.reporter} at ${w}px`).toBe(want[w - digests.from]);
      }
    }
    // Narrower, on a phone under ~305px (a chart of 272px or less), Japan's rank row is digits where main printed
    // ordinals — the 4px-to-the-bar rule below; and under ~290px (a chart of 257px or less) "Aug 26" is left out, where it
    // would come within 4px of "2025"; the positions are main's. The EU-27's never changes.
    expect(importChartLayout(jp, 272)!.rankLabels.map((l) => l.text)).toEqual(["3", "2", "1", "1"]);
    expect(importChartLayout(jp, 273)!.rankLabels.map((l) => l.text)).toEqual(["3rd", "2nd", "1st", "1st"]);
    expect(importChartLayout(jp, 258)!.windowLabel!.text).toBe("Aug 26");
    expect(importChartLayout(jp, 257)!.windowLabel).toBeNull();
    for (let w = 200; w <= 1440; w++) expect(importChartLayout(eu, w)!.windowLabel!.text, `EU-27 at ${w}px`).toBe("Jul 26");
  });

  it("on a bank cut back to any earlier month, builds main 6188b5c's views and draws its charts — except where main's labels touched, as named here", () => {
    // Written from main 6188b5c's own buildMarketView and importChartLayout on the same captured files, cut back to each
    // window end (Japan Dec 2015 → Aug 2026, the EU-27 Dec 2021 → Jul 2026), at chart widths 288–1440px in steps of 8.
    // Per window end: the view's digest; the digest of main's layouts, width after width, wherever its labels kept 4px
    // apart ("same"); and where they did not — the last year's rank within 4px of the bar, or the window's month within
    // 4px of the last year's label: the first months after a December, when the window sits a few pixels right of the
    // last year — main's layouts without what this branch changes there ("fixed"), and the widths, by what changes:
    // the rank row in digits ("digits"), the window's rank and its bar left out because even digits would touch
    // ("norank"), the window's month left out ("nomonth"). Every other field — every x, every path, every tick — is main's.
    type Entry = { view: string; same: string; fixed?: string; digits?: string; norank?: string; nomonth?: string };
    const sweep = JSON.parse(readImportFixture("chart-jp-eu-6188b5c-cutback.json")) as { from: number; to: number; step: number; markets: Record<"JP" | "EU27", Record<string, Entry>> };
    expect([sweep.from, sweep.to, sweep.step]).toEqual([288, 1440, 8]);
    const widths = (r?: string) =>
      new Set(
        (r ?? "")
          .split(" ")
          .filter(Boolean)
          .flatMap((part) => {
            const [a, b = a] = part.split("-").map(Number);
            return Array.from({ length: (b - a) / 8 + 1 }, (_, k) => a + 8 * k);
          }),
      );
    const strip = (g: PlainGeo, bar: boolean, axis: boolean) => ({
      ...g,
      ...(bar ? { rankLabels: g.rankLabels.map(({ text: _t, ...r }) => r), windowRank: null, rankKeyX: null } : {}),
      ...(axis ? { windowLabel: null } : {}),
    });
    const changed: string[] = [];
    for (const [rep, first, newest] of [["JP", "2015-12", "2026-08"], ["EU27", "2021-12", "2026-07"]] as const) {
      const rows = importFixtureRows().filter((r) => r.reporter === rep);
      const ends = periodRange(first, newest);
      expect(Object.keys(sweep.markets[rep]), rep).toEqual(ends);
      for (const end of ends) {
        const e = sweep.markets[rep][end];
        const v = buildMarketView(marketDecl(rep), rows.filter((r) => r.period <= end))!;
        expect(digest(canon(asMain(v))), `${rep} to ${end}: the view`).toBe(e.view);
        const [digits, norank, nomonth] = [widths(e.digits), widths(e.norank), widths(e.nomonth)];
        const same: string[] = [];
        const fixed: string[] = [];
        for (let w = sweep.from; w <= sweep.to; w += sweep.step) {
          const g = plainGeo(v, w);
          const bar = digits.has(w) || norank.has(w);
          const axis = nomonth.has(w);
          if (!bar && !axis) {
            same.push(canon(g));
            continue;
          }
          fixed.push(canon(strip(g, bar, axis)));
          if (digits.has(w)) expect([...g.rankLabels, g.windowRank!].every((l) => /^=?\d+$/.test(l.text)), `${rep} to ${end} at ${w}px`).toBe(true);
          if (norank.has(w)) expect(g.windowRank, `${rep} to ${end} at ${w}px`).toBeNull();
          if (axis) expect(g.windowLabel, `${rep} to ${end} at ${w}px`).toBeNull();
        }
        expect(digest(same.join("\n")), `${rep} to ${end}: as main`).toBe(e.same);
        if (fixed.length) {
          expect(digest(fixed.join("\n")), `${rep} to ${end}: as main, but for the labels that touched`).toBe(e.fixed);
          changed.push(`${rep} ${end}`);
        } else expect(e.fixed, `${rep} to ${end}`).toBeUndefined();
      }
    }
    // What changes, and when: only windows ending Jan–Jul (Japan) and Jan–Feb (the EU-27), and never today's.
    expect(new Set(changed.map((c) => c.slice(-2)))).toEqual(new Set(["01", "02", "03", "04", "05", "06", "07"]));
    expect(changed.filter((c) => c.startsWith("EU27"))).toEqual(["EU27 2024-01", "EU27 2025-01", "EU27 2025-02", "EU27 2026-01", "EU27 2026-02"]);
    expect(changed).not.toContain("JP 2026-08");
    expect(changed).not.toContain("EU27 2026-07");
    // The widest: Japan's 12 months to Jan 2026 — main drew "1st" over the bar and "Jan 26" over "2025" up to a desktop card.
    expect(sweep.markets.JP["2026-01"]).toMatchObject({ digits: "496-1232", norank: "288-488", nomonth: "288-1112" });
  });

  it("keeps 4px between the last year's labels and the window's in every market, on a bank cut back to any month, at every width from 288px", () => {
    const CHAR_W = 6.1;
    const end = (l: { x: number; text: string }) => l.x + (l.text.length * CHAR_W) / 2;
    const left: string[] = [];
    for (const [rep, first, newest] of [["JP", "2015-12", "2026-08"], ["EU27", "2021-12", "2026-07"], ["US", "2010-12", "2026-08"]] as const) {
      const rows = importFixtureRows().filter((r) => r.reporter === rep);
      for (const to of periodRange(first, newest)) {
        const v = buildMarketView(marketDecl(rep), rows.filter((r) => r.period <= to))!;
        const isYear = to.endsWith("-12");
        for (let w = 288; w <= 1440; w += 8) {
          const g = importChartLayout(v, w)!;
          const at = `${rep} to ${to} at ${w}px`;
          const lastRank = g.rankLabels[g.rankLabels.length - 1];
          const lastYear = g.yearLabels[g.yearLabels.length - 1];
          if (g.windowRank) {
            expect(g.windowRank.barX - end(lastRank), at).toBeGreaterThanOrEqual(4);
            const short = !/[a-z]/.test(lastRank.text);
            for (const l of [...g.rankLabels, g.windowRank]) expect(/[a-z]/.test(l.text), `${at}: ${l.text}`).toBe(!short);
          } else if (!isYear) {
            // Left out only where even the last year's rank in digits would come within 4px of where the bar would be:
            // halfway between the latest window's dot and its end labels.
            const barX = g.points[g.points.length - 1].x + 4;
            expect(barX - (lastRank.x + (trailText(v.years[v.years.length - 1], true).length * CHAR_W) / 2), at).toBeLessThan(4);
          }
          if (g.windowLabel) expect(g.windowLabel.x - end(lastYear), at).toBeGreaterThanOrEqual(4);
          else if (!isYear) left.push(`${rep} ${to.slice(5)}`);
          if (isYear) expect([g.windowLabel, g.windowRank], at).toEqual([null, null]);
        }
      }
    }
    // The window's month is left out only in the first months after a December: Japan's and the EU-27's to June at most,
    // and from July never at 288px or wider; the US's ~200 months, to September (at 288px).
    const leftOut = (rep: string) => [...new Set(left.filter((l) => l.startsWith(`${rep} `)).map((l) => l.slice(-2)))].sort();
    expect(leftOut("JP")).toEqual(["01", "02", "03", "04", "05", "06"]);
    expect(leftOut("EU27")).toEqual(["01", "02"]);
    expect(leftOut("US")).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09"]);
    // The US's long axis: its January window has no month at any width to 1440px; its window to Aug 2026 loses "Aug 26"
    // where it would sit within 4px of "2025" — phones of 320–352px (charts of 288–320px) — and keeps it from a 360px phone (328px).
    const usJan = buildMarketView(marketDecl("US"), censusFixtureRows().filter((r) => r.period <= "2026-01"))!;
    for (let w = 288; w <= 1440; w += 8) expect(importChartLayout(usJan, w)!.windowLabel, `US to Jan 2026 at ${w}px`).toBeNull();
    for (const w of [288, 320]) expect(importChartLayout(us, w)!.windowLabel, `US at ${w}px`).toBeNull();
    expect(importChartLayout(us, 328)!.windowLabel!.text).toBe("Aug 26");
    // Its rank stays, in digits: "1" clears the bar where "1st" would not.
    expect(importChartLayout(us, 288)!.windowRank!.text).toBe("1");
  });

  it("keeps the last year's rank clear of the bar before the latest window's rank, at every width — digits when ordinals would touch it", () => {
    // The bar is a thin stroke at barX, centred in a 6.1px box; a label ends at x + half its width.
    const CHAR_W = 6.1;
    const end = (l: { x: number; text: string }) => l.x + (l.text.length * CHAR_W) / 2;
    for (const m of [jp, eu, us]) {
      for (let w = 240; w <= 1200; w++) {
        const geo = importChartLayout(m, w)!;
        const last = geo.rankLabels[geo.rankLabels.length - 1];
        // The same 4px as between two ranks, to the stroke.
        expect(geo.windowRank!.barX - end(last), `${m.reporter} at ${w}px`).toBeGreaterThanOrEqual(4);
        // One form for the whole row, the window's rank included.
        const short = !/[a-z]/.test(last.text);
        for (const l of [...geo.rankLabels, geo.windowRank!]) expect(/[a-z]/.test(l.text), `${m.reporter} at ${w}px: ${l.text}`).toBe(!short);
      }
    }
    // A 320px phone (a 288px chart): the US's ~200 months squeeze Dec 2025 to Aug 2026 into a few pixels, and "1st|1st"
    // touched; the row is digits, at least 2px clear of the bar's box. Japan's, a 4px stroke gap on ordinals, is unchanged.
    const us288 = importChartLayout(us, 288)!;
    expect(us288.rankLabels.map((l) => l.text)).toEqual(["11", "5", "3", "1"]);
    expect(us288.windowRank!.text).toBe("1");
    expect(us288.windowRank!.barX - CHAR_W / 2 - end(us288.rankLabels[us288.rankLabels.length - 1])).toBeGreaterThanOrEqual(2);
    expect(importChartLayout(jp, 288)!.rankLabels.map((l) => l.text)).toEqual(["3rd", "2nd", "1st", "1st"]);
    // From a 390px phone (358px chart) up, the US's ordinals fit beside the bar.
    expect(importChartLayout(us, 343)!.windowRank!.text).toBe("1");
    expect(importChartLayout(us, 358)!.rankLabels.map((l) => l.text)).toEqual(["10th", "11th", "5th", "5th", "3rd", "1st"]);
  });
});

/* ── Synthetic rows for the rules ─────────────────────────────────────── */

/** Japan rows from a per-month table of origin → value. */
function jpRows(from: string, to: string, values: (p: string) => Record<string, number>): ImportObs[] {
  return periodRange(from, to).flatMap((period) => Object.entries(values(period)).map(([partner, value]) => ({ reporter: "JP" as const, partner, period, value })));
}
const JP = marketDecl("JP");

describe("the rules", () => {
  it("draws a market only with a full 12 published months", () => {
    expect(buildMarketView(JP, jpRows("2025-01", "2025-11", () => ({ "103": 1, "210": 1 })))).toBeNull();
    expect(buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 1, "210": 1 })))).not.toBeNull();
    // A month missing inside the year: no window ends after it until twelve more are banked.
    const holed = jpRows("2024-01", "2025-12", () => ({ "103": 1, "210": 1 })).filter((r) => r.period !== "2025-03");
    expect(buildMarketView(JP, holed)!.latest.end).toBe("2025-02");
  });

  it("states a change only like for like: never across HS 2028, never before the first like-for-like month", () => {
    // A window must sit inside one segment: the twelve months to Jun 2028
    // straddle Jan 2028, so the latest full window is the one to Dec 2027.
    const v = buildMarketView(JP, jpRows("2026-01", "2028-06", (p) => ({ "103": p < "2027-07" ? 1 : 2, "210": 2 })))!;
    expect(v.latest.end).toBe("2027-12");
    expect(v.newest).toBe("2028-06");
    // 18 of 42 (42.857%, printed 42.9%) against 12 of 36 (33.333%, printed 33.3%): the printed shares differ by 9.6.
    expect(v.text.change).toBe("+9.6pp of share on the 12 months to Dec 2026 (33.3%)");
    const across = buildMarketView(JP, jpRows("2027-01", "2028-12", () => ({ "103": 1, "210": 2 })))!;
    expect(across.latest.end).toBe("2028-12");
    expect(across.prior).toBeNull();
    expect(across.change).toBeNull();
    expect(across.text.change).toBeNull();
    const early = buildMarketView(JP, jpRows("2014-01", "2015-12", () => ({ "103": 1, "210": 2 })))!;
    expect(early.prior).toBeNull();
  });

  it("never draws a line across a declared break", () => {
    const v = buildMarketView(JP, jpRows("2026-01", "2029-12", () => ({ "103": 1, "210": 2 })))!;
    expect(v.years.map((y) => [y.label, y.segment])).toEqual([
      ["2026", 0],
      ["2027", 0],
      ["2028", 1],
      ["2029", 1],
    ]);
    const geo = importChartLayout(v, 800)!;
    expect(geo.korea.match(/M/g)).toHaveLength(2);
  });

  it("counts an EU month only when its stored parts add up to EXT_EU27_2020 — a month written in part never moves a share", () => {
    const EU = marketDecl("EU27");
    // The failure the writer once allowed: Jul 2026 stored without its KR row read 22.4% (+4.0pp) instead of 25.1% (+6.7).
    const partial = importFixtureRows().filter((r) => !(r.reporter === "EU27" && r.partner === "KR" && r.period === "2026-07"));
    const v = buildMarketView(EU, partial)!;
    expect(v.newest).toBe("2026-06");
    expect(v.latest.end).toBe("2026-06");
    expect(v.text.figure).toMatch(/ · 12 months to Jun 2026$/);
    // Within the parser's tolerance (a hundredth of a percent) a month counts; past it, it does not.
    const month = (kr: number) => periodRange("2025-01", "2025-12").flatMap((period) => [
      { reporter: "EU27" as const, partner: "EXT_EU27_2020", period, value: 100_000 },
      { reporter: "EU27" as const, partner: "KR", period, value: period === "2025-12" ? kr : 25_000 },
      { reporter: "EU27" as const, partner: "CN", period, value: 70_000 },
      { reporter: "EU27" as const, partner: "QW", period, value: 5_000 },
    ]);
    expect(buildMarketView(EU, month(25_009))?.latest.end).toBe("2025-12");
    expect(buildMarketView(EU, month(25_011))).toBeNull();
    expect(buildMarketView(EU, month(24_989))).toBeNull();
    // Japan's denominator is the sum of its rows, so it has nothing to check against.
    expect(buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 1, "210": 2 })))!.latest.end).toBe("2025-12");
  });

  it("counts Japan's special areas in the total but never ranks or names them", () => {
    const v = buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 30, "210": 20, "702": 50 })))!;
    expect(v.latest.korea).toBeCloseTo(0.3);
    expect(v.latest.rank.n).toBe(1);
    expect(v.others.map((o) => o.code)).toEqual(["210"]);
  });

  it("reads a printed tie as joint, with no 'Ahead of' and no streak", () => {
    const v = buildMarketView(JP, jpRows("2024-01", "2025-12", () => ({ "103": 1000, "210": 1001, "105": 500 })))!;
    expect(v.latest.rank).toEqual({ n: 1, joint: ["France"], ahead: [] });
    expect(v.text.rank).toBe("joint 1st with France");
    expect(v.text.readsAs.join(" ")).not.toMatch(/Ahead of|Largest/);
    expect(trailText(v.latest, false)).toBe("=1st");
  });

  it("reads an unchanged share as 'Unchanged from a year earlier', in grey, with no implication", () => {
    const v = buildMarketView(JP, jpRows("2024-01", "2025-12", () => ({ "103": 40, "210": 30, "105": 30 })))!;
    expect(v.text.change).toBe("Unchanged from a year earlier");
    expect(v.text.tone).toBe("flat");
    expect(v.text.readsAs.join(" ")).not.toMatch(/rising|falling/);
  });

  it("reads a falling share in red, with a true minus", () => {
    const v = buildMarketView(JP, jpRows("2024-01", "2025-12", (p) => ({ "103": p < "2025-01" ? 50 : 40, "210": 30, "105": 30 })))!;
    expect(v.text.change).toMatch(/^−\d+\.\dpp of share on the 12 months to Dec 2024 \(45\.5%\)$/);
    expect(v.text.tone).toBe("down");
    expect(v.text.readsAs).toContain("A falling share means imports from Korea grew more slowly, or fell more, than imports from all other origins combined.");
  });
});

describe("templates", () => {
  const pt = (label: string, n: number, joint: string[] = []): ImportPoint => ({ label, end: `${label}-12`, korea: 0.1, others: [], rank: { n, joint, ahead: [] }, segment: 0 });
  const leader = () => "France";

  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
  });

  it("rank: 'Nth of …', or 'joint Nth with …'", () => {
    expect(rankText({ n: 1, joint: [], ahead: [] }, "of all origins")).toBe("1st of all origins");
    expect(rankText({ n: 2, joint: ["France", "China"], ahead: ["US"] }, "of all origins")).toBe("joint 2nd with France and China");
    // A joint name reads as it does in a sentence, as the names ahead do.
    expect(rankText({ n: 2, joint: ["US"], ahead: ["France"] }, "of all origins")).toBe("joint 2nd with the US");
  });

  it("a tie with the US reads 'the US' in the figure line, the rank's tooltip and the readout alike", () => {
    // France 50.0%, the US 25.04% and Korea 24.96% both print 25.0%.
    const v = buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 2496, "304": 2504, "210": 5000 })))!;
    expect(v.latest.rank).toEqual({ n: 2, joint: ["US"], ahead: ["France"] });
    expect(v.text.rank).toBe("joint 2nd with the US");
    expect(importChartLayout(v, 900)!.rankLabels.map((l) => l.title)).toEqual(["2025: Korea 2nd (joint with the US), behind France"]);
    expect(readout(v, v.latest)).toBe("12 months to Dec 2025 · Korea 25.0% (joint 2nd, behind France) · France 50.0% · US 25.0%");
  });

  it("behind: the origins printed above Korea, named as they read in a sentence", () => {
    expect(behindText({ n: 1, joint: [], ahead: [] })).toBe("");
    expect(behindText({ n: 3, joint: [], ahead: ["France", "US"] })).toBe("behind France and the US");
    expect(behindText({ n: 5, joint: [], ahead: ["US", "UK", "Switzerland", "China"] })).toBe("behind the US, the UK, Switzerland and China");
    // Past four, a count and the leader.
    expect(behindText({ n: 7, joint: [], ahead: ["US", "UK", "Switzerland", "China", "France", "Italy"] })).toBe("behind 6 origins, led by the US");
    expect(["US", "UK", "UAE", "Czech Republic", "The Bahamas", "France", "China"].map(inText)).toEqual(["the US", "the UK", "the UAE", "the Czech Republic", "The Bahamas", "France", "China"]);
  });

  it("ahead and joint are decided on the same printed shares as the rank", () => {
    // France 50.0%, China 25.04% and Korea 24.96% both print 25.0%: joint 2nd with China, behind France only.
    const v = buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 2496, "105": 2504, "210": 5000 })))!;
    expect(v.latest.rank).toEqual({ n: 2, joint: ["China"], ahead: ["France"] });
    expect(readout(v, v.latest)).toBe("12 months to Dec 2025 · Korea 25.0% (joint 2nd, behind France) · France 50.0% · China 25.0%");
    // An origin printed above Korea by 0.1 is ahead, not joint.
    const w = buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 2490, "105": 2510, "210": 5000 })))!;
    expect(w.latest.rank).toEqual({ n: 3, joint: [], ahead: ["France", "China"] });
    expect(w.latest.rank.ahead).toHaveLength(w.latest.rank.n - 1);
  });

  it("change: 0.0 is unchanged; signs are printed", () => {
    expect(changeText({ korea: 0.4004 }, { end: "2025-08", korea: 0.4 })).toEqual({ text: "Unchanged from a year earlier", tone: "flat" });
    expect(changeText({ korea: 0.3996 }, { end: "2025-08", korea: 0.4 })).toEqual({ text: "Unchanged from a year earlier", tone: "flat" });
    expect(changeText({ korea: 0.4455 }, { end: "2025-08", korea: 0.4327 })).toEqual({ text: "+1.3pp of share on the 12 months to Aug 2025 (43.3%)", tone: "up" });
    expect(changeText({ korea: 0.179 }, { end: "2025-07", korea: 0.2 }).text).toBe("−2.1pp of share on the 12 months to Jul 2025 (20.0%)");
  });

  it("change: the points are the difference of the two PRINTED shares, so the clause never contradicts them", () => {
    // 44.551% and 43.349% print as 44.6% and 43.3%: +1.3, not the +1.2 their raw difference (1.202) rounds to.
    expect(changeText({ korea: 0.44551 }, { end: "2025-08", korea: 0.43349 })).toEqual({ text: "+1.3pp of share on the 12 months to Aug 2025 (43.3%)", tone: "up" });
    // Both print 44.6%: unchanged, in grey — never "+0.1" (raw 0.098).
    expect(changeText({ korea: 0.44649 }, { end: "2025-08", korea: 0.44551 })).toEqual({ text: "Unchanged from a year earlier", tone: "flat" });
    // 44.6% against 44.5%: +0.1 — never "Unchanged" (raw 0.002).
    expect(changeText({ korea: 0.44551 }, { end: "2025-08", korea: 0.44549 })).toEqual({ text: "+0.1pp of share on the 12 months to Aug 2025 (44.5%)", tone: "up" });
    expect(changeText({ korea: 0.44549 }, { end: "2025-08", korea: 0.44551 })).toEqual({ text: "−0.1pp of share on the 12 months to Aug 2025 (44.6%)", tone: "down" });
    // Float error never leaks into the printed points.
    for (let a = 0; a < 1000; a += 7) for (const b of [0, 3, 499, 998]) {
      const { text } = changeText({ korea: a / 1000 }, { end: "2025-08", korea: b / 1000 });
      expect(text, `${a} vs ${b}`).toMatch(/^(Unchanged from a year earlier|[+−]\d+\.\dpp of share on the 12 months to Aug 2025 \(\d+\.\d%\))$/);
    }
  });

  it("change: the view's clause agrees with the figure line and the year-earlier share it prints", () => {
    // Korea 44.551% of the latest window, 43.349% of the one a year earlier.
    const v = buildMarketView(JP, jpRows("2024-09", "2026-08", (p) => (p <= "2025-08" ? { "103": 43349, "210": 56651 } : { "103": 44551, "210": 55449 })))!;
    expect(v.text.figure).toMatch(/^44\.6% /);
    expect(v.text.change).toBe("+1.3pp of share on the 12 months to Aug 2025 (43.3%)");
    const flat = buildMarketView(JP, jpRows("2024-09", "2026-08", (p) => (p <= "2025-08" ? { "103": 44551, "210": 55449 } : { "103": 44649, "210": 55351 })))!;
    expect(flat.text.change).toBe("Unchanged from a year earlier");
    expect(flat.text.tone).toBe("flat");
    expect(flat.text.readsAs.join(" ")).not.toMatch(/rising|falling/);
  });

  it("streak: 'since Y (Nth in Y−1)', the leader named only when Korea was 2nd", () => {
    expect(streakText([pt("2015", 3), pt("2016", 2), pt("2017", 1), pt("2018", 1)], leader, { first: 2015 })).toBe("Largest every year since 2017 (2nd in 2016, behind France).");
    // A run of one year names the latest 12 months too — the sentence is only built when Korea leads them.
    expect(streakText([pt("2021", 5), pt("2024", 4), pt("2025", 1)], leader, { first: 2021 })).toBe("Largest in 2025 and in the latest 12 months (4th in 2024).");
    // …unless the latest 12 months ARE that year.
    expect(streakText([pt("2021", 5), pt("2024", 4), pt("2025", 1)], leader, { first: 2021, latestIsYear: true })).toBe("Largest in 2025 (4th in 2024).");
    expect(streakText([pt("2024", 2), pt("2025", 1), pt("2026", 1)], leader, { first: 2021, latestIsYear: true })).toBe("Largest every year since 2025 (2nd in 2024, behind France).");
    expect(streakText([pt("2015", 1), pt("2016", 1)], leader, { first: 2015 })).toBe("Largest every year since 2015.");
    expect(streakText([pt("2024", 1), pt("2025", 2)], leader, { first: 2015 })).toBe("2nd in 2025, behind France.");
    expect(streakText([], leader, { first: 2015 })).toBeNull();
  });

  it("streak: never across a year that is not drawn — its rank is unknown", () => {
    // 2022 not drawn (a month not banked): the run from 2023 reaches it, so its start is unknown — no sentence.
    expect(streakText([pt("2019", 2), pt("2020", 2), pt("2021", 1), pt("2023", 1), pt("2024", 1), pt("2025", 1)], leader, { first: 2015 })).toBeNull();
    expect(streakText([pt("2015", 1), pt("2016", 1), pt("2018", 1)], leader, { first: 2015 })).toBeNull();
    // A gap further back than the run's start changes nothing.
    expect(streakText([pt("2015", 3), pt("2017", 3), pt("2018", 2), pt("2019", 1), pt("2020", 1)], leader, { first: 2015 })).toBe("Largest every year since 2019 (2nd in 2018, behind France).");
    // The newest complete year must itself be drawn.
    expect(streakText([pt("2021", 2), pt("2022", 1), pt("2023", 1), pt("2024", 1)], leader, { first: 2015, through: 2025 })).toBeNull();
    expect(streakText([pt("2021", 2), pt("2022", 1), pt("2023", 1), pt("2024", 1)], leader, { first: 2015, through: 2024 })).toBe("Largest every year since 2022 (2nd in 2021, behind France).");
  });

  it("streak: 'every year since' only from the market's first like-for-like year — missing years before the bank's first are not a start", () => {
    // Japan banked from 2017 only (a backfill not complete): 2015 and 2016 are missing, so the run's start is unknown.
    expect(streakText([pt("2017", 1), pt("2018", 1), pt("2019", 1)], leader, { first: 2015 })).toBeNull();
    expect(streakText([pt("2017", 1), pt("2018", 1), pt("2019", 1)], leader, { first: 2017 })).toBe("Largest every year since 2017.");
    // A run with a drawn year before it still has a known start, wherever the bank begins.
    expect(streakText([pt("2017", 2), pt("2018", 1), pt("2019", 1)], leader, { first: 2015 })).toBe("Largest every year since 2018 (2nd in 2017, behind France).");
    // The view: Korea first in every month banked from Jan 2017 — no 'every year since 2017'.
    const late = buildMarketView(JP, jpRows("2017-01", "2026-08", () => ({ "103": 45, "210": 30, "105": 25 })))!;
    expect(late.years[0].label).toBe("2017");
    expect(late.latest.rank).toEqual({ n: 1, joint: [], ahead: [] });
    expect(late.text.readsAs.join(" ")).not.toMatch(/Largest/);
    // The same rows from Jan 2015: the start is the market's first like-for-like year, so it reads as a run.
    const whole = buildMarketView(JP, jpRows("2015-01", "2026-08", () => ({ "103": 45, "210": 30, "105": 25 })))!;
    expect(whole.text.readsAs).toContain("Largest every year since 2015.");
  });

  it("the first whole year of a like-for-like segment: the market's first year, or the first after a break", () => {
    expect(firstWholeYear(JP, 0)).toBe(2015);
    expect(firstWholeYear(marketDecl("EU27"), 0)).toBe(2021);
    // HS 2028 from Jan 2028.
    expect(firstWholeYear(JP, 1)).toBe(2028);
    expect(firstWholeYear({ ...JP, from: "2015-07" }, 0)).toBe(2016);
    // Korea first in every year after the break: the run starts at the break, the segment's first year.
    const v = buildMarketView(JP, jpRows("2026-01", "2029-12", () => ({ "103": 2, "210": 1 })))!;
    expect(v.text.readsAs).toContain("Largest every year since 2028.");
  });

  it("streak: the view says nothing about a run that a missing year interrupts", () => {
    // Korea (103) leads France (210) from 2021; 2025 has a month not banked.
    const rows = jpRows("2019-01", "2026-08", (p) => (p < "2021-01" ? { "103": 30, "210": 40, "105": 20 } : { "103": 45, "210": 30, "105": 25 })).filter((r) => r.period !== "2025-03");
    const v = buildMarketView(JP, rows)!;
    expect(v.latest.end).toBe("2026-08");
    expect(v.years.map((y) => y.label)).toEqual(["2019", "2020", "2021", "2022", "2023", "2024"]);
    expect(v.text.readsAs.join(" ")).not.toMatch(/Largest/);
    // With every month banked, the same rows read as a run.
    const whole = buildMarketView(JP, jpRows("2019-01", "2026-08", (p) => (p < "2021-01" ? { "103": 30, "210": 40, "105": 20 } : { "103": 45, "210": 30, "105": 25 })))!;
    expect(whole.text.readsAs).toContain("Largest every year since 2021 (2nd in 2020, behind France).");
  });
});

describe("the chart", () => {
  it("puts every point at the end of its twelve months on a true time axis", () => {
    const geo = importChartLayout(jp, 900)!;
    const x = (label: string) => geo.points.find((p) => p.point.label === label)!.x;
    const yearStep = x("2025") - x("2024");
    // Aug 2025 is eight months after Dec 2024; Aug 2026 eight after Dec 2025.
    expect(x("12 months to Aug 2025") - x("2024")).toBeCloseTo((8 / 12) * yearStep, 6);
    expect(x("12 months to Aug 2026") - x("2025")).toBeCloseTo((8 / 12) * yearStep, 6);
    expect(x("12 months to Aug 2026")).toBeCloseTo(geo.plotR, 6);
    expect(monthPos("2025-12") - monthPos("2025-08")).toBe(4);
    // Korea's two hollow dots sit at their own shares, so the stated change can be seen.
    const dot = (label: string) => geo.points.find((p) => p.point.label === label)!;
    expect(geo.y(dot("12 months to Aug 2026").point.korea)).toBeLessThan(geo.y(dot("12 months to Aug 2025").point.korea));
  });

  for (const w of [343, 320, 900]) {
    it(`lays out at ${w}px with no label touching another`, () => {
      for (const m of [jp, eu, us]) {
        const geo = importChartLayout(m, w)!;
        const width = (s: string) => s.length * 6.1;
        const row = (ls: { x: number; text: string }[]) => {
          for (let k = 1; k < ls.length; k++) expect(ls[k].x - ls[k - 1].x, `${m.reporter} ${w}px ${ls[k - 1].text}|${ls[k].text}`).toBeGreaterThanOrEqual((width(ls[k].text) + width(ls[k - 1].text)) / 2);
        };
        row(geo.rankLabels);
        // The latest window's month and rank sit in the right margin, clear of the last year's labels.
        const lastRank = geo.rankLabels[geo.rankLabels.length - 1];
        expect(geo.windowRank!.barX - 3).toBeGreaterThanOrEqual(lastRank.x + width(lastRank.text) / 2);
        expect(geo.windowRank!.x).toBeGreaterThan(geo.windowRank!.barX);
        expect(geo.windowRank!.x + width(geo.windowRank!.text)).toBeLessThanOrEqual(w + 1);
        const lastYear = geo.yearLabels[geo.yearLabels.length - 1];
        if (geo.windowLabel) {
          expect(geo.windowLabel.x - (lastYear.x + width(lastYear.text) / 2)).toBeGreaterThanOrEqual(4);
          expect(geo.windowLabel.x + width(geo.windowLabel.text)).toBeLessThanOrEqual(w + 1);
        } else {
          // Left out where it would come within 4px of "2025": only the US's, on a phone under 360px.
          expect([m.reporter, w]).toEqual(["US", 320]);
        }
        // The row's "rank" key ends before the first label starts, and starts inside the card.
        expect(geo.rankKeyX).toBeLessThanOrEqual(geo.rankLabels[0].x - width(geo.rankLabels[0].text) / 2);
        expect(geo.rankKeyX - 4 * 5.5).toBeGreaterThanOrEqual(0);
        row(geo.yearLabels);
        // A rank under every labelled year, and only there: on a phone the trail thins with the years.
        expect(geo.rankLabels.map((l) => l.x)).toEqual(geo.yearLabels.map((l) => l.x));
        // The latest year is always labelled.
        expect(geo.yearLabels[geo.yearLabels.length - 1].text).toBe(m.years[m.years.length - 1].label);
        // End labels inside the plot, at least a line apart, and inside the card.
        const ys = geo.endLabels.map((l) => l.y).sort((a, b) => a - b);
        for (let k = 1; k < ys.length; k++) expect(ys[k] - ys[k - 1]).toBeGreaterThanOrEqual(12 - 1e-9);
        for (const l of geo.endLabels) {
          expect(l.y).toBeGreaterThanOrEqual(geo.top);
          expect(l.y).toBeLessThanOrEqual(geo.bottom);
          expect(l.x + width(l.text)).toBeLessThanOrEqual(w + 1);
          // Each label's line sample sits between the latest window's dot and its text.
          expect(l.swatchX).toBeGreaterThan(geo.plotR + 3.75);
          expect(l.swatchX + l.swatchW).toBeLessThan(l.x);
        }
        // The first year's label clears the 0% tick's: 5px from the tick's baseline to the year's cap height (~0.75em of 10px).
        expect(geo.ticks[0].text).toBe("0%");
        expect(geo.yearRow - 7.5 - (geo.ticks[0].y + 3.5)).toBeGreaterThanOrEqual(5);
        // The hover zones cover the plot and the year row, and stop above the rank row so its tooltips can be reached.
        expect(geo.zoneH).toBeGreaterThan(geo.yearRow + 2);
        expect(geo.zoneH).toBeLessThanOrEqual(geo.rankRow - 8);
        // Hover zones tile the plot left to right, one per point.
        expect(geo.zones).toHaveLength(geo.points.length);
        for (let k = 1; k < geo.zones.length; k++) expect(geo.zones[k].from).toBeCloseTo(geo.zones[k - 1].to, 6);
      }
    });
  }

  it("writes a rank under each labelled year — every year where they fit, the labelled ones on a phone", () => {
    const trail = (m: ImportMarketView, w: number) => {
      const g = importChartLayout(m, w)!;
      return `${g.rankLabels.map((l) => l.text).join(" ")} | ${g.windowRank!.text}`;
    };
    expect(trail(jp, 900)).toBe("3rd 3rd 3rd 2nd 2nd 2nd 1st 1st 1st 1st 1st | 1st");
    // 343px: six of Japan's eleven years are labelled (2015, 2017 … 2025), so six ranks, not eleven digits.
    expect(importChartLayout(jp, 343)!.yearLabels.map((l) => l.text)).toEqual(["2015", "2017", "2019", "2021", "2023", "2025"]);
    expect(trail(jp, 343)).toBe("3rd 3rd 2nd 1st 1st 1st | 1st");
    expect(trail(eu, 343)).toBe("5th 5th 5th 4th 1st | 1st");
    // The US's sixteen years: every one at 900px (a printed tie in 2014 marked "="), every third on a phone.
    expect(trail(us, 900)).toBe("10th 9th 11th 11th =8th 6th 5th 5th 5th 5th 3rd 3rd 3rd 2nd 1st 1st | 1st");
    expect(importChartLayout(us, 343)!.yearLabels.map((l) => l.text)).toEqual(["2010", "2013", "2016", "2019", "2022", "2025"]);
    // At 343px the eight months after Dec 2025 are 9px wide: "1st" would end within 4px of the bar, so the row is digits; at 358px it fits.
    expect(trail(us, 343)).toBe("10 11 5 5 3 1 | 1");
    expect(trail(us, 358)).toBe("10th 11th 5th 5th 3rd 1st | 1st");
    // Digits only where even the labelled years' ordinals would touch — each other, or the bar.
    expect(trailText(jp.latest, true)).toBe("1");
    expect(importChartLayout(jp, 900)!.windowLabel!.text).toBe("Aug 26");
  });

  it("draws no chart until the market has a complete calendar year — never a lone dot at the left edge", () => {
    // The EU-27 banked from Aug 2025 only: one full 12-month window, no complete year.
    const rows: ImportObs[] = periodRange("2025-08", "2026-07").flatMap((period) => [
      { reporter: "EU27" as const, partner: "EXT_EU27_2020", period, value: 100 },
      { reporter: "EU27" as const, partner: "KR", period, value: 25 },
      { reporter: "EU27" as const, partner: "CN", period, value: 20 },
      // The rest, so the month adds up to its total: countries not specified.
      { reporter: "EU27" as const, partner: "QZ", period, value: 55 },
    ]);
    const v = buildMarketView(marketDecl("EU27"), rows)!;
    expect(v.latest.end).toBe("2026-07");
    expect(v.years).toEqual([]);
    // The block keeps its text; the chart is left out.
    expect(v.text.figure).toMatch(/^25\.0% of EU make-up and skin-care imports from outside the EU · 12 months to Jul 2026$/);
    expect(hasImportChart(v)).toBe(false);
    for (const w of [343, 900]) expect(importChartLayout(v, w)).toBeNull();
    // One complete year is enough for a chart.
    expect(hasImportChart(jp)).toBe(true);
  });

  it("starts the axis at the oldest point, so a year-earlier window older than the first complete year sits on the plot", () => {
    // The EU-27 banked from Aug 2024: 2025 is the only complete year, and the window to Jul 2025 is older than it.
    const rows: ImportObs[] = periodRange("2024-08", "2026-07").flatMap((period) => [
      { reporter: "EU27" as const, partner: "EXT_EU27_2020", period, value: 100 },
      { reporter: "EU27" as const, partner: "KR", period, value: period < "2025-08" ? 20 : 25 },
      { reporter: "EU27" as const, partner: "CN", period, value: 22 },
      { reporter: "EU27" as const, partner: "QZ", period, value: period < "2025-08" ? 58 : 53 },
    ]);
    const v = buildMarketView(marketDecl("EU27"), rows)!;
    expect(v.years.map((y) => y.label)).toEqual(["2025"]);
    expect(v.prior!.end).toBe("2025-07");
    for (const w of [343, 900]) {
      const geo = importChartLayout(v, w)!;
      for (const p of geo.points) {
        expect(p.x, `${p.point.label} at ${w}px`).toBeGreaterThanOrEqual(geo.padL - 1e-9);
        expect(p.x, `${p.point.label} at ${w}px`).toBeLessThanOrEqual(geo.plotR + 1e-9);
      }
      const x = (label: string) => geo.points.find((p) => p.point.label === label)!.x;
      expect(x("12 months to Jul 2025")).toBeCloseTo(geo.padL, 6);
      // Dec 2025 is five months after Jul 2025, and seven before Jul 2026.
      expect((x("2025") - x("12 months to Jul 2025")) / (x("12 months to Jul 2026") - x("12 months to Jul 2025"))).toBeCloseTo(5 / 12, 6);
    }
  });

  it("keys the hollow dots by the two windows they stand for", () => {
    expect(windowKey(jp)).toBe("12 months to Aug 2025 and to Aug 2026, each at its last month");
    expect(windowKey(eu)).toBe("12 months to Jul 2025 and to Jul 2026, each at its last month");
    const lone = buildMarketView(JP, jpRows("2027-01", "2028-12", () => ({ "103": 1, "210": 2 })))!;
    expect(lone.prior).toBeNull();
    expect(windowKey(lone)).toBe("12 months to Dec 2028, at its last month");
  });

  it("hover lists the drawn series and Korea's rank, naming the origins ahead of it — drawn or not — and each year's points on the year before", () => {
    expect(readout(jp, year(jp, 2020))).toBe("2020 · Korea 28.8% (2nd, behind France) · +9.3pp on 2019 · France 29.5% · China 6.5%");
    // The first year drawn has no year before it: no points.
    expect(readout(jp, year(jp, 2015))).toBe("2015 · Korea 7.6% (3rd, behind France and the US) · France 33.3% · China 7.2%");
    expect(readout(jp, year(jp, 2025))).toBe("2025 · Korea 42.9% (1st) · +2.6pp on 2024 · France 23.7% · China 7.6%");
    expect(readout(eu, year(eu, 2021))).toBe("2021 · Korea 6.9% (5th, behind the US, the UK, Switzerland and China) · China 13.6% · US 27.8%");
    expect(readout(eu, year(eu, 2025))).toBe("2025 · Korea 21.0% (1st) · +6.5pp on 2024 · China 20.0% · US 19.4%");
    // A 12-month window carries none: the block's change line states the latest one's.
    expect(readout(eu, eu.latest)).toBe("12 months to Jul 2026 · Korea 25.1% (1st) · China 20.3% · US 16.9%");
    expect(readout(us, year(us, 2010))).toBe("2010 · Korea 1.9% (10th, behind 9 origins, led by Canada) · Canada 20.8% · France 18.0%");
    // A fall is a true minus, on the printed shares (2.1% → 2.0%).
    expect(readout(us, year(us, 2012))).toBe("2012 · Korea 2.0% (11th, behind 10 origins, led by China) · −0.1pp on 2011 · Canada 18.8% · France 16.5%");
    expect(readout(us, us.latest)).toBe("12 months to Aug 2026 · Korea 27.1% (1st) · Canada 14.9% · France 12.3%");
  });

  it("keeps room for the longest readout, so hovering never moves the chart", () => {
    // The sizers are every readout a hover can show — the EU's 2021 clause names four origins and wraps where the latest window's does not.
    for (const m of [jp, eu, us]) expect(readouts(m)).toEqual(importChartLayout(m, 1024)!.points.map((p) => readout(m, p.point)));
    expect(Math.max(...readouts(eu).map((r) => r.length))).toBeGreaterThan(readout(eu, eu.latest).length + 20);
    // They sit, invisible, in the live readout's own grid cell: the reserved height is the tallest readout at the current width
    // (measured by the browser at 320–1440px), never a fixed number of lines.
    const panel = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ImportSharePanel.tsx"), "utf8");
    expect(panel).toMatch(/\{readouts\(m\)\.map\(\(r\) => \(\s*<span key=\{r\} aria-hidden className="invisible col-start-1 row-start-1">/);
    expect(panel).toMatch(/<span className="col-start-1 row-start-1" aria-live="polite">\s*\{at \? readout\(m, at\.point\) : ""\}/);
    expect(panel).not.toMatch(/min-h-\[[\d.]+em\]/);
  });

  it("the rank's tooltip names the origins ahead too", () => {
    const titles = (m: ImportMarketView) => importChartLayout(m, 900)!.rankLabels.map((l) => l.title);
    expect(titles(jp)[0]).toBe("2015: Korea 3rd, behind France and the US");
    expect(titles(jp)[10]).toBe("2025: Korea 1st");
    expect(titles(eu)[3]).toBe("2024: Korea 4th, behind the US, China and the UK");
    expect(importChartLayout(eu, 900)!.windowRank!.title).toBe("12 months to Jul 2026: Korea 1st");
  });

  it("names each chart by the importer's own imports, as its figure line does, and says how to read it from the keyboard", () => {
    expect(chartLabel(jp)).toBe(
      "Korea's share of Japan's make-up and skin-care imports by calendar year, and the latest 12 months. Use the arrow keys to read each year and window.",
    );
    expect(chartLabel(eu)).toBe(
      "Korea's share of EU make-up and skin-care imports from outside the EU by calendar year, and the latest 12 months. Use the arrow keys to read each year and window.",
    );
    expect(chartLabel(us)).toBe("Korea's share of US make-up and skin-care imports by calendar year, and the latest 12 months. Use the arrow keys to read each year and window.");
    // The chart takes focus and steps with the arrow keys, as the Exports charts do; the live readout reads each point.
    const panel = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ImportSharePanel.tsx"), "utf8");
    expect(panel).toMatch(/aria-label=\{chartLabel\(m\)\}\s*tabIndex=\{0\}\s*onKeyDown=\{onKey\}/);
  });

  it("steps the arrow keys along the axis: each window where it sits among the years, stopping at either end", () => {
    for (const w of [320, 390, 900]) {
      const geo = importChartLayout(jp, w)!;
      const latest = geo.points.length - 1;
      const seen = [latest];
      for (let k = 0; k < geo.points.length; k++) seen.push(stepPoint(geo, seen[seen.length - 1], -1));
      const left = [...new Set(seen)];
      // Every point once, right to left on the axis, then held at the first year.
      expect(left).toHaveLength(geo.points.length);
      for (let k = 1; k < left.length; k++) expect(geo.points[left[k]].x).toBeLessThan(geo.points[left[k - 1]].x);
      expect(seen[seen.length - 1]).toBe(0);
      expect(stepPoint(geo, latest, 1)).toBe(latest);
      // From the latest window, one step left is the last calendar year — 2025, before the window to Aug 2025.
      expect(geo.points[stepPoint(geo, latest, -1)].point.label).toBe("2025");
      expect(geo.points[stepPoint(geo, stepPoint(geo, latest, -1), -1)].point).toBe(jp.prior);
    }
  });

  it("keys the grey lines: chosen in the latest 12 months, the same in every year; the rank counts every origin", () => {
    expect(othersKey(jp)).toBe("Grey lines: the two largest other origins in the latest 12 months, the same in every year; Korea's rank counts every origin.");
    const one = buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 2, "210": 1 })))!;
    expect(othersKey(one)).toBe("Grey line: the largest other origin in the latest 12 months, the same in every year; Korea's rank counts every origin.");
    expect(othersKey(buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 1 })))!)).toBeNull();
  });

  it("declares the four markets with their first like-for-like month", () => {
    expect(IMPORT_MARKETS.map((m) => [m.reporter, m.from])).toEqual([
      ["JP", "2015-01"],
      ["EU27", "2021-01"],
      ["US", "2010-01"],
      ["AU", "2005-11"],
    ]);
    expect(firstWholeYear(marketDecl("US"), 0)).toBe(2010);
    // Australia's first whole year after its threshold change of Nov 2005.
    expect(firstWholeYear(marketDecl("AU"), 0)).toBe(2006);
    expect(addMonths("2021-01", -1)).toBe("2020-12");
  });
});

/* ── Korea's share, step 1: the long run and the shares that fell ─────── */

describe("Korea's share — row A's long run, from the captured files", () => {
  it("states the first and the newest calendar year drawn, each with its share and rank", () => {
    expect(jp.text.longRun).toBe("2015: 7.6% (3rd) → 2025: 42.9% (1st).");
    expect(eu.text.longRun).toBe("2021: 6.9% (5th) → 2025: 21.0% (1st).");
    expect(us.text.longRun).toBe("2010: 1.9% (10th) → 2025: 24.8% (1st).");
    // Two facts, as drawn: never a rate, an average, a ceiling or room to grow.
    for (const m of [jp, eu, us]) expect(m.text.longRun).not.toMatch(/a year|per year|average|headroom|room|ceiling|runway|penetration/i);
  });

  it("is left out under two calendar years drawn, and reads the latest like-for-like segment only", () => {
    expect(buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 1, "210": 1 })))!.text.longRun).toBeNull();
    expect(buildMarketView(JP, jpRows("2024-01", "2025-12", () => ({ "103": 1, "210": 3 })))!.text.longRun).toBe("2024: 25.0% (2nd) → 2025: 25.0% (2nd).");
    // Across HS 2028: 2026–2027 then 2028–2029 — the long run is 2028 → 2029, never 2026 → 2029.
    const v = buildMarketView(JP, jpRows("2026-01", "2029-12", (p) => ({ "103": p < "2028-01" ? 1 : 3, "210": 2 })))!;
    expect(v.text.longRun).toBe("2028: 60.0% (1st) → 2029: 60.0% (1st).");
    // A printed tie reads "joint".
    const [y28, y29] = v.years.filter((y) => y.segment === 1);
    expect(longRunText({ ...y28, rank: { n: 2, joint: ["US"], ahead: ["France"] } }, y29)).toBe("2028: 60.0% (joint 2nd) → 2029: 60.0% (1st).");
  });

  it("gives each calendar year's points on the year before in the readout — the printed shares' difference, within a segment, never over a gap", () => {
    expect(gainedOnYearBefore(jp, year(jp, 2025))).toBe("+2.6pp on 2024");
    expect(gainedOnYearBefore(jp, year(jp, 2015))).toBeNull();
    expect(gainedOnYearBefore(jp, jp.latest)).toBeNull();
    expect(gainedOnYearBefore(jp, jp.prior!)).toBeNull();
    // Each year's points add up to the long run's, year by year (printed shares): 7.6 → 42.9 is +35.3.
    const sum = jp.years.slice(1).reduce((t, p, i) => t + printedPp(jp.years[i].korea, p.korea), 0);
    expect(Math.round(sum * 10) / 10).toBe(35.3);
    // Unchanged on the printed shares; none across HS 2028; none over a year not drawn.
    const flat = buildMarketView(JP, jpRows("2024-01", "2025-12", () => ({ "103": 1, "210": 3 })))!;
    expect(gainedOnYearBefore(flat, flat.years[1])).toBe("unchanged on 2024");
    const brk = buildMarketView(JP, jpRows("2026-01", "2029-12", (p) => ({ "103": p < "2028-01" ? 1 : 3, "210": 2 })))!;
    expect(brk.years.map((y) => gainedOnYearBefore(brk, y))).toEqual([null, "unchanged on 2026", null, "unchanged on 2028"]);
    const holed = buildMarketView(JP, jpRows("2023-01", "2025-12", () => ({ "103": 1, "210": 3 })).filter((r) => r.period !== "2024-05"))!;
    expect(holed.years.map((y) => y.label)).toEqual(["2023", "2025"]);
    expect(holed.years.map((y) => gainedOnYearBefore(holed, y))).toEqual([null, null]);
  });
});

describe("Korea's share — row B, the shares that fell, from the captured files", () => {
  it("Japan: the US, France and the UK, over 2015–2025 and over the latest 12 months", () => {
    expect(jp.text.fellLabel).toBe("Shares that fell most");
    expect(jp.fell!.map((f) => f.text)).toEqual([
      "2015 to 2025: the US 19.8% → 7.9% (−11.9pp), France 33.3% → 23.7% (−9.6pp) and the UK 6.7% → 2.2% (−4.5pp).",
      "12 months to Aug 2026 against a year earlier: the US 8.3% → 6.7% (−1.6pp), France 23.9% → 23.1% (−0.8pp) and the UK 2.3% → 1.9% (−0.4pp).",
    ]);
    expect(jp.fell!.map((f) => [f.span, f.from, f.to])).toEqual([
      ["long", "2015", "2025"],
      ["year", "12 months to Aug 2025", "12 months to Aug 2026"],
    ]);
    expect(jp.text.fellReadsAs).toBe(
      "A falling share means that origin's imports grew more slowly, or fell more, than imports from all other origins combined; it does not show where buyers switched.",
    );
  });

  it("the EU-27: non-EU origins only — the US, Switzerland and the UK", () => {
    expect(eu.text.fellLabel).toBe("Non-EU shares that fell most");
    expect(eu.fell!.map((f) => f.text)).toEqual([
      "2021 to 2025: the US 27.8% → 19.4% (−8.4pp), Switzerland 14.4% → 8.9% (−5.5pp) and the UK 15.8% → 13.9% (−1.9pp).",
      "12 months to Jul 2026 against a year earlier: the US 20.3% → 16.9% (−3.4pp), the UK 14.8% → 12.9% (−1.9pp) and Switzerland 9.1% → 7.8% (−1.3pp).",
    ]);
    expect(eu.text.fellReadsAs).toBe(fellReadsAs("imports from all other non-EU origins combined"));
    // No member, no special code and no aggregate is ever named: France and Italy are not in this count.
    const EU = marketDecl("EU27");
    for (const f of eu.fell!) for (const i of f.items) expect(EU.kind(i.code), i.code).toBe("origin");
    expect(eu.fell!.flatMap((f) => f.items.map((i) => i.name))).not.toEqual(expect.arrayContaining(["France"]));
  });

  it("the US: China, Canada and France since 2010 — and a printed tie at the cut names both (Italy and China, −0.6)", () => {
    expect(us.fell!.map((f) => f.text)).toEqual([
      "2010 to 2025: China 18.6% → 8.1% (−10.5pp), Canada 20.8% → 14.5% (−6.3pp) and France 18.0% → 13.7% (−4.3pp).",
      "12 months to Aug 2026 against a year earlier: France 14.7% → 12.3% (−2.4pp), Sweden 2.2% → 0.4% (−1.8pp), Italy 11.6% → 11.0% (−0.6pp) and China 8.6% → 8.0% (−0.6pp).",
    ]);
    const cut = us.fell![1].items;
    expect(cut).toHaveLength(FELL_MAX + 1);
    expect(cut.slice(-2).map((i) => [i.name, i.pp])).toEqual([
      ["Italy", -0.6],
      ["China", -0.6],
    ]);
  });

  it("names who the figures say fell — computed over every origin, never assumed — and never Korea", () => {
    for (const m of [jp, eu, us]) {
      for (const f of m.fell!) {
        expect(f.items.length).toBeGreaterThan(0);
        expect(f.items.map((i) => i.code)).not.toContain(marketDecl(m.reporter).korea);
        for (const i of f.items) {
          expect(i.pp).toBeLessThanOrEqual(-FELL_MIN_PP);
          expect(i.pp).toBe(printedPp(i.from, i.to));
        }
        // Most negative first.
        expect([...f.items].sort((a, b) => a.pp - b.pp).map((i) => i.code)).toEqual(f.items.map((i) => i.code));
      }
      // Never a verdict on who lost to whom.
      const words = [...m.fell!.map((f) => f.text), m.text.fellReadsAs ?? ""].join(" ");
      expect(words).not.toMatch(/took share|at the expense|displac|lost to|Korea gained|price|premium|demand|penetration/i);
    }
  });

  it("the rules, on synthetic rows: never Korea or a special code, an origin gone reads 0.0%, no fall under 0.1pp", () => {
    // Korea and Japan's special code 702 both fall; neither is ever named — 702 counts in the total, never ranked or named.
    const special = buildMarketView(JP, jpRows("2024-01", "2025-12", (p) => (p < "2025-01" ? { "103": 40, "210": 20, "304": 20, "702": 20 } : { "103": 30, "210": 40, "304": 20, "702": 10 })))!;
    expect(special.fell!.flatMap((f) => f.items.map((i) => i.code))).toEqual([]);
    // An origin with no row at the later end: its share is 0.0%.
    const gone = buildMarketView(JP, jpRows("2024-01", "2025-12", (p): Record<string, number> => (p < "2025-01" ? { "103": 50, "210": 30, "304": 20 } : { "103": 70, "210": 30 })))!;
    expect(gone.fell![0].text).toBe("2024 to 2025: the US 20.0% → 0.0% (−20.0pp).");
    // A fall that prints 0.0 is not named; with no fall in either span, the row and its sentence are left out.
    const none = buildMarketView(JP, jpRows("2024-01", "2025-12", (p) => (p < "2025-01" ? { "103": 5000, "210": 3002, "304": 1998 } : { "103": 5000, "210": 3000, "304": 2000 })))!;
    expect(none.fell).toEqual([]);
    expect(none.text.fellReadsAs).toBeNull();
    // A fall of exactly 0.1pp, printed, is named.
    const tenth = buildMarketView(JP, jpRows("2024-01", "2025-12", (p) => (p < "2025-01" ? { "103": 500, "210": 301, "304": 199 } : { "103": 501, "210": 300, "304": 199 })))!;
    expect(tenth.fell![0].text).toBe("2024 to 2025: France 30.1% → 30.0% (−0.1pp).");
  });

  it("cuts at three unless the fourth prints the same fall as the third", () => {
    const at = (p: string, a: Record<string, number>, b: Record<string, number>) => (p < "2025-01" ? a : b);
    const base = { "103": 1000, "210": 1000, "304": 1000, "105": 1000, "113": 1000, "118": 1000 };
    // Falls of 3, 2, 1 and 1 points (of 6,000 → 6,000): the fourth ties with the third.
    const tie = buildMarketView(JP, jpRows("2024-01", "2025-12", (p) => at(p, base, { "103": 1420, "210": 820, "304": 880, "105": 940, "113": 940, "118": 1000 })))!;
    expect(tie.fell![0].items.map((i) => [i.name, i.pp])).toEqual([
      ["France", -3],
      ["US", -2],
      ["China", -1],
      ["Malaysia", -1],
    ]);
    const cut = buildMarketView(JP, jpRows("2024-01", "2025-12", (p) => at(p, base, { "103": 1426, "210": 820, "304": 880, "105": 940, "113": 946, "118": 988 })))!;
    expect(cut.fell![0].items).toHaveLength(FELL_MAX);
  });

  it("states the latest-year span only where Korea's change is shown — the same like-for-like gate", () => {
    // A month missing from the year-earlier window (Mar 2025): no change for Korea, so no latest-year span — the long run
    // over the years drawn (2023 and 2024; 2025 is not drawn) still stands.
    const holed = jpRows("2023-01", "2026-06", (p) => (p < "2024-01" ? { "103": 1, "210": 2, "304": 1 } : { "103": 2, "210": 1, "304": 1 })).filter((r) => r.period !== "2025-03");
    const v = buildMarketView(JP, holed)!;
    expect(v.latest.end).toBe("2026-06");
    expect(v.prior).toBeNull();
    expect(v.years.map((y) => y.label)).toEqual(["2023", "2024"]);
    expect(v.fell!.map((f) => [f.span, f.from, f.to])).toEqual([["long", "2023", "2024"]]);
    expect(v.fell![0].text).toBe("2023 to 2024: France 50.0% → 25.0% (−25.0pp).");
    // Across HS 2028 the latest window has no year-earlier one, and its segment no two years: no row at all.
    const across = buildMarketView(JP, jpRows("2027-01", "2028-12", (p) => (p < "2028-01" ? { "103": 1, "210": 2 } : { "103": 2, "210": 1 })))!;
    expect(across.prior).toBeNull();
    expect(across.fell).toEqual([]);
    // Before the market's first like-for-like month: no prior, so no latest-year span.
    const early = buildMarketView(JP, jpRows("2014-01", "2015-12", (p) => (p < "2015-01" ? { "103": 1, "210": 2 } : { "103": 2, "210": 1 })))!;
    expect(early.fell).toEqual([]);
  });

  it("writes a span's items as a sentence, with true minuses", () => {
    expect(fellText("2015 to 2025", [{ code: "304", name: "US", from: 0.198, to: 0.079, pp: -11.9 }])).toBe("2015 to 2025: the US 19.8% → 7.9% (−11.9pp).");
  });

  it("carries shares and points only — no value, no currency, nothing from Korea's side", () => {
    const json = JSON.stringify(payload);
    expect(json).not.toMatch(/"value"|USD|\$|kcs|customs|penetration|headroom/i);
  });
});

describe("Korea's share — row C, value and weight, from the captured files", () => {
  const GROWTH = /^Imports from Korea, 12 months to [A-Z][a-z]{2} \d{4} against a year earlier: value in (yen|euros|dollars) [+−]\d+\.\d%, weight [+−]\d+\.\d%, value per kg in \1 [+−]\d+\.\d% \(all other (non-EU )?origins [+−]\d+\.\d%\)\.$/;

  it("Japan, 12 months to Aug 2026 against a year earlier: value +9.2%, weight +15.1%, value per kg −5.1% (all other origins −6.7%); 42.8% by weight, 44.6% by value", () => {
    expect(jp.weight!.text).toBe("Imports from Korea, 12 months to Aug 2026 against a year earlier: value in yen +9.2%, weight +15.1%, value per kg in yen −5.1% (all other origins −6.7%).");
    expect(jp.weight!.shares).toBe("By weight, Korea is 42.8% of imports (44.6% by value).");
    // By value it is row A's own figure, to the digit.
    expect(jp.text.figure.startsWith("44.6%")).toBe(true);
  });

  it("the EU-27, 12 months to Jul 2026: value +50.4%, weight +59.4%, value per kg −5.7% (all other non-EU origins −3.2%); 18.3% by weight, 25.1% by value", () => {
    expect(eu.weight!.text).toBe("Imports from Korea, 12 months to Jul 2026 against a year earlier: value in euros +50.4%, weight +59.4%, value per kg in euros −5.7% (all other non-EU origins −3.2%).");
    expect(eu.weight!.shares).toBe("By weight, Korea is 18.3% of imports from outside the EU (25.1% by value).");
  });

  it("the US on CIF, 12 months to Aug 2026: value +10.6%, weight +37.1%, value per kg −19.3% (all other origins −12.3%) — within a point of the research's customs-value +10.3% / +37.1% / −19.5%", () => {
    expect(us.weight!.text).toBe("Imports from Korea, 12 months to Aug 2026 against a year earlier: value in dollars +10.6%, weight +37.1%, value per kg in dollars −19.3% (all other origins −12.3%).");
    expect(us.weight!.shares).toBe("By weight, Korea is 19.0% of imports (27.1% by value).");
    for (const [got, research] of [
      [us.weight!.valueGrowth, 0.103],
      [us.weight!.kgGrowth, 0.371],
      [us.weight!.perKgGrowth, -0.195],
    ]) expect(Math.abs(got - research)).toBeLessThan(0.01);
  });

  it("prints growth rates and shares only — no level in any currency, and never 'price' but in 'not a price'", () => {
    // Australia's block has no row C: its weight is never read (importSource.nfdhParser).
    expect(payload.markets.find((m) => m.reporter === "AU")!.weight).toBeNull();
    for (const m of payload.markets.filter((x) => x.reporter !== "AU")) {
      const w = m.weight!;
      expect(w.text).toMatch(GROWTH);
      expect(Object.keys(w).sort()).toEqual(["kgGrowth", "kgShare", "othersPerKgGrowth", "perKgGrowth", "shares", "span", "text", "valueGrowth"]);
      // The currency named only as the one a growth rate is of — "value per kg in yen −5.1%" — never beside a level.
      for (const t of [w.text, w.shares]) expect(t.replace(/ in (yen|euros|dollars) (?=[−+])/g, " ")).not.toMatch(/price|premium|repric|discount|tariff|transfer|¥|€|\$|JPY|EUR|USD|\/kg|per kg [^−+]|yen|euro|dollar/i);
      expect(w.kgShare).toBeLessThan(1);
    }
    expect(JSON.stringify(payload)).not.toMatch(/"kg"|"value"/);
  });

  it("is computed from the same months as row A: the growths follow from the stored rows, every other origin combined as the denominator less Korea", () => {
    const rows = importFixtureRows().filter((r) => r.reporter === "JP");
    const sum = (from: string, to: string, f: (r: ImportObs) => number, korea: boolean) =>
      rows.filter((r) => r.period >= from && r.period <= to && (r.partner === "103") === korea).reduce((a, r) => a + f(r), 0);
    const [kv1, kk1, kv0, kk0] = [sum("2025-09", "2026-08", (r) => r.value, true), sum("2025-09", "2026-08", (r) => r.kg!, true), sum("2024-09", "2025-08", (r) => r.value, true), sum("2024-09", "2025-08", (r) => r.kg!, true)];
    const [ov1, ok1, ov0, ok0] = [sum("2025-09", "2026-08", (r) => r.value, false), sum("2025-09", "2026-08", (r) => r.kg!, false), sum("2024-09", "2025-08", (r) => r.value, false), sum("2024-09", "2025-08", (r) => r.kg!, false)];
    expect(jp.weight!.valueGrowth).toBeCloseTo(kv1 / kv0 - 1, 12);
    expect(jp.weight!.kgGrowth).toBeCloseTo(kk1 / kk0 - 1, 12);
    expect(jp.weight!.perKgGrowth).toBeCloseTo(kv1 / kk1 / (kv0 / kk0) - 1, 12);
    expect(jp.weight!.othersPerKgGrowth).toBeCloseTo(ov1 / ok1 / (ov0 / ok0) - 1, 12);
    expect(jp.weight!.kgShare).toBeCloseTo(kk1 / (kk1 + ok1), 12);
  });

  it("is left out when any one of the 24 months has no weight — Korea's, or the denominator's", () => {
    const rows = importFixtureRows();
    const without = (pred: (r: ImportObs) => boolean) => buildImportPayload({ rows: rows.map((r) => (pred(r) ? { ...r, kg: null } : r)), now: new Date(), source: "fixture", provisioned: false });
    const at = (p: ReturnType<typeof without>, rep: string) => p.markets.find((m) => m.reporter === rep)!;
    // Korea's, in the oldest month of the year-earlier window.
    expect(at(without((r) => r.partner === "103" && r.period === "2024-09"), "JP").weight).toBeNull();
    // Japan sums every row: one other origin without a weight leaves the month's denominator without one.
    expect(at(without((r) => r.reporter === "JP" && r.partner === "105" && r.period === "2026-08"), "JP").weight).toBeNull();
    // The EU-27's and the US's denominator is the aggregate's own weight.
    expect(at(without((r) => r.partner === "EXT_EU27_2020" && r.period === "2025-01"), "EU27").weight).toBeNull();
    expect(at(without((r) => r.reporter === "US" && r.partner === "-" && r.period === "2025-03"), "US").weight).toBeNull();
    // A month outside both windows changes nothing.
    expect(at(without((r) => r.partner === "103" && r.period === "2024-08"), "JP").weight).toEqual(jp.weight);
    // Row A, B and the chart stand in every case.
    expect(at(without((r) => r.partner === "103" && r.period === "2024-09"), "JP").text).toEqual(jp.text);
  });

  it("is left out when Korea or the denominator weighs 0 kg against a value — 0 kg is no weight (the US API's answer where it has none), whichever source stored it", () => {
    const rows = importFixtureRows();
    const zero = (pred: (r: ImportObs) => boolean) => buildImportPayload({ rows: rows.map((r) => (pred(r) ? { ...r, kg: 0 } : r)), now: new Date(), source: "fixture", provisioned: false });
    const at = (p: ReturnType<typeof zero>, rep: string) => p.markets.find((m) => m.reporter === rep)!;
    // The zero-kg Aug 2026 answer as the parser once stored it: every US row of the month at 0 kg — row C left out, not misread.
    expect(at(zero((r) => r.reporter === "US" && r.period === "2026-08"), "US").weight).toBeNull();
    // Korea's alone at 0 kg (the total less by as much, so the countries still add up): left out, not a share by weight of 17.5%.
    const krAug = rows.find((r) => r.reporter === "US" && r.partner === "5800" && r.period === "2026-08")!.kg!;
    const korea = buildImportPayload({
      rows: rows.map((r) => (r.reporter !== "US" || r.period !== "2026-08" ? r : r.partner === "5800" ? { ...r, kg: 0 } : r.partner === "-" ? { ...r, kg: r.kg! - krAug } : r)),
      now: new Date(),
      source: "fixture",
      provisioned: false,
    });
    expect(at(korea, "US").weight).toBeNull();
    // The same rule for every source: Korea at 0 kg in Japan, the EU-27's aggregate at 0 kg.
    expect(at(zero((r) => r.reporter === "JP" && r.partner === "103" && r.period === "2026-08"), "JP").weight).toBeNull();
    expect(at(zero((r) => r.reporter === "EU27" && r.period === "2026-07"), "EU27").weight).toBeNull();
    // Another origin's 0 kg against a value (Japan's few, below one kilogram after rounding) still counts as 0: row C stands.
    expect(at(zero((r) => r.reporter === "JP" && r.partner === "105" && r.period === "2026-08"), "JP").weight).not.toBeNull();
    expect(rows.filter((r) => r.value > 0 && r.kg === 0).every((r) => r.reporter === "JP" && r.partner !== "103")).toBe(true);
  });

  it("is left out when an aggregate's parts no longer weigh what it does — a month written in part never moves row C", () => {
    const rows = importFixtureRows().map((r) => (r.reporter === "EU27" && r.partner === "CN" && r.period === "2026-03" ? { ...r, kg: r.kg! * 2 } : r));
    expect(buildImportPayload({ rows, now: new Date(), source: "fixture", provisioned: false }).markets.find((m) => m.reporter === "EU27")!.weight).toBeNull();
  });

  it("a row restated to nothing weighs nothing, whatever its kg", () => {
    // Japan sums every row: a zero row stored with no weight (an origin a file dropped) must not leave the month without one.
    const rows = importFixtureRows().map((r) => (r.reporter === "JP" && r.partner === "105" && r.period === "2026-08" ? { ...r, value: 0, kg: null } : r));
    expect(buildImportPayload({ rows, now: new Date(), source: "fixture", provisioned: false }).markets[0].weight).not.toBeNull();
  });

  it("is left out wherever row A's change is not shown — the same like-for-like gate", () => {
    const rows = importFixtureRows().filter((r) => r.reporter === "JP" && r.period <= "2015-12");
    const v = buildMarketView(marketDecl("JP"), rows)!;
    expect(v.prior).toBeNull();
    expect(v.weight).toBeNull();
  });

  it("the US: weight from Jan 2020, so the first window with row C is the 12 months to Dec 2021", () => {
    expect(US_KG_FROM).toBe("2020-01");
    // The captured US answers with a weight on every month from Jan 2020 (as the backfilled bank has), none before.
    const rows = censusFixtureRows().map((r) => ({ ...r, kg: r.period >= US_KG_FROM ? r.value / 20 : null }));
    const at = (end: string) => buildMarketView(marketDecl("US"), rows.filter((r) => r.period <= end))!;
    expect(at("2021-11").weight).toBeNull();
    expect(at("2021-11").prior).not.toBeNull();
    expect(at("2021-12").weight!.span).toBe("12 months to Dec 2021");
    // The captured fixture itself has HS10 answers for 2024–2026 only: its first window with row C ends in Dec 2025.
    expect(us.weight!.span).toBe("12 months to Aug 2026");
    expect(buildMarketView(marketDecl("US"), censusFixtureRows().filter((r) => r.period <= "2025-12"))!.weight!.span).toBe("12 months to Dec 2025");
    expect(buildMarketView(marketDecl("US"), censusFixtureRows().filter((r) => r.period <= "2025-11"))!.weight).toBeNull();
  });

  it("before the kg column (a bank with no weight at all): no row C, and every other field of every block exactly as with it — the US source line naming shares alone", () => {
    const bare = importFixtureRows().map(({ kg: _kg, ...r }) => r);
    const p = buildImportPayload({ rows: bare, now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
    expect(p.markets.map((m) => m.weight)).toEqual([null, null, null, null]);
    const strip = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === "weight" ? undefined : k === "notice" ? v.replace("CIF value and in kilograms; shares and growth rates computed", "CIF value; shares computed") : v)));
    expect(strip(p)).toEqual(strip(payload));
    expect(p.markets[2].notice).toBe(censusSourceLine(false));
    expect(payload.markets[2].notice).toBe(censusSourceLine(true));
  });

  it("templates: one decimal, signed, a true minus; shares at the printed precision", () => {
    expect(weightText({ span: "12 months to Aug 2026", valueGrowth: 0.0924, kgGrowth: 0.15, perKgGrowth: -0.0506, othersPerKgGrowth: -0.00004 }, "all other origins", "yen")).toBe(
      "Imports from Korea, 12 months to Aug 2026 against a year earlier: value in yen +9.2%, weight +15.0%, value per kg in yen −5.1% (all other origins 0.0%).",
    );
    // Each value growth rate names the importer's own currency — never converted, never left for the reader to assume.
    // Australia's is never printed: its block has no row C.
    expect(IMPORT_MARKETS.map((m) => [m.reporter, m.currency])).toEqual([["JP", "yen"], ["EU27", "euros"], ["US", "dollars"], ["AU", "Australian dollars"]]);
    expect(weightSharesText(0.42834, 0.44553, "imports")).toBe("By weight, Korea is 42.8% of imports (44.6% by value).");
  });
});
