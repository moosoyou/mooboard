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
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; Mooboard/1.0)",
  Referer: "https://m.stock.naver.com/",
};

type NaverMarket = "KOSPI" | "KOSDAQ";

/** Map a Korean WICS industry name to one of the 11 GICS sectors (keyword
 * rules; order matters — more specific buckets first). */
function wicsToGics(name: string): string {
  const has = (...kw: string[]) => kw.some((k) => name.includes(k));
  if (has("부동산", "리츠")) return "Real Estate";
  if (has("유틸리티", "전력")) return "Utilities";
  if (has("석유", "에너지", "정유")) return "Energy";
  if (has("제약", "바이오", "생물공학", "생명과학", "건강관리", "의료")) return "Healthcare";
  if (has("은행", "증권", "보험", "카드", "금융", "창업투자")) return "Financial Services";
  if (has("통신서비스", "무선통신", "미디어", "방송", "엔터테인먼트", "게임", "광고", "출판"))
    return "Communication Services";
  if (has("반도체", "소프트웨어", "IT", "전자", "디스플레이", "핸드셋", "컴퓨터", "주변기기", "통신장비"))
    return "Technology";
  if (has("식품", "음료", "담배", "가정용품", "화장품", "식료품")) return "Consumer Defensive";
  if (has("건축자재", "화학", "철강", "금속", "포장재", "종이", "목재")) return "Basic Materials";
  if (has("운송", "물류", "항공", "조선", "해운", "기계", "건설", "건축제품", "상업서비스", "무역", "복합기업", "전기장비", "전기제품", "국방", "인프라", "도로와철도", "상사"))
    return "Industrials";
  if (has("자동차", "의류", "섬유", "호텔", "레스토랑", "레저", "소매", "백화점", "유통", "판매업체", "가구", "가정용기기", "교육", "소비자서비스", "인터넷", "문구", "가전"))
    return "Consumer Cyclical";
  return "Other";
}

let sectorMapCache: { exp: number; data: Record<string, string> } | null = null;

/** itemCode → GICS sector for the whole KR market, built from Naver's 79 WICS
 * industry groups (one request lists them, then one per group for members).
 * Cached 24h; degrades to {} (→ flat treemap) on failure. */
export async function getNaverSectorMap(): Promise<Record<string, string>> {
  if (sectorMapCache && sectorMapCache.exp > Date.now()) return sectorMapCache.data;
  try {
    const res = await fetch(
      "https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100",
      { headers: HEADERS, next: { revalidate: 0 } },
    );
    if (!res.ok) return sectorMapCache?.data ?? {};
    const groups: any[] = (await res.json())?.groups ?? [];
    const map: Record<string, string> = {};
    const CONC = 5;
    for (let i = 0; i < groups.length; i += CONC) {
      const batch = groups.slice(i, i + CONC);
      const results = await Promise.all(
        batch.map(async (g) => {
          // Some industries (e.g. 제약 ~174) exceed the 100/page cap — paginate.
          const pages = Math.min(3, Math.max(1, Math.ceil((g.totalCount || 0) / 100)));
          const codes: string[] = [];
          for (let p = 1; p <= pages; p++) {
            try {
              const r = await fetch(
                `https://m.stock.naver.com/api/stocks/industry/${g.no}?page=${p}&pageSize=100`,
                { headers: HEADERS, next: { revalidate: 0 } },
              );
              if (!r.ok) break;
              const st: any[] = (await r.json())?.stocks ?? [];
              if (!st.length) break;
              for (const s of st) if (s.itemCode) codes.push(s.itemCode);
              if (st.length < 100) break;
            } catch {
              break;
            }
          }
          return { g, codes };
        }),
      );
      for (const { g, codes } of results) {
        const sector = wicsToGics(g.name);
        for (const code of codes) map[code] = sector;
      }
    }
    if (Object.keys(map).length) {
      sectorMapCache = { exp: Date.now() + 24 * 3600_000, data: map };
    }
    return sectorMapCache?.data ?? map;
  } catch {
    return sectorMapCache?.data ?? {};
  }
}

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
    // Sector map (cached 24h) lets the KR treemap group by sector like US/HK.
    const sectorMap = await getNaverSectorMap();
    // Naver caps pageSize at 100; paginate (and over-fetch) so that after
    // dropping ETFs we still net ~`limit` real stocks.
    for (let page = 1; page <= 2 && cells.length < limit; page++) {
      const res = await fetch(
        `https://m.stock.naver.com/api/stocks/marketValue/${market}?page=${page}&pageSize=100`,
        { headers: HEADERS, next: { revalidate: 0 } },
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
          sector: sectorMap[s.itemCode] ?? "Other",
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
