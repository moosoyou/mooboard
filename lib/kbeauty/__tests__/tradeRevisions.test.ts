import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EARLIEST_RELEASE_HELD,
  FLAT_YOY,
  REVISION_FLAG,
  REVISION_LEGEND,
  REVISION_MIN_USD,
  REVISION_PCT_DIGITS,
  REVISION_RULE,
  REVISION_SCOPE,
  buildTradePayload,
  isSumOfDestinations,
  releaseHeld,
  revisionAt,
  viewPoints,
  type CellSeries,
  type TradePayload,
} from "../trade";
import { chartPoints, revisionText } from "../tradeView";
import { formatMnFixed, formatUsd } from "../tradeFormat";
import { CYCLE_REREAD_MONTHS, FILL_NOTE, RUN_MAX_MS, cycleWindow, failedOlderWindow, isFillRun, releaseCycleState, storedByKind } from "../tradeCycle";
import { cellsAsOf } from "../companyFold";
import { COSMETICS_CODES, DEVICE_LINE } from "../tradeCodes";
import { addMonths, periodRange, type Period } from "../tradePeriods";
import { NAMED_PARTNERS, WORLD } from "../tradeRegions";
import type { TradeCell, TradeRunRow, TradeVintage } from "../tradeTypes";
import { SYNTHETIC_REVISION, SYNTHETIC_SMALL_REVISION, syntheticRuns, syntheticTradeCells } from "../fixtures/tradeSynthetic";
import { syntheticCells } from "./companyFixtures";

/**
 * The R mark (plan item 3, part A): the size bar, the YoY-direction rule,
 * monthly and US dollars only, cycle gating for Rest of world and the blocs,
 * and the readout's figures. Hand-built series for the rule; the synthetic
 * fixture, with a revised vintage simulated on top of it, for the fold.
 */

// ── The rule on one month ───────────────────────────────────────────────────
// Thirteen months, 2025-08 to 2026-08: the month under test is the last
// (index 12), its year-earlier base the first.
const P = periodRange("2025-08", "2026-08");
const I = 12;
/** A series whose last month has first figure `first`, latest `latest`, on a year-earlier base `base`. */
function month(first: number, latest: number, base: number): CellSeries {
  const value: (number | null)[] = P.map(() => null);
  value[0] = base;
  value[I] = latest;
  return { value, kg: value.map((v) => (v == null ? null : v / 20)), first: first !== latest ? { [I]: first } : undefined };
}

