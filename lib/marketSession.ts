/**
 * Market-session logic for a multi-market dashboard. The global header must not
 * imply a single market's hours represent the whole app, so session state is
 * always resolved against the *current context* (selected board / symbol /
 * heatmap region), with neutral wording when the market can't be determined.
 */

export type MarketId = "us" | "hk" | "cn" | "kr" | "jp" | "fx" | "crypto" | "commodity";

export interface SessionInfo {
  /** Human label, e.g. "US equities: Open" or "Crypto: Open 24/7". */
  label: string;
  /** open = trading now, closed = outside hours, na = not applicable/neutral. */
  state: "open" | "closed" | "na";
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
  jp: { label: "Japan equities", tz: "Asia/Tokyo", windows: [[540, 900]] }, // 9:00–15:00
};

function localParts(tz: string, now: Date): { wd: string; mins: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { wd: get("weekday"), mins: (Number(get("hour")) % 24) * 60 + Number(get("minute")) };
}

function equitySession(m: MarketDef, now: Date): SessionInfo {
  const { wd, mins } = localParts(m.tz, now);
  const weekend = wd === "Sat" || wd === "Sun";
  const open = !weekend && m.windows.some(([s, e]) => mins >= s && mins < e);
  return { label: `${m.label}: ${open ? "Open" : "Closed"}`, state: open ? "open" : "closed" };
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
  return equitySession(EQUITY[id], now);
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
