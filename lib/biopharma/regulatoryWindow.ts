/**
 * Window + row-cap rules for the Regulatory tab's agency-decisions read. Pure
 * and client-safe: the route enforces them, the panel discloses them.
 *
 * WHY THE CAP IS PER-WINDOW. One ROW_CAP=200 served both windows, newest first,
 * and said nothing when it bit. Measured 2026-09-27 against regulatory_events:
 * 30d held 68 rows, 90d held 283 — so the 90d view silently ended at 2026-07-24
 * and 83 FDA/EMA actions from 2026-06-30..07-23 never reached the panel, while
 * its lane counts and Watchlist filter were computed from the clipped set as if
 * complete. Full months banked 112 (Jul) and 119 (Aug) rows, i.e. a steady-state
 * 90d window is ~360 rows and 30d ~120. Each cap is ~2.5x that.
 *
 * WHY ≤ 1000. PostgREST clips every response at its max-rows ceiling — 1000 on
 * this project (a limit(1500) on kb_slot / trial_snapshots / nct_ticker returns
 * exactly 1000) — so a cap above it could never be served in one request. The
 * caps are a payload bound, not a product limit: 283 rows are 115 KB of JSON
 * (14 KB gzipped), so a full 900-row 90d window is ~370 KB raw / ~45 KB on the
 * wire. Reaching a cap is disclosed (`truncated`), never silent.
 */

export type RegulatoryWindow = "30d" | "90d";

/** PostgREST's max-rows ceiling on this project — see the header. */
export const POSTGREST_MAX_ROWS = 1000;

export const REGULATORY_WINDOWS: Record<RegulatoryWindow, { days: number; cap: number }> = {
  "30d": { days: 30, cap: 300 },
  "90d": { days: 90, cap: 900 },
};

/** `?window=` → window, days and row cap. Anything unknown (or absent) is the
 * 30d default, so the bound stays server-fixed whatever the client sends. */
export function resolveRegulatoryWindow(param: string | null): {
  window: RegulatoryWindow;
  days: number;
  cap: number;
} {
  const window: RegulatoryWindow = param === "90d" ? "90d" : "30d";
  return { window, ...REGULATORY_WINDOWS[window] };
}

/**
 * Whether the served rows are FEWER than the window holds.
 *
 * The exact count PostgREST returns alongside the page is the authority: a row
 * count alone can't tell "exactly `cap` rows" from "clipped at the cap", nor
 * "every row" from "PostgREST clipped the page below the cap at its max-rows
 * ceiling" (the same trap `pageAll` in kbeauty/shelfStore.supabase.ts guards).
 * Only when no count came back does it fall back to "the cap was reached" —
 * which errs toward disclosing, never toward claiming a complete window.
 */
export function isRegulatoryWindowTruncated(shown: number, total: number | null, cap: number): boolean {
  if (total != null) return total > shown;
  return shown >= cap;
}

/**
 * Copy for the panel's truncation notice, split so the UI can emphasise the
 * lead. Names what is missing (older decisions in THIS window) and what it
 * skews: lane counts — and the Watchlist filter, which runs client-side on the
 * served rows — only see the rows that were served.
 */
export function regulatoryTruncationNotice(opts: {
  shown: number;
  total: number | null;
  window: RegulatoryWindow;
  watchOnly: boolean;
}): { lead: string; detail: string } {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const of = opts.total != null ? ` of ${fmt(opts.total)}` : "";
  const covers = opts.watchOnly ? "Lane counts and the Watchlist filter only cover these." : "Lane counts only cover these.";
  return {
    lead: `Showing the most recent ${fmt(opts.shown)}${of}`,
    detail: ` decisions in this ${opts.window} window — older decisions in this window are not shown. ${covers}`,
  };
}
