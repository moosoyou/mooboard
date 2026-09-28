/**
 * Market-session logic for a multi-market dashboard. The global header must not
 * imply a single market's hours represent the whole app, so session state is
 * always resolved against the *current context* (selected board / symbol /
 * heatmap region), with neutral wording when the market can't be determined.
 */

import { EXCHANGE_HOLIDAYS, APPROXIMATE_YEARS, HOLIDAY_HORIZON } from "./marketHolidays.generated";

export type MarketId = "us" | "hk" | "cn" | "kr" | "jp" | "fx" | "crypto" | "commodity";

export interface SessionInfo {
  /** Human label, e.g. "US equities: Open" or "Crypto: Open 24/7". */
  label: string;
  /** open = trading now, closed = outside hours, na = not applicable/neutral. */
  state: "open" | "closed" | "na";
  /** True when the holiday calendar for this market-year is a known
   * approximation: a CN/KR year the exchange hasn't published a list for yet
   * (rules miss bridge/substitute/election days), or a date outside the
   * generated horizon (no holiday data at all). */
  approx?: boolean;
}

// Exchange full-closure dates (local YYYY-MM-DD) per market, from the build-time
// generator. A holiday closes the market even inside trading hours. Beyond the
// generated horizon the lookup simply misses (falls back to weekend+hours).
const HOLIDAY_SETS: Partial<Record<MarketId, Set<string>>> = Object.fromEntries(
  Object.entries(EXCHANGE_HOLIDAYS).map(([id, dates]) => [id, new Set(dates)]),
);
const APPROX_YEARS: Partial<Record<MarketId, Set<number>>> = Object.fromEntries(
  Object.entries(APPROXIMATE_YEARS).map(([id, years]) => [id, new Set(years)]),
);

function isExchangeHoliday(id: MarketId, localDate: string): boolean {
  return HOLIDAY_SETS[id]?.has(localDate) ?? false;
}

/** Whether the holiday gate for this market-local date is only approximate.
 * Per YEAR, not per market: CN 2026 comes verbatim from SSE's notice and is
 * exact, while CN 2027 is rule-derived until SSE publishes in December. */
function holidaysApprox(id: MarketId, localDate: string): boolean {
  const year = Number(localDate.slice(0, 4));
  if (year < HOLIDAY_HORIZON.start || year > HOLIDAY_HORIZON.end) return true; // no data at all
  return APPROX_YEARS[id]?.has(year) ?? false;
}

interface MarketDef {
  label: string;
  tz: string;
  /** Trading windows as [startMin, endMin) in local minutes-from-midnight. */
  windows: [number, number][];
}

// Regular cash-session hours (local exchange time). Lunch breaks are treated as
// part of the session day (shown "Open") to avoid confusing mid-day flips.
const EQUITY: Record<"us" | "hk" | "cn" | "kr" | "jp", MarketDef> = {
  us: { label: "US equities", tz: "America/New_York", windows: [[570, 960]] }, // 9:30–16:00
  hk: { label: "Hong Kong equities", tz: "Asia/Hong_Kong", windows: [[570, 960]] }, // 9:30–16:00
  cn: { label: "China A-shares", tz: "Asia/Shanghai", windows: [[570, 900]] }, // 9:30–15:00
  kr: { label: "Korea equities", tz: "Asia/Seoul", windows: [[540, 930]] }, // 9:00–15:30
  // TSE moved the afternoon close from 15:00 to 15:30 on 2024-11-05 (arrowhead
  // upgrade; 15:25–15:30 is the new closing auction). Morning 9:00–11:30,
  // afternoon 12:30–15:30 — https://www.jpx.co.jp/english/equities/trading/domestic/01.html
  jp: { label: "Japan equities", tz: "Asia/Tokyo", windows: [[540, 930]] }, // 9:00–15:30
};

function localParts(tz: string, now: Date): { wd: string; mins: number; date: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    wd: get("weekday"),
    mins: (Number(get("hour")) % 24) * 60 + Number(get("minute")),
    date: `${get("year")}-${get("month")}-${get("day")}`, // market-local YYYY-MM-DD
  };
}

