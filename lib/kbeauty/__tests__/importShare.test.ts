import { describe, expect, it } from "vitest";
import { importFixtureRows } from "../fixtures/importFixture";
import { importChartLayout, rankText as trailText, readout } from "../importChart";
import {
  IMPORT_MARKETS,
  buildImportPayload,
  buildMarketView,
  changeText,
  marketDecl,
  monthPos,
  ordinal,
  rankText,
  streakText,
  type ImportMarketView,
  type ImportObs,
  type ImportPoint,
} from "../importShare";
import { addMonths, periodRange } from "../tradePeriods";

/**
 * The Share of imports fold. The plan's headlines are re-derived here from the
 * captured public files through the REAL parsers — the same rows the dev
 * fixture serves and the backfill will bank — so a wrong parser, a wrong
 * denominator or a wrong rank rule fails a named figure.
 */

const payload = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
const jp = payload.markets.find((m) => m.reporter === "JP")!;
const eu = payload.markets.find((m) => m.reporter === "EU27")!;
const pct = (x: number) => Math.round(x * 1000) / 10;
const year = (m: ImportMarketView, y: number) => m.years.find((p) => p.label === String(y))!;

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
    expect(jp.latest.rank).toEqual({ n: 1, joint: [] });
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
  });

  it("prints the view's sentences exactly", () => {
    expect(jp.title).toBe("Japan · imports by country of origin, all origins");
    expect(jp.text.figure).toBe("44.6% of Japan's imports · 12 months to Aug 2026");
    expect(jp.text.rank).toBe("1st of all origins");
    expect(jp.text.change).toBe("+1.3 pts of share on the 12 months to Aug 2025 (43.3%)");
    expect(jp.text.tone).toBe("up");
    expect(jp.text.readsAs).toEqual([
      "Ahead of France (23.1%).",
      "Largest every year since 2021 (2nd in 2020, behind France).",
      "A rising share means Korean-made goods grew faster than Japan's other import origins.",
    ]);
    expect(eu.title).toBe("EU-27 · imports from outside the EU, by country of origin");
    expect(eu.subLine).toBe("EU members such as France and Italy are not in this count.");
    expect(eu.text.figure).toBe("25.1% of EU imports from outside the EU · 12 months to Jul 2026");
    expect(eu.text.rank).toBe("1st of non-EU origins");
    expect(eu.text.change).toBe("+6.7 pts of share on the 12 months to Jul 2025 (18.4%)");
    expect(eu.text.readsAs).toEqual([
      "Ahead of China (20.3%).",
      "Largest since 2025 (4th in 2024).",
      "A rising share means Korean-made goods grew faster than the EU's other import origins outside the EU.",
    ]);
  });

  it("orders the markets as declared — Japan, then the EU-27 — and carries shares only, never a value or a Korean export figure", () => {
    expect(payload.markets.map((m) => m.reporter)).toEqual(["JP", "EU27"]);
    expect(payload.banner).toMatch(/^Fixture/);
    const json = JSON.stringify(payload);
    expect(json).not.toMatch(/"value"|USD|\$|kcs|customs/i);
    for (const m of payload.markets) for (const p of [...m.years, m.latest]) expect(p.korea).toBeLessThan(1);
  });

  it("stays well under the 20,000-row budget the SQL plans for", () => {
    expect(importFixtureRows().length).toBeLessThan(20_000);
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
    expect(v.text.change).toBe("+9.5 pts of share on the 12 months to Dec 2026 (33.3%)"); // 18 of 42 against 12 of 36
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
    const geo = importChartLayout(v, 800);
    expect(geo.korea.match(/M/g)).toHaveLength(2);
  });

  it("counts Japan's special areas in the total but never ranks or names them", () => {
    const v = buildMarketView(JP, jpRows("2025-01", "2025-12", () => ({ "103": 30, "210": 20, "702": 50 })))!;
    expect(v.latest.korea).toBeCloseTo(0.3);
    expect(v.latest.rank.n).toBe(1);
    expect(v.others.map((o) => o.code)).toEqual(["210"]);
  });

  it("reads a printed tie as joint, with no 'Ahead of' and no streak", () => {
    const v = buildMarketView(JP, jpRows("2024-01", "2025-12", () => ({ "103": 1000, "210": 1001, "105": 500 })))!;
    expect(v.latest.rank).toEqual({ n: 1, joint: ["France"] });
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
    expect(v.text.change).toMatch(/^−\d+\.\d pts of share on the 12 months to Dec 2024 \(45\.5%\)$/);
    expect(v.text.tone).toBe("down");
    expect(v.text.readsAs).toContain("A falling share means Korean-made goods grew more slowly than Japan's other import origins.");
  });
});