describe("the R mark's rule", () => {
  it("states its bars from the constants", () => {
    expect(REVISION_FLAG).toBe(0.01);
    expect(REVISION_MIN_USD).toBe(500_000);
    expect(FLAT_YOY).toBe(0.01);
    expect(REVISION_LEGEND).toBe("revised by Korea Customs by more than 1% and at least $0.5mn, or enough to change the YoY direction");
    expect(REVISION_RULE).toBe(
      "A revision of 1% or less, or under $0.5mn, that does not change the YoY direction is not marked R; every figure shown is the latest the board has read from Korea Customs.",
    );
    // Claims only what the run log shows, and says what a part-read month and an empty log carry.
    expect(REVISION_SCOPE).toBe(
      "R is set on monthly charts in US dollars only — not on a quarter or a year, each a sum of its months, and not in $ per kg. Rest of world and the blocs, each a sum of separately read destinations, carry an R only as of the last release cycle whose monthly runs all finished with no failed re-read, and none before such a cycle is on record; while a newer cycle is part-read, a month it has already changed carries none. " +
        "Rest of world carries no R for any month to Aug 2026: for those months Australia's earliest figure is from the mid-Oct 2026 release, World's and the other destinations' from the mid-Sep 2026 release, so Rest of world's earliest figure (World's minus the destinations') comes from no single release.",
    );
  });

  it("is true of the fold: Rest of world carries no R where its earliest figure would mix Australia's mid-Oct release with World's mid-Sep one", () => {
    // Australia read once, from the mid-Oct release (first = latest). World's earliest Mar figure is the
    // mid-Sep release, $2mn under the mid-Oct one because that release raised Australia's Mar: Rest of
    // world's earliest figure would differ from its latest only through Australia. Sep 2026 was first
    // released mid-Oct for every destination, so the same $2mn there is Rest of world's own revision.
    const code = COSMETICS_CODES[0];
    const lower = new Set(["2026-03", "2026-09"]);
    const cells = syntheticCells("2025-03", "2026-09").map((c) =>
      c.partner === WORLD && lower.has(c.period) && (c.hs10 === code || c.hs10 === DEVICE_LINE.hs10) ? { ...c, first: c.value - 2_000_000 } : c,
    );
    const done = run({ ranAt: "2026-10-16T01:10:00Z", expectedPeriod: "2026-09", newestPeriod: "2026-09" });
    const p = buildTradePayload({ cells, runs: [done], now: new Date("2026-10-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const row = p.bases.all.series.ROW.total!;
    const [mar, sep] = [p.periods.indexOf("2026-03"), p.periods.indexOf("2026-09")];
    expect(row.settled).toBeUndefined();
    expect(row.first?.[mar]).toBeUndefined();
    expect(revisionAt(row, p.periods, mar)).toBeNull();
    expect(p.bases.all.series.AU.total!.first?.[mar]).toBeUndefined();
    expect(p.bases.all.series.WORLD.total!.first![mar]).toBe(p.bases.all.series.WORLD.total!.value[mar]! - 2_000_000);
    expect(row.value[sep]! - row.first![sep]).toBe(2_000_000);
    const r = revisionAt(row, p.periods, sep)!;
    expect(r).not.toBeNull();
    expect(r.release).toBe("2026-10");
    // The device line's Rest of world follows the same rule.
    expect(p.devices.series.ROW.first?.[mar]).toBeUndefined();
    expect(p.devices.series.ROW.value[sep]! - p.devices.series.ROW.first![sep]).toBe(2_000_000);
  });

  it("$0.3mn revised −20%: no R — the change is $60k", () => {
    expect(revisionAt(month(300_000, 240_000, 250_000), P, I)).toBeNull();
  });

  it("$3mn revised −20%: R — $0.6mn and 20%", () => {
    const r = revisionAt(month(3_000_000, 2_400_000, 2_000_000), P, I)!;
    expect(r).not.toBeNull();
    expect(r.pct).toBeCloseTo(-0.2);
    expect(r.delta).toBe(-600_000);
  });

  it("$60mn revised −1.2%: R — over both bars", () => {
    expect(revisionAt(month(60_000_000, 59_280_000, 40_000_000), P, I)).not.toBeNull();
  });

  it("World revised −0.7%: no R — $9mn, but under 1%", () => {
    const first = 1_311_400_000;
    expect(revisionAt(month(first, first * 0.993, 862_000_000), P, I)).toBeNull();
  });

  it("$3mn at YoY +5% revised −10%: R — under $0.5mn, but the YoY turns from up to down", () => {
    const r = revisionAt(month(3_000_000, 2_700_000, 3_000_000 / 1.05), P, I)!;
    expect(r).not.toBeNull();
    expect(r.firstYoY).toBeCloseTo(0.05);
    expect(r.latestYoY!).toBeLessThan(-FLAT_YOY);
  });

  it("the same cell at YoY +40% revised −10%: no R — still up, and under $0.5mn", () => {
    expect(revisionAt(month(3_000_000, 2_700_000, 3_000_000 / 1.4), P, I)).toBeNull();
  });

  it("a move into the flat band is a change of direction too, however small", () => {
    // +1.2% first, +0.8% latest: green to grey on a $50mn month, a $0.2mn change.
    const base = 50_000_000;
    const r = revisionAt(month(base * 1.012, base * 1.008, base), P, I)!;
    expect(r).not.toBeNull();
    expect(revisionText(r)).toBe("Korea Customs revised this −0.4% since its mid-Sep 2026 release: first $50.6mn (−$0.2mn) · YoY at that release +1.2%");
  });

  it("prints a change too small for one decimal with two, and one too small for two in words", () => {
    const r = { first: 50_000_000, latest: 49_980_000, delta: -20_000, pct: -0.0004, firstYoY: null, latestYoY: null, release: "2026-10" };
    expect(revisionText(r)).toBe("Korea Customs revised this −0.04% since its mid-Oct 2026 release: first $50.0mn (−$0.02mn)");
    expect(revisionText({ ...r, latest: 49_999_000, delta: -1_000, pct: -0.00002 })).toBe(
      "Korea Customs revised this by less than 0.01% since its mid-Oct 2026 release: first $50.0mn (a change under $0.01mn)",
    );
  });

  it("never prints a change just over the 1% bar as 1.0%, beside a legend that says more than 1%", () => {
    // −1.04% on $60mn: marked (over 1% and $0.5mn), and printed with the decimal that shows it.
    const r = revisionAt(month(60_000_000, 60_000_000 * (1 - 0.0104), 40_000_000), P, I)!;
    expect(r).not.toBeNull();
    expect(revisionText(r)).toMatch(/^Korea Customs revised this −1\.04% since/);
    const thin = revisionAt(month(60_000_000, 60_000_000 * (1 + 0.01004), 40_000_000), P, I)!;
    expect(revisionText(thin)).toMatch(/^Korea Customs revised this \+1\.004% since/);
    // Clear of the bar: one decimal, as everywhere else on the tab.
    expect(revisionText(revisionAt(month(60_000_000, 60_000_000 * 0.988, 40_000_000), P, I)!)).toMatch(/^Korea Customs revised this −1\.2% since/);
  });

  it("an exact 1% is not more than 1%, though division puts it a hair over", () => {
    expect(50_500_000 / 50_000_000 - 1).toBeGreaterThan(REVISION_FLAG);
    expect(revisionAt(month(50_000_000, 50_500_000, 40_000_000), P, I)).toBeNull();
    expect(revisionAt(month(50_000_000, 49_500_000, 40_000_000), P, I)).toBeNull();
    expect(REVISION_PCT_DIGITS).toBe(4);
  });

  it("never marks a change the readout would print as 1.0000%: every mark over the size bar reads over 1%", () => {
    const first = 60_000_000;
    for (const over of [1e-9, 1e-7, 4e-7, 4.9e-7, 5e-7, 1e-6, 4e-6, 5e-6, 1e-5, 4e-5, 5e-5, 1e-4, 4e-4]) {
      for (const sign of [1, -1]) {
        const r = revisionAt(month(first, first * (1 + sign * (REVISION_FLAG + over)), 40_000_000), P, I);
        if (!r) continue;
        const printed = Number(/revised this [+−]([\d.]+)%/.exec(revisionText(r))![1]);
        expect(printed, `${sign * (REVISION_FLAG + over)}`).toBeGreaterThan(REVISION_FLAG * 100);
      }
    }
    // +1.00004% ($0.6mn): read to four decimals it is 1.0000% — no mark, rather than a mark beside "+1.0000%".
    expect(revisionAt(month(first, first * 1.0100004, 40_000_000), P, I)).toBeNull();
    // +1.0001%: marked, and printed so.
    expect(revisionText(revisionAt(month(first, first * 1.010001, 40_000_000), P, I)!)).toMatch(/^Korea Customs revised this \+1\.0001% since/);
  });

  it("prints both YoYs, told apart, when a turn across the flat band is smaller than one decimal shows", () => {
    // +1.04% (up, green) first, +0.97% (flat, grey) now: one decimal would print +1.0% twice under an R.
    const base = 50_000_000;
    const r = revisionAt(month(base * 1.0104, base * 1.0097, base), P, I)!;
    expect(r).not.toBeNull();
    expect(revisionText(r)).toBe(
      "Korea Customs revised this −0.1% since its mid-Sep 2026 release: first $50.5mn (−$0.04mn) · YoY at that release +1.04%, now +0.97%",
    );
  });

  it("no YoY test where no YoY is shown: a small base, or a definition break", () => {
    // Under the $1mn base, the YoY is not shown, so a turn in it cannot mark.
    expect(revisionAt(month(900_000, 800_000, 880_000), P, I)).toBeNull();
    const broken = { ...month(3_000_000, 2_700_000, 3_000_000 / 1.05), breaks: ["2026-01"] };
    expect(revisionAt(broken, P, I)).toBeNull();
  });

  it("a zero revised to $3mn marks, with no percentage", () => {
    const r = revisionAt(month(0, 3_000_000, 2_000_000), P, I)!;
    expect(r.pct).toBeNull();
    expect(revisionText(r)).toBe("Korea Customs revised this since its mid-Sep 2026 release: first $0.0mn (+$3.0mn) · YoY at that release −100.0%");
  });

  it("names the release the first figure came from: the month's own, or the initial load's", () => {
    expect(EARLIEST_RELEASE_HELD).toBe("2026-09");
    expect(releaseHeld("2024-03")).toBe("2026-09");
    expect(releaseHeld("2026-08")).toBe("2026-09");
    expect(releaseHeld("2026-09")).toBe("2026-10");
  });

  it("states the YoY at the release it names — for a month before Aug 2026 the mid-Sep 2026 one, never its first", () => {
    // Jun 2026 was first released in mid-Jul 2026, before the board read anything; the earliest
    // figure held is the mid-Sep 2026 release's, and so is the YoY on it.
    const p = periodRange("2025-06", "2026-06");
    const value: (number | null)[] = p.map(() => null);
    value[0] = 296_000_000;
    value[12] = 322_900_000;
    const s: CellSeries = { value, kg: value.map((v) => (v == null ? null : v / 20)), first: { 12: 310_400_000 } };
    const r = revisionAt(s, p, 12)!;
    expect(r.release).toBe("2026-09");
    const text = revisionText(r);
    expect(text).toBe("Korea Customs revised this +4.0% since its mid-Sep 2026 release: first $310.4mn (+$12.5mn) · YoY at that release +4.9%");
    expect(text).not.toMatch(/first released/);
    // A month the board read from its own first release names that release.
    const q = periodRange("2025-09", "2026-09");
    const r2 = revisionAt({ ...s, value: [...value] }, q, 12)!;
    expect(r2.release).toBe("2026-10");
    expect(revisionText(r2)).toMatch(/since its mid-Oct 2026 release: .* · YoY at that release \+4\.9%$/);
  });

  it("names a late-read destination's first release, never an earlier one: Australia's months held from mid-Oct 2026", () => {
    expect(releaseHeld("2025-12", "2026-10")).toBe("2026-10");
    expect(releaseHeld("2026-10", "2026-10")).toBe("2026-11");
    // A later release (mid-Nov 2026) revises Australia's Mar 2026 by $2mn: its first figure is the mid-Oct
    // release's, and the readout says so — the destination's series carries the floor, a bloc without it does not.
    const code = COSMETICS_CODES[0];
    const cells = syntheticCells("2025-03", "2026-09").map((c) => (c.partner === "AU" && c.period === "2026-03" && c.hs10 === code ? { ...c, value: c.value + 2_000_000 } : c));
    const p = buildTradePayload({ cells, runs: [], now: new Date("2026-11-20T00:00:00Z"), keyConfigured: true, source: "banked" });
    const i = p.periods.indexOf("2026-03");
    const au = p.bases.all.series.AU.total!;
    expect(au.heldFrom).toBe("2026-10");
    expect(p.bases.all.series.US.total!.heldFrom).toBeUndefined();
    const r = revisionAt(au, p.periods, i)!;
    expect(r.release).toBe("2026-10");
    expect(revisionText(r)).toMatch(/^Korea Customs revised this .* since its mid-Oct 2026 release: /);
    expect(p.devices.partners.AU.heldFrom).toBe("2026-10");
    // Rest of world, World less Australia's revised figure, has no earliest figure for the month to be revised from.
    expect(p.bases.all.series.ROW.total!.first?.[i]).toBeUndefined();
  });
});

describe("the readout", () => {
  it("prints a −1.2% World revision in fixed millions whose figures agree with −1.2%", () => {
    const first = 1_311_400_000;
    const latest = first - 15_700_000;
    const r = revisionAt(month(first, latest, first / 1.52), P, I)!;
    const text = revisionText(r);
    expect(text).toBe("Korea Customs revised this −1.2% since its mid-Sep 2026 release: first $1,311.4mn (−$15.7mn) · YoY at that release +52.0%");
    // The figures it prints agree with the percentage it prints.
    const [f, d] = [...text.matchAll(/\$([\d,.]+)mn/g)].map((m) => Number(m[1].replace(/,/g, "")));
    expect(text).toContain("(−$15.7mn)");
    expect((d / f) * 100).toBeCloseTo(1.2, 1);
    // The old bands would have printed $1.31bn → $1.30bn: −0.8% on the face.
    expect(formatUsd(first)).toBe("$1.31bn");
    expect(formatUsd(latest)).toBe("$1.30bn");
  });

  it("never switches millions to billions, and never prints a zero for a change", () => {
    expect(formatMnFixed(1_311_400_000)).toBe("$1,311.4mn");
    expect(formatMnFixed(-15_700_000, true)).toBe("−$15.7mn");
    expect(formatMnFixed(600_000, true)).toBe("+$0.6mn");
    expect(formatMnFixed(-50_000, true)).toBe("−$0.05mn");
    expect(formatMnFixed(3_000, true)).toBe("+<$0.01mn");
    expect(formatMnFixed(0)).toBe("$0.0mn");
  });
});

describe("a part-read month of a sum", () => {
  it("carries no mark, whatever its first figure and its last complete one", () => {
    const s = { ...month(60_000_000, 50_000_000, 40_000_000), settled: { [I]: 55_000_000 } };
    expect(revisionAt(s, P, I)).toBeNull();
    expect(revisionAt({ ...s, settled: { [I]: null } }, P, I)).toBeNull();
    // The same month, not part-read: marked.
    expect(revisionAt({ ...s, settled: undefined }, P, I)).not.toBeNull();
  });
});

describe("monthly and US dollars only", () => {
  // Twenty-four months; Jan 2026 revised +10% on $20mn.
  const p = periodRange("2025-01", "2026-12");
  const s: CellSeries = { value: p.map(() => 20_000_000), kg: p.map(() => 1_000_000), first: { [p.indexOf("2026-01")]: 18_000_000 } };

  it("marks the month, and no quarter or year holding it", () => {
    expect(viewPoints(s, p, "monthly").find((x) => x.key === "2026-01")!.revised).not.toBeNull();
    expect(viewPoints(s, p, "quarterly").every((x) => x.revised == null)).toBe(true);
    expect(viewPoints(s, p, "annual").every((x) => x.revised == null)).toBe(true);
  });

  it("hides it in $ per kg", () => {
    expect(chartPoints(s, p, "monthly", "usd").find((x) => x.key === "2026-01")!.revised).not.toBeNull();
    expect(chartPoints(s, p, "monthly", "perKg").every((x) => x.revised == null)).toBe(true);
  });
});

// ── Release cycles from the run log ─────────────────────────────────────────
function run(o: Partial<TradeRunRow> & { ranAt: string }): TradeRunRow {
  return {
    status: "ok",
    expectedPeriod: "2026-08",
    newestPeriod: "2026-08",
    requested: 100,
    ok: 100,
    failed: 0,
    failedKeys: [],
    inserted: 100,
    note: null,
    ...o,
  };
}
// 01:10 UTC = 10:10 KST, the cron's hour.
const AUG_OK = run({ ranAt: "2026-09-16T01:10:00Z" });
const SEP_DAY1 = run({ ranAt: "2026-10-15T01:10:00Z", status: "partial", expectedPeriod: "2026-09", newestPeriod: "2026-09", ok: 1400, requested: 4000, inserted: 2100 });

describe("release cycles, from the run log", () => {
  it("has no complete cycle without a run that read everything due", () => {
    expect(releaseCycleState([])).toEqual({ complete: null, pending: null });
    expect(releaseCycleState([run({ ranAt: "2026-09-15T01:10:00Z", status: "partial" })]).complete).toBeNull();
  });

  it("dates a complete cycle by its last complete run's KST day, with nothing pending after it", () => {
    const up = run({ ranAt: "2026-09-17T01:10:00Z", status: "up_to_date", requested: 0, ok: 0, inserted: 0 });
    expect(releaseCycleState([up, AUG_OK])).toEqual({ complete: { month: "2026-08", asOf: "2026-09-17" }, pending: null });
  });

  it("holds the last complete cycle while a newer one is part-read, over the newer one's re-read months", () => {
    const c = releaseCycleState([SEP_DAY1, AUG_OK]);
    expect(c.complete).toEqual({ month: "2026-08", asOf: "2026-09-16" });
    expect(c.pending!.month).toBe("2026-09");
    expect(c.pending!.window).toEqual(periodRange("2025-09", "2026-09"));
    expect(c.pending!.window).toHaveLength(CYCLE_REREAD_MONTHS);
  });

  it("same KST day: a later run stored figures on the day the cycle completed — the day before, when the complete run stored none", () => {
    // 10:10 KST: the cron finds Sep not out yet, so Aug is up to date (nothing stored). 14:00 KST:
    // a manual run finds Sep out and part-reads it. Both are dated 15 Oct; the end of 14 Oct is Aug's state.
    const augUp = run({ ranAt: "2026-10-15T01:10:00Z", status: "up_to_date", expectedPeriod: "2026-09", newestPeriod: "2026-08", requested: 0, ok: 0, inserted: 0 });
    const sepManual = run({ ranAt: "2026-10-15T05:00:00Z", status: "partial", expectedPeriod: "2026-09", newestPeriod: "2026-09", inserted: 2100 });
    const c = releaseCycleState([sepManual, augUp, AUG_OK]);
    expect(c.complete).toEqual({ month: "2026-08", asOf: "2026-10-14" });
    expect(c.pending!.month).toBe("2026-09");
    // A run whose row lands just after midnight may have started the day before: its figures are dated that day.
    const straddle = { ...sepManual, ranAt: "2026-10-15T15:02:00Z" }; // 00:02 KST 16 Oct, started 23:57 KST 15 Oct at the latest
    expect(releaseCycleState([straddle, augUp, AUG_OK]).complete).toEqual({ month: "2026-08", asOf: "2026-10-14" });
    // Started after midnight: its figures are dated the next day, and the complete run's own day stands.
    const nextDay = { ...sepManual, ranAt: "2026-10-15T15:10:00Z" };
    expect(releaseCycleState([nextDay, augUp, AUG_OK]).complete).toEqual({ month: "2026-08", asOf: "2026-10-15" });
  });

  it("same KST day: no day at all when the complete run stored figures that day too — the day's figures cannot be told apart", () => {
    const later = run({ ranAt: "2026-09-16T06:00:00Z", status: "partial", inserted: 40 });
    const c = releaseCycleState([later, AUG_OK]);
    expect(c.complete).toEqual({ month: "2026-08", asOf: null });
    expect(c.pending!.month).toBe("2026-08");
    // The cycle's earlier run stored figures that day: the same.
    const early = run({ ranAt: "2026-10-15T00:30:00Z", status: "partial", expectedPeriod: "2026-09", newestPeriod: "2026-08", inserted: 30 });
    const augUp = run({ ranAt: "2026-10-15T01:10:00Z", status: "up_to_date", expectedPeriod: "2026-09", newestPeriod: "2026-08", requested: 0, ok: 0, inserted: 0 });
    const sepManual = run({ ranAt: "2026-10-15T05:00:00Z", status: "partial", expectedPeriod: "2026-09", newestPeriod: "2026-09", inserted: 2100 });
    expect(releaseCycleState([sepManual, augUp, early, AUG_OK]).complete).toEqual({ month: "2026-08", asOf: null });
  });

  it("an older cycle's run after a newer one's first (the probe fell back for a day) never dates the older cycle's state", () => {
    // 15 Oct part-reads Sep; on 16 Oct the probe answers empty for Sep and the run finishes Aug
    // ("up to date"); 17 Oct part-reads Sep again. Aug's state is the one before 15 Oct.
    const augFallback = run({ ranAt: "2026-10-16T01:10:00Z", status: "up_to_date", expectedPeriod: "2026-09", newestPeriod: "2026-08", requested: 0, ok: 0, inserted: 0 });
    const sepDay3 = run({ ranAt: "2026-10-17T01:10:00Z", status: "partial", expectedPeriod: "2026-09", newestPeriod: "2026-09", inserted: 900 });
    const c = releaseCycleState([sepDay3, augFallback, SEP_DAY1, AUG_OK]);
    expect(c.complete).toEqual({ month: "2026-08", asOf: "2026-09-16" });
    expect(c.pending!.window).toEqual(cycleWindow("2026-09"));
    // Before day 3 too.
    expect(releaseCycleState([augFallback, SEP_DAY1, AUG_OK]).complete).toEqual({ month: "2026-08", asOf: "2026-09-16" });
    // Sep completing later is Sep's own state, the fallback day notwithstanding.
    const sepDone = run({ ranAt: "2026-10-18T01:10:00Z", expectedPeriod: "2026-09", newestPeriod: "2026-09", inserted: 300 });
    expect(releaseCycleState([sepDone, sepDay3, augFallback, SEP_DAY1, AUG_OK])).toEqual({ complete: { month: "2026-09", asOf: "2026-10-18" }, pending: null });
  });

  it("takes a run's longest life from the cron route's maxDuration", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../../../app/api/cron/kbeauty-trade/route.ts"), "utf8");
    expect(src).toMatch(new RegExp(`export const maxDuration = ${RUN_MAX_MS / 1000};`));
  });

  it("heals a failed NEWEST window (the next run re-reads the line in full), never a failed older one", () => {
    const failedNew = run({ ranAt: "2026-10-15T01:10:00Z", status: "partial", expectedPeriod: "2026-09", newestPeriod: "2026-09", failed: 1, failedKeys: ["US:3304991000:2025-10..2026-09 (timeout)"] });
    const failedOld = { ...failedNew, failedKeys: ["US:3304991000:2025-09..2025-09 (timeout)"] };
    const done = run({ ranAt: "2026-10-16T01:10:00Z", expectedPeriod: "2026-09", newestPeriod: "2026-09" });
    expect(releaseCycleState([AUG_OK, failedNew, done]).complete).toEqual({ month: "2026-09", asOf: "2026-10-16" });
    // The older window is never asked for again: the cycle stays incomplete, and Aug's holds.
    const c = releaseCycleState([AUG_OK, failedOld, done]);
    expect(c.complete).toEqual({ month: "2026-08", asOf: "2026-09-16" });
    expect(c.pending!.month).toBe("2026-09");
  });

  it("reads a failed key by its window: outside the cycle's months it does not count; one it cannot read does", () => {
    expect(failedOlderWindow("US:3304991000:2025-09..2025-09 (timeout)", "2026-09")).toBe(true);
    expect(failedOlderWindow("US:3304991000:2025-10..2026-09 (timeout)", "2026-09")).toBe(false);
    expect(failedOlderWindow("BE:3401191090:2010-01..2010-12 (rate_limit)", "2026-09")).toBe(false);
    expect(failedOlderWindow("+12 more", "2026-09")).toBe(true);
    expect(failedOlderWindow(`${WORLD}:3304991000:2025-12..2025-12 (gateway)`, "2026-09")).toBe(true);
  });

  it("ignores a history fill: it names no expected month and speaks for no cycle", () => {
    const fill = run({ ranAt: "2026-10-08T00:13:00Z", expectedPeriod: null, newestPeriod: "2026-08", status: "partial", failedKeys: ["BE:3401191090:2010-01..2010-12 (rate_limit)"] });
    expect(releaseCycleState([fill, AUG_OK])).toEqual({ complete: { month: "2026-08", asOf: "2026-09-16" }, pending: null });
  });

  it("ignores a fill that names the month too (main's fill names it on every row): a fill never speaks for a cycle", () => {
    // Mid-cycle, a manual fill takes the partners' missing Sep cells and says "ok" for Sep.
    const fill = run({
      ranAt: "2026-10-15T05:00:00Z",
      expectedPeriod: "2026-09",
      newestPeriod: "2026-09",
      inserted: 1900,
      note: `${FILL_NOTE} · Sep 2026 cycle: 2040 of 2040 queries ok, 0 failed, 0 left`,
    });
    expect(isFillRun(fill)).toBe(true);
    expect(isFillRun(SEP_DAY1)).toBe(false);
    expect(isFillRun(run({ ranAt: "2026-10-15T01:10:00Z", note: "Sep 2026 cycle: 1400 of 4080 queries ok" }))).toBe(false);
    const c = releaseCycleState([fill, SEP_DAY1, AUG_OK]);
    expect(c.complete).toEqual({ month: "2026-08", asOf: "2026-09-16" });
    expect(c.pending!.month).toBe("2026-09");
    // Only the backfill script writes that note.
    const script = fs.readFileSync(path.resolve(__dirname, "../../../scripts/backfill-kb-trade.mjs"), "utf8");
    expect(script).toContain(`label: "${FILL_NOTE}"`);
    expect(fs.readFileSync(path.resolve(__dirname, "../../../app/api/cron/kbeauty-trade/route.ts"), "utf8")).not.toMatch(/label:/);
  });
});

// ── The fold, on the synthetic fixture ──────────────────────────────────────
const NOW = new Date("2026-10-15T03:00:00Z");

describe("the synthetic fixture's revisions", () => {
  const through: Period = "2026-08";
  const payload = buildTradePayload({ cells: syntheticTradeCells({ through }), runs: syntheticRuns(through), now: NOW, keyConfigured: false, source: "fixture" });
  const at = payload.periods.indexOf(addMonths(through, -SYNTHETIC_REVISION.monthsBack));
  const rev = (key: keyof TradePayload["bases"]["all"]["series"], bucket: string) => revisionAt(payload.bases.all.series[key][bucket as "total"]!, payload.periods, at);

  it("keeps its 4% US-skincare revision, marked on US skincare and the US total", () => {
    expect(rev("US", "skincare")!.pct).toBeCloseTo(1 / SYNTHETIC_REVISION.factor - 1);
    expect(rev("US", "total")).not.toBeNull();
    // Jun 2026, before Aug 2026: the readout names the mid-Sep 2026 release and the YoY at it
    // (+4.0% on the bucket: one of its lines was revised 4.2%).
    expect(payload.periods[at]).toBe("2026-06");
    const pt = chartPoints(payload.bases.all.series.US.skincare!, payload.periods, "monthly", "usd").find((x) => x.key === "2026-06")!;
    expect(revisionText(pt.revised!)).toMatch(/^Korea Customs revised this \+4\.0% since its mid-Sep 2026 release: first \$[\d,.]+mn \(\+\$[\d.]+mn\) · YoY at that release [+−][\d.]+%$/);
  });

  it("does not mark Taiwan's small sheet-mask revision: −20%, but under $0.5mn", () => {
    const s = payload.bases.all.series.TW.sheet_masks!;
    expect(s.first![at] / s.value[at]!).toBeCloseTo(SYNTHETIC_SMALL_REVISION.factor, 3);
    expect(Math.abs(s.value[at]! - s.first![at])).toBeLessThan(REVISION_MIN_USD);
    expect(revisionAt(s, payload.periods, at)).toBeNull();
  });

  it("carries both revisions in World, so Rest of world is unrevised; World's total moves under 1%", () => {
    expect(payload.bases.all.series.ROW.total!.first?.[at]).toBeUndefined();
    expect(rev("ROW", "total")).toBeNull();
    expect(payload.bases.all.series.WORLD.total!.first![at]).toBeLessThan(payload.bases.all.series.WORLD.total!.value[at]!);
    expect(rev("WORLD", "total")).toBeNull();
  });
});

/**
 * The cycles below are simulated a year after Australia's first release (mid-Oct
 * 2026), on the same days: Rest of world carries no R in the months that release
 * re-read (REVISION_SCOPE, `restOfWorldSeries`), so a sum's gating cannot be
 * shown on the Sep 2026 cycle.
 */
const NOW_27 = new Date("2027-10-15T03:00:00Z");
const AUG27_OK = run({ ranAt: "2027-09-16T01:10:00Z", expectedPeriod: "2027-08", newestPeriod: "2027-08" });
const SEP27_DAY1 = run({ ...SEP_DAY1, ranAt: "2027-10-15T01:10:00Z", expectedPeriod: "2027-09", newestPeriod: "2027-09" });

/**
 * Day 1 of the Sep 2027 cycle, simulated on the fixture (through Sep 2027).
 * Aug's cycle completed on 16 Sep, and in it Korea Customs revised Germany's
 * Apr skincare line up 100% (World with it). On 15 Oct World was re-read — Sep is
 * new, and May's skincare line revised +5% — and no named partner yet. Every
 * figure of the re-read months is a vintage dated by the day it was read.
 */
const AUG_DAY = "2027-09-16";
const SEP_DAY = "2027-10-15";
/** `augWorld`: months whose World skincare line Korea Customs also revised +20% in Aug's cycle, the partners not (Rest of world with it). */
function day1(o: { augWorld?: Period[] } = {}) {
  const base = syntheticTradeCells({ through: "2027-09" });
  const window = cycleWindow("2027-09");
  const key = (c: { partner: string; hs10: string; period: Period }) => `${c.partner}|${c.hs10}|${c.period}`;
  // Aug's cycle: Germany's Apr skincare doubled, and World by the same dollars.
  const de = base.find((c) => c.partner === "DE" && c.hs10 === "3304991000" && c.period === "2027-04")!;
  const deDelta = de.value; // doubled: a few % of the bloc
  const augEdits = new Map([
    [key(de), deDelta],
    [key({ partner: WORLD, hs10: "3304991000", period: "2027-04" }), deDelta],
  ]);
  for (const period of o.augWorld ?? []) {
    const w = base.find((c) => c.partner === WORLD && c.hs10 === "3304991000" && c.period === period)!;
    augEdits.set(key(w), Math.round(w.value * 0.2));
  }
  // Sep's day 1: World's May skincare +5%.
  const w5 = base.find((c) => c.partner === WORLD && c.hs10 === "3304991000" && c.period === "2027-05")!;
  const sepEdits = new Map([[key(w5), Math.round(w5.value * 0.05)]]);

  const cells: TradeCell[] = [];
  const vintages: TradeVintage[] = [];
  const vintage = (c: TradeCell, value: number, firstSeen: string) => vintages.push({ partner: c.partner, hs10: c.hs10, period: c.period, value, qty: c.qty, firstSeen });
  for (const c of base) {
    if (c.period === "2027-09" && c.partner !== WORLD) continue; // partners not read yet
    const k = key(c);
    const aug = augEdits.get(k) ?? 0;
    const sep = sepEdits.get(k) ?? 0;
    const latest = c.value + aug + sep;
    const n = c.vintages + (aug ? 1 : 0) + (sep ? 1 : 0);
    cells.push({ ...c, value: latest, vintages: n });
    if (!window.includes(c.period)) continue;
    if (c.period === "2027-09") {
      vintage(c, latest, SEP_DAY);
      continue;
    }
    // The fixture's own revisions (US skincare, Taiwan's sheet masks) landed in Aug's cycle.
    if (c.first !== c.value) vintage(c, c.first, "2027-08-14");
    vintage(c, c.value, c.first !== c.value ? AUG_DAY : "2027-08-14");
    if (aug) vintage(c, c.value + aug, AUG_DAY);
    if (sep) vintage(c, latest, SEP_DAY);
  }
  return { cells, vintages };
}

describe("cycle gating: a sum takes R only from a complete cycle", () => {
  const { cells, vintages } = day1();
  const runs = [SEP27_DAY1, AUG27_OK];
  const state = releaseCycleState(runs);
  const gated = buildTradePayload({ cells, runs, now: NOW_27, keyConfigured: true, source: "banked", settledCells: cellsAsOf(vintages, state.complete!.asOf!) });
  type Key = "WORLD" | "ROW" | "US" | "EU27";
  const r = (p: TradePayload, key: Key, month: Period, bucket: "total" | "skincare" = "total") => revisionAt(p.bases.all.series[key][bucket]!, p.periods, p.periods.indexOf(month));

  it("reads the last complete cycle off the run log, and stays on the board month the partners were read for", () => {
    expect(state.complete).toEqual({ month: "2027-08", asOf: AUG_DAY });
    expect(gated.periods.at(-1)).toBe("2027-08");
  });

  it("marks World at once — a single destination takes R once re-read", () => {
    expect(r(gated, "WORLD", "2027-05", "skincare")!.pct!).toBeGreaterThan(0.04);
    expect(r(gated, "WORLD", "2027-05")).not.toBeNull();
  });

  it("day 1 (World re-read, the US not yet): no R on Rest of world, which would absorb World's revision", () => {
    expect(isSumOfDestinations("ROW")).toBe(true);
    expect(r(gated, "ROW", "2027-05")).toBeNull();
    expect(r(gated, "ROW", "2027-05", "skincare")).toBeNull();
    // The figure drawn is still the latest; only the mark waits.
    const row = gated.bases.all.series.ROW.total!;
    const i = gated.periods.indexOf("2027-05");
    expect(row.value[i]).toBeGreaterThan(row.settled![i]!);
  });

  it("the same cells read as a COMPLETE cycle would mark it — the gate is what holds it", () => {
    const done = run({ ranAt: "2027-10-16T01:10:00Z", expectedPeriod: "2027-09", newestPeriod: "2027-09" });
    const p = buildTradePayload({ cells, runs: [done, SEP27_DAY1, AUG27_OK], now: NOW_27, keyConfigured: true, source: "banked" });
    expect(r(p, "ROW", "2027-05")).not.toBeNull();
  });

  it("keeps the last complete cycle's marks meanwhile: EU-27's Apr (Germany's revision) and the US's Jul", () => {
    expect(isSumOfDestinations("EU27")).toBe(true);
    expect(isSumOfDestinations("US")).toBe(false);
    expect(r(gated, "EU27", "2027-04")).not.toBeNull();
    expect(r(gated, "EU27", "2027-04")!.latest).toBe(gated.bases.all.series.EU27.total!.value[gated.periods.indexOf("2027-04")]);
    expect(r(gated, "US", "2027-07", "skincare")).not.toBeNull();
    // Rest of world was not revised in Aug's cycle (World moved with Germany), so it has nothing to keep.
    expect(r(gated, "ROW", "2027-04")).toBeNull();
  });

  it("no R on a sum's month the part-read cycle has moved, though the last complete cycle marked it; a month it left alone keeps its mark", () => {
    // Aug's cycle revised World's Mar and May skincare +20%, so Rest of world carries R at both
    // as of 16 Sep. On 15 Oct World's May moved again (+5%), Mar did not.
    const d = day1({ augWorld: ["2027-03", "2027-05"] });
    const asOfAug = buildTradePayload({ cells: d.cells, runs, now: NOW_27, keyConfigured: true, source: "banked", settledCells: cellsAsOf(d.vintages, AUG_DAY) });
    const row = asOfAug.bases.all.series.ROW.total!;
    const [mar, may] = [asOfAug.periods.indexOf("2027-03"), asOfAug.periods.indexOf("2027-05")];
    // May: the bar is the half-read sum; the last complete cycle's mark is not set on it.
    expect(row.settled![may]).not.toBe(row.value[may]);
    expect(r(asOfAug, "ROW", "2027-05")).toBeNull();
    // Mar: unchanged since Aug's cycle, so its mark stands — on the figure drawn.
    expect(row.settled?.[mar]).toBeUndefined();
    const m = r(asOfAug, "ROW", "2027-03")!;
    expect(m).not.toBeNull();
    expect(m.latest).toBe(row.value[mar]);
    // Once the cycle completes, May is marked again — on the figure drawn.
    const done = run({ ranAt: "2027-10-16T01:10:00Z", expectedPeriod: "2027-09", newestPeriod: "2027-09" });
    const after = buildTradePayload({ cells: d.cells, runs: [done, ...runs], now: NOW_27, keyConfigured: true, source: "banked" });
    expect(r(after, "ROW", "2027-05")!.latest).toBe(after.bases.all.series.ROW.total!.value[may]);
  });

  it("a run that stored figures but wrote no row: a World month newer than the complete cycle holds the sums' marks in its months", () => {
    // Day 1's figures are in the store, but its run row is not (stopped at the time limit).
    const p = buildTradePayload({ cells, runs: [AUG27_OK], now: NOW_27, keyConfigured: true, source: "banked" });
    expect(releaseCycleState([AUG27_OK]).pending).toBeNull();
    expect(r(p, "ROW", "2027-05")).toBeNull();
    expect(r(p, "ROW", "2027-05", "skincare")).toBeNull();
    expect(r(p, "EU27", "2027-04")).toBeNull();
    // World and the single destinations are Korea Customs' own figures.
    expect(r(p, "WORLD", "2027-05")).not.toBeNull();
    expect(r(p, "US", "2027-07", "skincare")).not.toBeNull();
    // With World no newer than the complete cycle, nothing is held.
    const aug = syntheticTradeCells({ through: "2027-08" }).map((c) =>
      c.partner === WORLD && c.hs10 === "3304991000" && c.period === "2027-04" ? { ...c, first: Math.round(c.value / 1.05), vintages: 2 } : c,
    );
    expect(r(buildTradePayload({ cells: aug, runs: [AUG27_OK], now: NOW_27, keyConfigured: true, source: "banked" }), "ROW", "2027-04")).not.toBeNull();
  });

  it("no R on a sum in the part-read months when their vintages could not be read", () => {
    const p = buildTradePayload({ cells, runs, now: NOW_27, keyConfigured: true, source: "banked", settledCells: null });
    expect(r(p, "ROW", "2027-05")).toBeNull();
    expect(r(p, "EU27", "2027-04")).toBeNull();
    expect(r(p, "WORLD", "2027-05")).not.toBeNull();
  });

  it("no R on any sum before any cycle is complete", () => {
    const fx = syntheticTradeCells({ through: "2027-08" });
    // Rest of world revised: World's skincare revised, the partners not.
    const cells2 = fx.map((c) => (c.partner === WORLD && c.hs10 === "3304991000" && c.period === "2027-04" ? { ...c, first: Math.round(c.value / 1.05), vintages: 2 } : c));
    const none = buildTradePayload({ cells: cells2, runs: [], now: NOW_27, keyConfigured: true, source: "banked" });
    expect(r(none, "ROW", "2027-04")).toBeNull();
    expect(r(none, "WORLD", "2027-04")).not.toBeNull();
    const complete = buildTradePayload({ cells: cells2, runs: [AUG27_OK], now: NOW_27, keyConfigured: true, source: "banked" });
    expect(r(complete, "ROW", "2027-04")).not.toBeNull();
  });

  it("applies to the device line the same way", () => {
    const dev = DEVICE_LINE.hs10;
    const hit = (c: TradeCell) => c.partner === WORLD && c.hs10 === dev && c.period === "2027-05";
    const devCells = cells.map((c) => (hit(c) ? { ...c, value: Math.round(c.value * 1.2), vintages: c.vintages + 1 } : c));
    const devVintages = [...vintages, ...devCells.filter(hit).map((c) => ({ partner: c.partner, hs10: c.hs10, period: c.period, value: c.value, qty: c.qty, firstSeen: SEP_DAY }))];
    const p = buildTradePayload({ cells: devCells, runs, now: NOW_27, keyConfigured: true, source: "banked", settledCells: cellsAsOf(devVintages, AUG_DAY) });
    const k = p.periods.indexOf("2027-05");
    const world = p.devices.series.WORLD;
    expect(revisionAt(world, p.periods, k)!.pct).toBeCloseTo(0.2, 3);
    expect(chartPoints(world, p.periods, "monthly", "usd").find((x) => x.key === "2027-05")!.revised).not.toBeNull();
    expect(chartPoints(world, p.periods, "monthly", "perKg").every((x) => x.revised == null)).toBe(true);
    expect(chartPoints(world, p.periods, "quarterly", "usd").every((x) => x.revised == null)).toBe(true);
    expect(revisionAt(p.devices.series.ROW, p.periods, k)).toBeNull();
    // The panel's ranking reads each named country on its own: single destinations.
    expect(Object.keys(p.devices.partners)).toEqual(NAMED_PARTNERS);
  });
});

describe("cycle gating: the day the last complete cycle is rebuilt as of", () => {
  const r = (p: TradePayload, key: "ROW" | "WORLD", month: Period, bucket: "total" | "skincare" = "total") =>
    revisionAt(p.bases.all.series[key][bucket]!, p.periods, p.periods.indexOf(month));
  /** What the trade route builds from these runs: the sums' figures rebuilt as of the complete cycle's `asOf`. */
  const asTheRouteReads = (d: ReturnType<typeof day1>, runs: TradeRunRow[]) => {
    const c = releaseCycleState(runs);
    const settledCells = c.complete?.asOf && c.pending ? cellsAsOf(d.vintages, c.complete.asOf) : null;
    return buildTradePayload({ cells: d.cells, runs, now: NOW_27, keyConfigured: true, source: "banked", settledCells });
  };
  // Aug's cycle revised World's Mar skincare (+20%), so Rest of world carries R there as of
  // 16 Sep; on 15 Oct World's May skincare moved +5% (day1), the partners not yet re-read.
  const d = day1({ augWorld: ["2027-03"] });
  /** Rebuilt as of 15 Oct, the day that holds the part-read: Rest of world's May matches its bar, and takes a false R. */
  const falseR = () => {
    const p = buildTradePayload({ cells: d.cells, runs: [SEP27_DAY1, AUG27_OK], now: NOW_27, keyConfigured: true, source: "banked", settledCells: cellsAsOf(d.vintages, SEP_DAY) });
    return r(p, "ROW", "2027-05", "skincare");
  };

  it("same KST day: the cron's up-to-date run for Aug at 10:10, a manual Sep part-read at 14:00 — Rest of world's May takes no R, Mar keeps Aug's", () => {
    expect(falseR()).not.toBeNull();
    const augUp = run({ ranAt: "2027-10-15T01:10:00Z", status: "up_to_date", expectedPeriod: "2027-09", newestPeriod: "2027-08", requested: 0, ok: 0, inserted: 0 });
    const sepManual = run({ ranAt: "2027-10-15T05:00:00Z", status: "partial", expectedPeriod: "2027-09", newestPeriod: "2027-09", inserted: 2100 });
    const p = asTheRouteReads(d, [sepManual, augUp, AUG27_OK]);
    expect(r(p, "ROW", "2027-05", "skincare")).toBeNull();
    expect(r(p, "ROW", "2027-05")).toBeNull();
    expect(r(p, "ROW", "2027-03")).not.toBeNull();
    expect(r(p, "WORLD", "2027-05", "skincare")).not.toBeNull();
  });

  it("same KST day, the complete run having stored figures too: no R on the sums in the part-read months at all", () => {
    const augDone = run({ ranAt: "2027-10-15T01:10:00Z", expectedPeriod: "2027-09", newestPeriod: "2027-08", inserted: 30 });
    const sepManual = run({ ranAt: "2027-10-15T05:00:00Z", status: "partial", expectedPeriod: "2027-09", newestPeriod: "2027-09", inserted: 2100 });
    const p = asTheRouteReads(d, [sepManual, augDone, AUG27_OK]);
    expect(r(p, "ROW", "2027-05", "skincare")).toBeNull();
    expect(r(p, "ROW", "2027-03")).toBeNull();
    expect(r(p, "WORLD", "2027-05", "skincare")).not.toBeNull();
  });

  it("a fallback day between two Sep part-reads: Rest of world's May takes no R from day 1's part-read, Mar keeps Aug's", () => {
    const augFallback = run({ ranAt: "2027-10-16T01:10:00Z", status: "up_to_date", expectedPeriod: "2027-09", newestPeriod: "2027-08", requested: 0, ok: 0, inserted: 0 });
    const sepDay3 = run({ ranAt: "2027-10-17T01:10:00Z", status: "partial", expectedPeriod: "2027-09", newestPeriod: "2027-09", inserted: 900 });
    for (const runs of [[augFallback, SEP27_DAY1, AUG27_OK], [sepDay3, augFallback, SEP27_DAY1, AUG27_OK]]) {
      const p = asTheRouteReads(d, runs);
      expect(r(p, "ROW", "2027-05", "skincare")).toBeNull();
      expect(r(p, "ROW", "2027-05")).toBeNull();
      expect(r(p, "ROW", "2027-03")).not.toBeNull();
    }
  });
});

describe("the feed line's breakdown", () => {
  const cells: TradeCell[] = [
    { partner: "US", hs10: "3304991000", period: "2026-09", value: 5, qty: 1, first: 5, vintages: 1 },
    { partner: "US", hs10: "3304991000", period: "2026-07", value: 6, qty: 1, first: 5, vintages: 2 },
    { partner: "US", hs10: "3304999000", period: "2026-03", value: 4, qty: 1, first: 4, vintages: 1 },
  ];
  const rows: TradeVintage[] = cells.map((c) => ({ partner: c.partner, hs10: c.hs10, period: c.period, value: c.value, qty: c.qty, firstSeen: "2026-10-15" }));

  it("splits what the run stored into the new month, changes on re-read and first reads of an earlier month", () => {
    expect(storedByKind({ ...SEP_DAY1, inserted: 3 }, rows, cells)).toEqual({ total: 3, newMonth: 1, changed: 1, earlier: 1 });
  });

  it("gives no breakdown when the kinds do not add up to the run's own count", () => {
    expect(storedByKind({ ...SEP_DAY1, inserted: 5 }, rows, cells)).toBeNull();
  });

  it("reaches the payload", () => {
    const p = buildTradePayload({ cells, runs: [{ ...SEP_DAY1, inserted: 3 }], now: NOW, keyConfigured: true, source: "banked", storedRows: rows });
    expect(p.lastRunStored).toEqual({ total: 3, newMonth: 1, changed: 1, earlier: 1 });
  });
});