function equitySession(id: MarketId, m: MarketDef, now: Date): SessionInfo {
  const { wd, mins, date } = localParts(m.tz, now);
  const weekend = wd === "Sat" || wd === "Sun";
  const holiday = isExchangeHoliday(id, date);
  const open = !weekend && !holiday && m.windows.some(([s, e]) => mins >= s && mins < e);
  const approx = holidaysApprox(id, date);
  // A rule-derived CN/KR year misses the bridge/substitute days the exchange
  // announces later — say so rather than imply false precision.
  const label = `${m.label}: ${open ? "Open" : "Closed"}${approx ? " · holidays approx" : ""}`;
  return { label, state: open ? "open" : "closed", ...(approx ? { approx: true } : {}) };
}

/** FX trades ~24/5: Sunday 17:00 ET through Friday 17:00 ET. */
function fxSession(now: Date): SessionInfo {
  const { wd, mins } = localParts("America/New_York", now);
  const CLOSE = 17 * 60;
  let open: boolean;
  if (wd === "Sat") open = false;
  else if (wd === "Sun") open = mins >= CLOSE;
  else if (wd === "Fri") open = mins < CLOSE;
  else open = true;
  return { label: `FX market: ${open ? "Open" : "Closed"}`, state: open ? "open" : "closed" };
}

export function sessionForMarket(id: MarketId, now: Date = new Date()): SessionInfo {
  if (id === "crypto") return { label: "Crypto: Open 24/7", state: "open" };
  if (id === "fx") return fxSession(now);
  // Commodity futures (CME Globex et al.) trade ~24/5, like FX — use the same
  // Sunday-open / Friday-close window for a close-enough session label.
  if (id === "commodity") {
    const s = fxSession(now);
    return { label: `Commodities: ${s.state === "open" ? "Open" : "Closed"}`, state: s.state };
  }
  return equitySession(id, EQUITY[id], now);
}

/** Resolve the market a symbol trades on from its shape. */
export function marketForSymbol(symbol: string): MarketId {
  if (/-USD$/i.test(symbol)) return "crypto";
  if (/-XYZ$/i.test(symbol)) return "crypto"; // Hyperliquid tradfi perps trade 24/7
  if (/=F$/i.test(symbol)) return "commodity";
  if (/=X$/i.test(symbol)) return "fx";
  const dot = symbol.lastIndexOf(".");
  if (dot !== -1) {
    const suf = symbol.slice(dot + 1).toUpperCase();
    if (suf === "HK") return "hk";
    if (suf === "SS" || suf === "SZ") return "cn";
    if (suf === "KS" || suf === "KQ") return "kr";
    if (suf === "T") return "jp";
  }
  return "us";
}

/** Resolve the market for a heatmap region id. */
export function marketForRegion(regionId: string): MarketId {
  switch (regionId) {
    case "hkex":
      return "hk";
    case "shanghai":
      return "cn";
    case "kospi":
    case "kosdaq":
      return "kr";
    case "japan":
      return "jp";
    case "fx":
      return "fx";
    case "crypto":
      return "crypto";
    case "commodities":
      return "commodity";
    default:
      return "us"; // sp / nasdaq / russell
  }
}

export type BoardContext =
  | { board: "equity"; symbol: string }
  | { board: "crypto"; symbol: string }
  | { board: "commodity"; symbol: string }
  | { board: "heatmap"; market: MarketId }
  | { board: "portfolio" }
  | { board: "calendar" }
  | { board: "biopharma" };

/** The single market a context maps to, or null when it spans many. */
export function marketOfContext(ctx: BoardContext): MarketId | null {
  switch (ctx.board) {
    case "equity":
      return marketForSymbol(ctx.symbol);
    case "crypto":
      return "crypto";
    case "commodity":
      return "commodity";
    case "heatmap":
      return ctx.market;
    case "biopharma":
      return "us"; // curated biopharma universe is US-listed
    default:
      return null;
  }
}

/** Session label/state for the current context (neutral when undeterminable). */
export function contextSession(ctx: BoardContext, now: Date = new Date()): SessionInfo {
  const m = marketOfContext(ctx);
  if (m) return sessionForMarket(m, now);
  if (ctx.board === "portfolio") return { label: "Mixed markets", state: "na" };
  return { label: "Market session varies by asset", state: "na" };
}
