import "server-only";
import type { Quote } from "./types";

/**
 * US Treasury par-yield curve (the official daily CMT rates) for the tape's
 * rates section. One CSV request returns every tenor on a single, consistent
 * basis — unlike Yahoo, which only publishes ^IRX/^FVX/^TNX/^TYX (3M/5Y/10Y/30Y)
 * and has no clean 1Y/2Y cash yield. The change is day-over-day (today vs the
 * prior business day's close), which is how a rates board normally reads.
 *
 * Data is end-of-day (Treasury posts ~3:30pm ET on business days), so we cache
 * for an hour; intraday it simply won't tick, which is fine for the curve.
 */

// App symbol → the CSV column header Treasury uses for that tenor.
const TENORS: Record<string, string> = {
  UST1Y: "1 Yr",
  UST2Y: "2 Yr",
  UST5Y: "5 Yr",
  UST10Y: "10 Yr",
  UST30Y: "30 Yr",
};

export function isTreasuryYield(symbol: string): boolean {
  return symbol in TENORS;
}

const CACHE_TTL = 60 * 60_000; // 1h — source updates once per business day
let cached: { exp: number; data: Map<string, Quote> } | null = null;

const UA = "Mozilla/5.0 (compatible; Mooboard/1.0)";
const curveUrl = (year: number) =>
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;

/** Split a simple CSV line (no embedded commas inside our quoted headers). */
function splitCsv(line: string): string[] {
  return line.split(",").map((c) => c.replace(/^"|"$/g, "").trim());
}

async function fetchYear(year: number): Promise<string[][]> {
  const res = await fetch(curveUrl(year), {
    next: { revalidate: 0 },
    headers: { "User-Agent": UA },
  });
  if (!res.ok) throw new Error(`Treasury ${res.status}`);
  const text = await res.text();
  return text.trim().split(/\r?\n/).map(splitCsv);
}

async function buildCurve(): Promise<Map<string, Quote>> {
  const now = new Date();
  let rows = await fetchYear(now.getUTCFullYear());
  // Near the start of a year there may be <2 data rows; pull the prior year so
  // a day-over-day change is always available.
  if (rows.length < 3) {
    const prev = await fetchYear(now.getUTCFullYear() - 1);
    rows = [rows[0], ...rows.slice(1), ...prev.slice(1)];
  }
  const header = rows[0];
  const latest = rows[1]; // rows are newest-first
  const prior = rows[2];
  const t = Math.floor(now.getTime() / 1000);

  const out = new Map<string, Quote>();
  for (const [symbol, label] of Object.entries(TENORS)) {
    const col = header.indexOf(label);
    if (col < 0) continue;
    const price = Number(latest?.[col]);
    if (!Number.isFinite(price)) continue;
    const prev = Number(prior?.[col]);
    const prevClose = Number.isFinite(prev) ? prev : price;
    const change = price - prevClose;
    out.set(symbol, {
      symbol,
      price,
      change,
      changePct: prevClose ? (change / prevClose) * 100 : 0,
      high: 0,
      low: 0,
      open: 0,
      prevClose,
      t,
    });
  }
  return out;
}

/** Cached map of UST{tenor} → Quote (price = yield in percent). */
export async function getTreasuryCurve(): Promise<Map<string, Quote>> {
  if (cached && cached.exp > Date.now()) return cached.data;
  try {
    const data = await buildCurve();
    if (data.size) cached = { exp: Date.now() + CACHE_TTL, data };
    return data;
  } catch {
    // Serve the last good curve on a transient failure; never fabricate.
    return cached?.data ?? new Map();
  }
}
