import { describe, expect, it } from "vitest";
import { companiesEntries, nowcastMarks, quarterBeforeLetters, readingLetters } from "../companyEntries";
import { nowcastCell } from "../companiesView";
import { COMPANY_DRIVERS } from "../companyDrivers";
import { COMPANY_HISTORIES } from "../companyHistory";
import { buildCompaniesPayload, marketContext, spanKey, type CompaniesPayload } from "../companyFold";
import { quarterMethodLine } from "../overviewText";
import { MARK_SPLIT, RESIDUAL_ENTRIES } from "../tradeNotes";
import { periodRange } from "../tradePeriods";
import { WORLD } from "../tradeRegions";
import type { FxAverage } from "../fx";
import type { TradeCell } from "../tradeTypes";
import { fxAt, syntheticCells } from "./companyFixtures";

/**
 * Companies' market readings that hold the Aug 2026 entry inside Rest of world
 * (tradeNotes.RESIDUAL_ENTRIES, c): the quarter not yet filed is lettered
 * where one of its lines reads World or Rest of world in a category holding
 * 3304991000 or 3304999000 — the figures as without the letter.
 */

const C = RESIDUAL_ENTRIES[0];
const REGISTERS = new Map(COMPANY_HISTORIES.map((r) => [r.companyId, r.events] as const));
const GROWTH = { region: { US: 1.3, EU27: 1.2, JP: 1.1, CN: 0.9, ASEAN: 1.15, UK: 1.6, ME: 1.2, RUCA: 1.1, HK: 1.05, TW: 1.1, ROW: 1.25 } };

/** World's 3304991000 in Aug 2026 with `extra` dollars at `kg` kilograms more — inside Rest of world. */
function cellsWith(extra: number, kg: number): TradeCell[] {
  return syntheticCells("2025-01", "2026-08", GROWTH).map((c) =>
    c.partner === WORLD && c.period === C.period && c.hs10 === "3304991000" ? { ...c, value: c.value + extra, qty: c.qty + kg, first: c.first + extra } : c,
  );
}

function payloadOn(cells: TradeCell[]): CompaniesPayload {
  const fx = new Map<string, FxAverage>();
  for (const d of COMPANY_DRIVERS) for (const sp of [d.current, d.prior]) fx.set(spanKey(sp), fxAt(1400, sp));
  return buildCompaniesPayload({
    now: new Date("2026-10-06T12:00:00Z"),
    drivers: COMPANY_DRIVERS,
    exports: { ctx: marketContext(cells), source: "banked", banner: null, state: "current", message: "current", behind: false, readFailed: false },
    fx,
    prices: { result: null, failed: [] },
    registers: REGISTERS,
  });
}

const P = payloadOn(cellsWith(20_000_000, 50_000));
const RESTATED = payloadOn(cellsWith(1_000_000, 100_000));
const strip = (s: string) => s.replace(new RegExp(MARK_SPLIT.source, "g"), "");

describe("the companies payload carries the entries its market context's cells still carry", () => {
  it("c while the stored month carries it; none once restated", () => {
    expect(P.entries.map((e) => e.letter)).toEqual(["c"]);
    expect(RESTATED.entries).toEqual([]);
  });
});

