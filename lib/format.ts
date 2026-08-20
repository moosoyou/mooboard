import { commodityName } from "./commodities";

export function fmtPrice(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  const decimals = abs >= 1000 ? 2 : abs >= 1 ? 2 : 4;
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Always 2 decimals with thousands separators — for dollar amounts. */
export function fmtMoney(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtChange(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return sign + fmtPrice(n);
}

export function fmtPct(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

/** Unsigned percentage for composition weights / portfolio shares (e.g. "70.2%").
 * Signs are reserved for P&L, returns, and day-move metrics (see fmtPct). */
export function fmtWeightPct(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${n.toFixed(1)}%`;
}

/** Concise company name for tight single-line rows — drops the trailing legal
 * designator (Inc/Corp/Ltd/…) and caps length so adjacent detail (e.g. EPS est)
 * stays visible. Returns "" for empty input. */
export function shortCompanyName(name: string | null | undefined, maxLen = 26): string {
  if (!name) return "";
  let s = name.trim();
  s = s.replace(/[,]?\s+(?:Inc|Incorporated|Corp|Corporation|Co|Company|Ltd|Limited|PLC|LLC|LP|L\.P\.|N\.V\.|S\.A\.|AG|SE)\.?$/i, "").trim();
  s = s.replace(/[.,]+$/, "").trim();
  if (s.length > maxLen) s = `${s.slice(0, maxLen - 1).trimEnd()}…`;
  return s || name.trim();
}

export function fmtVolume(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n) || n === 0) return "—";
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
}

/** Compact USD market cap, e.g. "$3.21T", "$120.4B". */
export function fmtMktCap(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n) || n <= 0) return "—";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toFixed(0)}`;
}

export function timeAgo(epochSeconds: number): string {
  const diff = Date.now() / 1000 - epochSeconds;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function colorClass(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n) || n === 0) return "text-text-dim";
  return n > 0 ? "text-up" : "text-down";
}

/** Crypto coins are stored Yahoo-style ("BTC-USD") but quoted in USDC on
 * Hyperliquid — detect them so we can label pairs correctly. */
export function isCryptoSymbol(symbol: string): boolean {
  return /-USD$/i.test(symbol);
}

/** Hyperliquid tradfi perps (stocks/indices/commodities/FX) — stored "AAPL-XYZ". */
export function isHlTradfiSymbol(symbol: string): boolean {
  return /-XYZ$/i.test(symbol);
}

/** Belongs to the Crypto tab (native crypto coin or HL tradfi perp). */
export function isCryptoTabSymbol(symbol: string): boolean {
  return isCryptoSymbol(symbol) || isHlTradfiSymbol(symbol);
}

/** Display label: crypto → "BTC/USDC", tradfi perp → "AAPL", commodity future
 * → friendly name ("Gold"), else unchanged. */
export function fmtPair(symbol: string): string {
  if (isCryptoSymbol(symbol)) return `${symbol.replace(/-USD$/i, "")}/USDC`;
  if (isHlTradfiSymbol(symbol)) return symbol.replace(/-XYZ$/i, "");
  const commodity = commodityName(symbol);
  if (commodity) return commodity;
  return symbol;
}


/** A plain US listing — 1-6 bare letters, no exchange suffix. US-market datasets
 *  (short interest, FINRA short volume, estimate revisions) only cover these, so
 *  callers use it to render "not covered" for an Asian or European listing rather
 *  than a blank that reads as zero. */
export function isPlainUsTicker(symbol: string): boolean {
  return /^[A-Z]{1,6}$/.test(symbol);
}

/** Unwrap a Yahoo `{ raw, fmt }` field to a finite number, else null. Yahoo
 *  returns absent fields as `{}` or omits them, and a missing value must stay
 *  null so the UI renders "—" rather than a fabricated zero. */
export function ynum(field: unknown): number | null {
  if (field && typeof field === "object" && "raw" in field) {
    const raw = (field as { raw: unknown }).raw;
    return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  }
  return typeof field === "number" && Number.isFinite(field) ? field : null;
}
