import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RegulatoryTruncationNotice } from "@/components/biopharma/RegulatoryDecisions";
import {
  POSTGREST_MAX_ROWS,
  REGULATORY_WINDOWS,
  isRegulatoryWindowTruncated,
  regulatoryTruncationNotice,
  resolveRegulatoryWindow,
} from "../regulatoryWindow";

/**
 * The Regulatory tab's 90d window was silently capped at 200 rows: 283 were
 * banked, the newest 200 were served, nothing said so, and lane counts were
 * computed from the clipped set. These pin the per-window caps, the truncation
 * flag's authority (the exact count, not the row count) and the notice copy.
 */

describe("resolveRegulatoryWindow", () => {
  it("maps each window to its own cap", () => {
    expect(resolveRegulatoryWindow("30d")).toEqual({ window: "30d", days: 30, cap: 300 });
    expect(resolveRegulatoryWindow("90d")).toEqual({ window: "90d", days: 90, cap: 900 });
  });

  it("falls back to the 30d default for anything unknown — the bound stays server-fixed", () => {
    expect(resolveRegulatoryWindow(null).window).toBe("30d");
    expect(resolveRegulatoryWindow("365d").window).toBe("30d");
    expect(resolveRegulatoryWindow("90D").window).toBe("30d");
  });

  it("sizes every cap with headroom over the measured volume, inside PostgREST's ceiling", () => {
    // Measured 2026-09-27: 30d held 68 rows, 90d held 283; full months banked
    // 112-119 rows (≈120/30d, ≈360/90d at steady state).
    expect(REGULATORY_WINDOWS["30d"].cap).toBeGreaterThanOrEqual(2 * 120);
    expect(REGULATORY_WINDOWS["90d"].cap).toBeGreaterThanOrEqual(2 * 360);
    // A cap above max-rows could never be served in the single request.
    for (const { cap } of Object.values(REGULATORY_WINDOWS)) expect(cap).toBeLessThanOrEqual(POSTGREST_MAX_ROWS);
    // The regression itself: today's 90d window fits.
    expect(REGULATORY_WINDOWS["90d"].cap).toBeGreaterThan(283);
  });
});

describe("isRegulatoryWindowTruncated", () => {
  it("is true when the window holds more rows than were served (the 200-of-283 case)", () => {
    expect(isRegulatoryWindowTruncated(200, 283, 200)).toBe(true);
  });

  it("is false when every row in the window was served", () => {
    expect(isRegulatoryWindowTruncated(283, 283, 900)).toBe(false);
    expect(isRegulatoryWindowTruncated(0, 0, 900)).toBe(false);
  });

  it("is false when the window holds exactly the cap — reaching the cap is not losing rows", () => {
    expect(isRegulatoryWindowTruncated(900, 900, 900)).toBe(false);
  });

  it("is true when rows are missing below the cap (PostgREST clipped the page at max-rows)", () => {
    expect(isRegulatoryWindowTruncated(1000, 1400, 1500)).toBe(true);
  });

  it("without a count, errs toward disclosing once the cap is reached", () => {
    expect(isRegulatoryWindowTruncated(900, null, 900)).toBe(true);
    expect(isRegulatoryWindowTruncated(283, null, 900)).toBe(false);
  });
});

describe("regulatoryTruncationNotice", () => {
  it("says how many are shown, of how many, and that older ones in the window are missing", () => {
    const { lead, detail } = regulatoryTruncationNotice({ shown: 900, total: 1043, window: "90d", watchOnly: false });
    expect(lead).toBe("Showing the most recent 900 of 1,043");
    expect(detail).toBe(
      " decisions in this 90d window — older decisions in this window are not shown. Lane counts only cover these.",
    );
  });

  it("names the Watchlist filter when it is on — it filters only the served rows", () => {
    const { detail } = regulatoryTruncationNotice({ shown: 300, total: 312, window: "30d", watchOnly: true });
    expect(detail).toMatch(/30d window/);
    expect(detail).toMatch(/Lane counts and the Watchlist filter only cover these\.$/);
  });

  it("omits the total rather than inventing one when the count is unknown", () => {
    const { lead } = regulatoryTruncationNotice({ shown: 900, total: null, window: "90d", watchOnly: false });
    expect(lead).toBe("Showing the most recent 900");
  });
});

describe("RegulatoryTruncationNotice", () => {
  it("renders the notice copy as a status message styled like the panel's other notices", () => {
    const html = renderToStaticMarkup(
      createElement(RegulatoryTruncationNotice, { shown: 900, total: 1043, window: "90d", watchOnly: true }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain("border-accent-2/40");
    expect(html).toContain("Showing the most recent 900 of 1,043");
    expect(html).toContain("older decisions in this window are not shown");
    expect(html).toContain("Watchlist filter");
  });
});