describe("templates", () => {
  const pt = (label: string, n: number, joint: string[] = []): ImportPoint => ({ label, end: `${label}-12`, korea: 0.1, others: [], rank: { n, joint }, segment: 0 });
  const leader = () => "France";

  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
  });

  it("rank: 'Nth of …', or 'joint Nth with …'", () => {
    expect(rankText({ n: 1, joint: [] }, "of all origins")).toBe("1st of all origins");
    expect(rankText({ n: 2, joint: ["France", "China"] }, "of all origins")).toBe("joint 2nd with France and China");
  });

  it("change: 0.0 is unchanged; signs are printed", () => {
    expect(changeText(0.0004, { end: "2025-08", korea: 0.4 })).toEqual({ text: "Unchanged from a year earlier", tone: "flat" });
    expect(changeText(-0.0004, { end: "2025-08", korea: 0.4 })).toEqual({ text: "Unchanged from a year earlier", tone: "flat" });
    expect(changeText(0.0128, { end: "2025-08", korea: 0.4327 })).toEqual({ text: "+1.3 pts of share on the 12 months to Aug 2025 (43.3%)", tone: "up" });
    expect(changeText(-0.021, { end: "2025-07", korea: 0.2 }).text).toBe("−2.1 pts of share on the 12 months to Jul 2025 (20.0%)");
  });

  it("streak: 'since Y (Nth in Y−1)', the leader named only when Korea was 2nd", () => {
    expect(streakText([pt("2015", 3), pt("2016", 2), pt("2017", 1), pt("2018", 1)], leader)).toBe("Largest every year since 2017 (2nd in 2016, behind France).");
    expect(streakText([pt("2021", 5), pt("2024", 4), pt("2025", 1)], leader)).toBe("Largest since 2025 (4th in 2024).");
    expect(streakText([pt("2015", 1), pt("2016", 1)], leader)).toBe("Largest every year since 2015.");
    expect(streakText([pt("2024", 1), pt("2025", 2)], leader)).toBe("2nd in 2025, behind France.");
    expect(streakText([], leader)).toBeNull();
  });
});

describe("the chart", () => {
  it("puts every point at the end of its twelve months on a true time axis", () => {
    const geo = importChartLayout(jp, 900);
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
      for (const m of [jp, eu]) {
        const geo = importChartLayout(m, w);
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
        expect(geo.windowLabel!.x).toBeGreaterThanOrEqual(lastYear.x + width(lastYear.text) / 2);
        expect(geo.windowLabel!.x + width(geo.windowLabel!.text)).toBeLessThanOrEqual(w + 1);
        // The row's "rank" key ends before the first label starts, and starts inside the card.
        expect(geo.rankKeyX).toBeLessThanOrEqual(geo.rankLabels[0].x - width(geo.rankLabels[0].text) / 2);
        expect(geo.rankKeyX - 4 * 5.5).toBeGreaterThanOrEqual(0);
        row(geo.yearLabels);
        // Every year has a rank.
        expect(geo.rankLabels).toHaveLength(m.years.length);
        // The latest year is always labelled.
        expect(geo.yearLabels[geo.yearLabels.length - 1].text).toBe(m.years[m.years.length - 1].label);
        // End labels inside the plot, at least a line apart, and inside the card.
        const ys = geo.endLabels.map((l) => l.y).sort((a, b) => a - b);
        for (let k = 1; k < ys.length; k++) expect(ys[k] - ys[k - 1]).toBeGreaterThanOrEqual(12 - 1e-9);
        for (const l of geo.endLabels) {
          expect(l.y).toBeGreaterThanOrEqual(geo.top);
          expect(l.y).toBeLessThanOrEqual(geo.bottom);
          expect(l.x + width(l.text)).toBeLessThanOrEqual(w + 1);
        }
        // Hover zones tile the plot left to right, one per point.
        expect(geo.zones).toHaveLength(geo.points.length);
        for (let k = 1; k < geo.zones.length; k++) expect(geo.zones[k].from).toBeCloseTo(geo.zones[k - 1].to, 6);
      }
    });
  }

  it("writes ordinals where they fit and digits on a phone", () => {
    const trail = (m: ImportMarketView, w: number) => {
      const g = importChartLayout(m, w);
      return `${g.rankLabels.map((l) => l.text).join(" ")} | ${g.windowRank!.text}`;
    };
    expect(trail(jp, 900)).toBe("3rd 3rd 3rd 2nd 2nd 2nd 1st 1st 1st 1st 1st | 1st");
    expect(trail(jp, 343)).toBe("3 3 3 2 2 2 1 1 1 1 1 | 1");
    expect(trail(eu, 343)).toBe("5th 5th 5th 4th 1st | 1st");
    expect(importChartLayout(jp, 900).windowLabel!.text).toBe("Aug 26");
  });

  it("hover lists exactly the drawn series and Korea's rank", () => {
    expect(readout(jp, year(jp, 2020))).toBe("2020 · Korea 28.8% (2nd) · France 29.5% · China 6.5%");
    expect(readout(eu, eu.latest)).toBe("12 months to Jul 2026 · Korea 25.1% (1st) · China 20.3% · US 16.9%");
  });

  it("declares both markets with their first like-for-like month", () => {
    expect(IMPORT_MARKETS.map((m) => [m.reporter, m.from])).toEqual([
      ["JP", "2015-01"],
      ["EU27", "2021-01"],
    ]);
    expect(addMonths("2021-01", -1)).toBe("2020-12");
  });
});
