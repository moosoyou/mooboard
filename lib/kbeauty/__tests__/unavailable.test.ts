import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { companiesRead } from "../overview";
import { companiesText } from "../overviewText";
import {
  CLOSES_UNAVAILABLE,
  COMPANIES_UNAVAILABLE,
  EXPORTS_UNAVAILABLE,
  FX_UNAVAILABLE,
  HISTORY_UNAVAILABLE,
  LADDERS_UNAVAILABLE,
  closesLoaded,
  companiesLoaded,
  exportsLoaded,
  historyCardUnavailable,
  historyLoaded,
  laddersLoaded,
  tileSlot,
} from "../unavailable";
import { companiesPayload } from "./overviewFixtures";

/**
 * A failed load is not incomplete data. With a feed blanked, the Overview
 * slot for that feed keeps its place and prints the tab's own neutral line;
 * a feed that loaded with nothing complete leaves its slot out. Each feed is
 * blanked in turn — as an error, and as a load that came back empty.
 */

const settled = <T,>(data: T | undefined, isError = false) => ({ isPending: false, isError, data });

const FEEDS = [
  { name: "Exports", loaded: exportsLoaded, line: EXPORTS_UNAVAILABLE, empty: { periods: [] }, full: { periods: ["2026-08"] } },
  { name: "Shelf", loaded: historyLoaded, line: HISTORY_UNAVAILABLE, empty: { window: { dates: [] } }, full: { window: { dates: ["2026-10-05"] } } },
  { name: "Brands", loaded: laddersLoaded, line: LADDERS_UNAVAILABLE, empty: { latest: {} }, full: { latest: { US: {} } } },
  { name: "Stocks", loaded: closesLoaded, line: CLOSES_UNAVAILABLE, empty: { lines: [] }, full: { lines: [{ id: "all" }] } },
] as const;

describe("Overview slots: a feed that did not load is named, never silently dropped", () => {
  for (const f of FEEDS) {
    it(`${f.name}: an errored query prints the tab's line; an empty load too; loaded but incomplete is left out`, () => {
      const loaded = f.loaded as (d: unknown) => string | null;
      expect(tileSlot({ isPending: true, isError: false }, loaded, false, f.line)).toEqual({ state: "pending" });
      expect(tileSlot(settled(undefined, true), loaded, false, f.line)).toEqual({ state: "failed", line: f.line });
      // A load that returned nothing at all is the tab's "could not be loaded" too.
      expect(tileSlot(settled(f.empty), loaded, false, f.line)).toEqual({ state: "failed", line: f.line });
      // Loaded, nothing complete: no tile, no shell.
      expect(tileSlot(settled(f.full), loaded, false, f.line)).toEqual({ state: "omitted" });
      expect(tileSlot(settled(f.full), loaded, true, f.line)).toEqual({ state: "shown" });
    });
  }

  it("Companies: a failed route says the view is unavailable; exports that did not load say so — not 'incomplete'", () => {
    expect(tileSlot(settled(undefined, true), companiesLoaded, false, COMPANIES_UNAVAILABLE)).toEqual({ state: "failed", line: COMPANIES_UNAVAILABLE });
    // The route answered, but the export store was not read: no company can be compared.
    const noExports = companiesPayload({ noExports: true });
    expect(companiesText(companiesRead(noExports))).toBeNull();
    expect(tileSlot(settled(noExports), companiesLoaded, false, COMPANIES_UNAVAILABLE)).toEqual({ state: "failed", line: EXPORTS_UNAVAILABLE });
    // Exports loaded: the tile reads.
    const ok = companiesPayload();
    expect(tileSlot(settled(ok), companiesLoaded, !!companiesText(companiesRead(ok)), COMPANIES_UNAVAILABLE)).toEqual({ state: "shown" });
    // Exports loaded but USD/KRW not: nothing complete to compare — left out, as incomplete data is.
    const noFx = companiesPayload({ fxRate: null });
    expect(tileSlot(settled(noFx), companiesLoaded, !!companiesText(companiesRead(noFx)), COMPANIES_UNAVAILABLE).state).not.toBe("failed");
  });

  it("every line is neutral words: no 'withheld', no amber, no error text", () => {
    for (const l of [EXPORTS_UNAVAILABLE, HISTORY_UNAVAILABLE, LADDERS_UNAVAILABLE, CLOSES_UNAVAILABLE, COMPANIES_UNAVAILABLE, FX_UNAVAILABLE]) {
      expect(l).toMatch(/^[A-Z].*\.$/);
      expect(l).not.toMatch(/withheld|partial|error|failed|amber/i);
    }
  });
});

describe("the 10-year card when no line can be drawn", () => {
  it("names the feed that did not load — exports first, then USD/KRW — and nothing otherwise", () => {
    expect(historyCardUnavailable({ exports: { latestBanked: null }, fx: { periods: 40, withheld: 0 } })).toBe(EXPORTS_UNAVAILABLE);
    expect(historyCardUnavailable({ exports: { latestBanked: null }, fx: { periods: 40, withheld: 40 } })).toBe(EXPORTS_UNAVAILABLE);
    expect(historyCardUnavailable({ exports: { latestBanked: "2026-08" }, fx: { periods: 40, withheld: 40 } })).toBe(FX_UNAVAILABLE);
    expect(historyCardUnavailable({ exports: { latestBanked: "2026-08" }, fx: { periods: 40, withheld: 3 } })).toBeNull();
    expect(historyCardUnavailable({ exports: { latestBanked: "2026-08" }, fx: { periods: 0, withheld: 0 } })).toBeNull();
  });
});

describe("the same words on the tab and in its Overview slot", () => {
  const DIR = path.join(__dirname, "../../../components/kbeauty");
  const src = (f: string) => fs.readFileSync(path.join(DIR, f), "utf8");

  it("each tab takes its line from lib/kbeauty/unavailable — no second copy of the words", () => {
    for (const [f, name] of [
      ["ExportsPanel.tsx", "EXPORTS_UNAVAILABLE"],
      ["ShelfPanel.tsx", "LADDERS_UNAVAILABLE"],
      ["ShelfHistoryPanel.tsx", "HISTORY_UNAVAILABLE"],
      ["CompaniesPanel.tsx", "COMPANIES_UNAVAILABLE"],
    ] as const) {
      expect(src(f), f).toMatch(new RegExp(`import \\{ ${name} \\} from "@/lib/kbeauty/unavailable"`));
      expect(src(f), f).not.toMatch(/could not be loaded\.|not available right now\./);
    }
  });

  it("the Overview decides every tile and the cross-check through tileSlot, and the 10-year card prints its line", () => {
    const ov = src("OverviewPanel.tsx");
    for (const t of ["companies", "exports", "shelf", "brands", "stocks"]) {
      expect(ov).toMatch(new RegExp(`${t}: tileSlot\\(`));
      expect(ov).toMatch(new RegExp(`slot\\.${t}\\.state !== "omitted"`));
      expect(ov).toMatch(new RegExp(`slot\\.${t}\\.state === "failed" \\? \\(\\s*<Unavailable slot=\\{slot\\.${t}\\} />`));
    }
    expect(ov).toMatch(/failed=\{crossFailed\}/);
    const card = src("CompanyHistoryView.tsx");
    expect(card).toMatch(/offered\.length === 0 && <NotDrawn /);
    expect(card).toMatch(/historyCardUnavailable\(data\)/);
    expect(card).toMatch(/companyOnly/);
  });
});
