import "server-only";
import type { HeatmapCell } from "./types";

/**
 * Naver Finance market-cap ranking — full-depth KOSPI / KOSDAQ coverage that
 * the free global APIs (Finnhub/Yahoo) can't give for Korea. One request
 * returns the top names by market cap with price, % change, and cap, so the
 * Korean heatmap can be comprehensive (top ~100) instead of a curated handful.
 * Keyless; we send a browser-like UA to be safe. Market caps are in KRW (the
 * caller converts to USD).
 */
const cache = new Map<string, { exp: number; data: HeatmapCell[] }>();

type NaverMarket = "KOSPI" | "KOSDAQ";

export async function getNaverHeatmap(
  market: NaverMarket,
  limit = 100,
): Promise<HeatmapCell[]> {
  const key = `naver:${market}:${limit}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.data;

  const suffix = market === "KOSPI" ? "KS" : "KQ";
  const cells: HeatmapCell[] = [];
  try {
    // Naver caps pageSize at 100; paginate (and over-fetch) so that after
    // dropping ETFs we still net ~`limit` real stocks.
    for (let page = 1; page <= 2 && cells.length < limit; page++) {
      const res = await fetch(
        `https://m.stock.naver.com/api/stocks/marketValue/${market}?page=${page}&pageSize=100`,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; Mooboard/1.0)",
            Referer: "https://m.stock.naver.com/",
          },
          next: { revalidate: 0 },
        },
      );
      if (!res.ok) break;
      const j = await res.json();
      const stocks: any[] = j?.stocks ?? [];
      if (!stocks.length) break;
      for (const s of stocks) {
        if (s.stockEndType && s.stockEndType !== "stock") continue; // drop ETFs etc.
        const price = Number(s.closePriceRaw);
        const cap = Number(s.marketValueRaw);
        const changePct = Number(s.fluctuationsRatio);
        if (!s.itemCode || !(price > 0)) continue;
        cells.push({
          symbol: `${s.itemCode}.${suffix}`,
          name: s.stockName ?? s.itemCode,
          sector: "Other", // Naver's ranking endpoint carries no sector
          price,
          changePct: Number.isFinite(changePct) ? changePct : 0,
          marketCap: cap > 0 ? cap : 0,
        });
        if (cells.length >= limit) break;
      }
    }
    if (cells.length) cache.set(key, { exp: Date.now() + 60_000, data: cells });
    return cells;
  } catch {
    return cells;
  }
}