describe("the quarter not yet filed is lettered where a line reads World or Rest of world in a category holding the lines", () => {
  const holds = (regions: string[], buckets: string[]) => regions.some((k) => k === "WORLD" || k === "ROW") && buckets.some((b) => b === "skincare" || b === "functional");

  it("each line by its regions, categories and months; the figure by its lines", () => {
    let lettered = 0;
    let bare = 0;
    for (const e of P.companies) {
      const n = e.nowcast;
      if (!n || !n.lines.length) continue;
      expect(n.monthsIn, e.companyId).toEqual(["2026-07", "2026-08"]);
      const buckets = e.record.categories.groups.filter((g) => g.compared && g.buckets.length).flatMap((g) => g.buckets);
      const m = nowcastMarks(e, P.entries);
      for (const l of n.lines) {
        const want = holds(l.regions.map((r) => r.key), buckets) ? ["c"] : [];
        expect(m?.lines[l.id] ?? [], `${e.companyId} ${l.id}`).toEqual(want);
      }
      const any = n.lines.some((l) => holds(l.regions.map((r) => r.key), buckets));
      expect(m?.value ?? [], e.companyId).toEqual(any ? ["c"] : []);
      if (any) lettered++;
      else bare++;
    }
    // The World-only ODMs and the names with a Rest of world line are lettered; a name reading named destinations only is not.
    expect(lettered).toBeGreaterThan(4);
    expect(bare).toBeGreaterThan(0);
    for (const id of ["cosmax", "kolmar-korea", "cnc-intl", "genic", "apr", "vt", "dalba-global"]) expect(nowcastMarks(P.companies.find((e) => e.companyId === id)!, P.entries)?.value, id).toEqual(["c"]);
  });

  it("goes with the entry: restated, nothing is lettered and nothing listed", () => {
    for (const e of RESTATED.companies) expect(nowcastMarks(e, RESTATED.entries), e.companyId).toBeNull();
    expect(companiesEntries(RESTATED.companies, RESTATED.entries)).toEqual([]);
    expect(companiesEntries(P.companies, P.entries).map((e) => e.letter)).toEqual(["c"]);
    // A payload cached before the field existed.
    expect(nowcastMarks(P.companies[0], undefined)).toBeNull();
  });

  it("reads the months and the same months a year earlier, and only a category holding a line", () => {
    const cats = { groups: [{ id: "x", label: "x", buckets: ["skincare" as const], compared: true }], rationale: "t" };
    const makeup = { groups: [{ id: "x", label: "x", buckets: ["makeup" as const], compared: true }], rationale: "t" };
    expect(readingLetters(P.entries, ["WORLD"], cats, ["2026-08"])).toEqual(["c"]);
    expect(readingLetters(P.entries, ["ROW"], cats, ["2027-08"])).toEqual(["c"]);
    expect(readingLetters(P.entries, ["WORLD"], cats, ["2026-07"])).toEqual([]);
    expect(readingLetters(P.entries, ["US", "JP"], cats, ["2026-08"])).toEqual([]);
    expect(readingLetters(P.entries, ["WORLD"], makeup, ["2026-08"])).toEqual([]);
  });

  it("changes no figure: the method line reads as without its letters", () => {
    for (const e of P.companies) {
      const a = nowcastCell(e.nowcast);
      if (a) expect(a.value).toBe(e.nowcast!.marketGrowth);
    }
    const line = quarterMethodLine(P);
    expect(line).toMatch(/APR Corp [+−]\d+\.\d%\[c\] → [+−]\d+\.\d%\[c\]/);
    expect(strip(line)).toBe(quarterMethodLine({ ...P, entries: [] }));
    const apr = P.companies.find((e) => e.companyId === "apr")!;
    expect(quarterBeforeLetters(apr.record, "2026-Q3", "2026-08", P.entries)).toEqual(["c"]);
  });
});

describe("no filed comparison holds the entry yet", () => {
  // Today only the quarter not yet filed reaches Aug 2026. A record moved to 3Q26 (or a later period whose base
  // holds Aug 2026) brings the entry into the filed comparison — its market growth, outgrowth, lines and the
  // Overview's filed lines — which must then be lettered by companyEntries.readingLetters before it ships.
  it("on every record's filed and base period", () => {
    for (const d of COMPANY_DRIVERS) {
      for (const span of [d.current, d.prior]) {
        const months = periodRange(span.from, span.to);
        for (const e of RESIDUAL_ENTRIES) expect(months.includes(e.period), `${d.companyId} ${span.label} holds ${e.letter} (${e.period}): letter the filed comparison`).toBe(false);
      }
    }
  });
});
