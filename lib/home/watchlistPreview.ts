import { fmtPair } from "../format";
import type { Quote } from "../types";

export interface WatchlistPreviewRow {
  symbol: string;
  label: string;
  price: number | null;
  changePct: number | null;
  /** Non-directive row context for the Home monitor wall; not a click target or recommendation. */
  roleLabel?: "Lead" | "Drag" | "Watch" | "Mover";
  venue?: string;
  volumeUsd?: number;
  openInterestUsd?: number;
  funding?: number;
}

export interface WatchlistPreviewSummary {
  tracked: number;
  live: number;
  advancers: number;
  decliners: number;
  flat: number;
  averageChangePct: number | null;
  statusLabel: string;
  primaryLine: string;
  focusLine: string;
  breadthLine: string;
  rows: WatchlistPreviewRow[];
  chips: string[];
}

function quoteLabel(q: Quote | undefined, symbol: string): string {
  return q?.name?.trim() || fmtPair(symbol);
}

function validPct(q: Quote | undefined): q is Quote {
  return q != null && Number.isFinite(q.changePct);
}

function rowFrom(symbol: string, q: Quote | undefined): WatchlistPreviewRow {
  return {
    symbol,
    label: quoteLabel(q, symbol),
    price: q && Number.isFinite(q.price) ? q.price : null,
    changePct: validPct(q) ? q.changePct : null,
    venue: q?.venue,
    volumeUsd: q?.volumeUsd,
    openInterestUsd: q?.openInterestUsd,
    funding: q?.funding,
  };
}

function signedPct(n: number): string {
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

export function summarizeWatchlistPreview(
  symbols: string[],
  quotes: Quote[] | undefined,
  options: { assetClass?: "equity" | "crypto" } = {},
): WatchlistPreviewSummary {
  const quoteMap = new Map((quotes ?? []).map((q) => [q.symbol, q]));
  const rows = symbols.map((symbol) => rowFrom(symbol, quoteMap.get(symbol)));
  const liveRows = rows.filter((row) => row.changePct != null);
  const advancers = liveRows.filter((row) => (row.changePct ?? 0) > 0).length;
  const decliners = liveRows.filter((row) => (row.changePct ?? 0) < 0).length;
  const flat = Math.max(0, liveRows.length - advancers - decliners);
  const averageChangePct = liveRows.length
    ? liveRows.reduce((sum, row) => sum + (row.changePct ?? 0), 0) / liveRows.length
    : null;
  const sortedByMagnitude = [...liveRows].sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0));
  const leader = [...liveRows].sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0))[0];
  const laggard = [...liveRows].sort((a, b) => (a.changePct ?? 0) - (b.changePct ?? 0))[0];
  const roleFor = (row: WatchlistPreviewRow): WatchlistPreviewRow["roleLabel"] => {
    if (liveRows.length <= 1) return "Mover";
    if (leader && row.symbol === leader.symbol && (row.changePct ?? 0) > 0) return "Lead";
    if (laggard && row.symbol === laggard.symbol && (row.changePct ?? 0) < 0) return "Drag";
    return "Watch";
  };
  const rowsForDisplay = sortedByMagnitude.slice(0, 4).map((row) => ({ ...row, roleLabel: roleFor(row) }));

  const assetNoun = options.assetClass === "crypto" ? "coins" : "names";
  const statusLabel = liveRows.length === 0
    ? "Quote check"
    : advancers > decliners
      ? "Positive breadth"
      : decliners > advancers
        ? "Negative breadth"
        : "Mixed breadth";
  const primaryLine = liveRows.length === 0
    ? `Waiting for live quotes across ${symbols.length} ${assetNoun}`
    : `${advancers} up / ${decliners} down across ${liveRows.length} live ${assetNoun}`;
  const focusLine = leader && laggard
    ? leader.symbol === laggard.symbol
      ? `Focus: ${leader.label} ${signedPct(leader.changePct ?? 0)}`
      : `Lead ${leader.label} ${signedPct(leader.changePct ?? 0)}; lag ${laggard.label} ${signedPct(laggard.changePct ?? 0)}`
    : "Focus: live movers pending";
  const breadthLine = averageChangePct == null
    ? "Average move unavailable"
    : `Average watchlist move ${signedPct(averageChangePct)}`;

  const missingQuotes = Math.max(0, symbols.length - liveRows.length);
  const venues = [...new Set(rows.map((row) => row.venue).filter(Boolean))] as string[];
  const sourceChip = venues.length
    ? `${venues.length === 1 ? "Source" : "Sources"} ${venues.slice(0, 2).join(" + ")}${venues.length > 2 ? " + more" : ""}`
    : null;

  const chips: string[] = [];
  if (liveRows.length > 0) chips.push(`${liveRows.length}/${symbols.length} live`);
  if (missingQuotes > 0) chips.push(`${missingQuotes} pending`);
  if (averageChangePct != null) chips.push(`Avg ${signedPct(averageChangePct)}`);
  if (sourceChip) chips.push(sourceChip);
  if (chips.length === 0 && symbols.length > 0) chips.push("Quotes pending");

  return {
    tracked: symbols.length,
    live: liveRows.length,
    advancers,
    decliners,
    flat,
    averageChangePct,
    statusLabel,
    primaryLine,
    focusLine,
    breadthLine,
    rows: rowsForDisplay,
    chips: chips.slice(0, 4),
  };
}
