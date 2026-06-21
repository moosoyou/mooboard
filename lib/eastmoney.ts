import "server-only";
import type { HeatmapCell } from "./types";

/**
 * East Money (东方财富) — full-depth Shanghai A-share and Hong Kong coverage
 * with price, % change, market cap, AND industry, in one batched request. Free,
 * keyless. Confirmed reachable from Vercel's network (it 502s from some other
 * networks, so callers keep a curated fallback). Caps are native (CNY / HKD);
 * the caller converts to USD.
 */
const EM_API = "https://push2.eastmoney.com/api/qt/clist/get";
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Referer: "https://quote.eastmoney.com/",
};
const cache = new Map<string, { exp: number; data: HeatmapCell[] }>();

export type EmMarket = "shanghai" | "hk";
const FS: Record<EmMarket, string> = {
  shanghai: "m:1+t:2,m:1+t:23",
  hk: "m:128+t:3,m:128+t:4,m:128+t:1,m:128+t:2",
};

/** East Money code → Yahoo symbol. HK codes are 5-digit ("00700" → "0700.HK"). */
function emToYahoo(market: EmMarket, code: string): string {
  if (market === "hk") return `${String(parseInt(code, 10)).padStart(4, "0")}.HK`;
  return `${code}.SS`;
}

/** East Money Chinese industry (f100) → GICS sector. Order matters. */
function cnToGics(name: string): string {
  const has = (...kw: string[]) => kw.some((k) => name.includes(k));
  if (has("药", "医疗", "生物", "医药")) return "Healthcare";
  if (has("银行", "保险", "证券", "金融")) return "Financial Services";
  if (has("地产")) return "Real Estate";
  if (has("半导体", "软件", "电子", "元件", "通信设备", "计算机", "资讯科技", "科技器材", "信息技术"))
    return "Technology";
  if (has("通信服务", "电讯", "媒体", "娱乐", "传媒", "广告", "游戏", "出版")) return "Communication Services";
  if (has("石油", "油气", "天然气", "炼化", "煤炭", "能源")) return "Energy";
  if (has("金属", "矿", "黄金", "化学", "化工", "玻璃", "钢", "建材", "水泥", "造纸", "塑料", "橡胶"))
    return "Basic Materials";
  if (has("白酒", "饮料", "饮品", "食品", "食物", "乳品", "调味", "农业", "农产品", "啤酒", "烟", "养殖"))
    return "Consumer Defensive";
  if (has("汽车", "乘用车", "家电", "电器", "零售", "服饰", "纺织", "服装", "旅游", "消闲", "酒店", "餐饮", "家居", "百货", "珠宝", "教育"))
    return "Consumer Cyclical";
  if (has("设备", "机械", "工程", "建设", "建筑", "运输", "航运", "港口", "铁路", "公路", "航空", "机场", "航天", "航海", "装备", "综合", "工业", "国防", "军工", "物流", "轨交", "光伏"))
    return "Industrials";
  if (has("电力", "公用事业", "燃气", "水务", "供水", "供电")) return "Utilities";
  return "Other";
}

export async function getEastMoneyHeatmap(
  market: EmMarket,
  limit = 100,
): Promise<HeatmapCell[]> {
  const key = `em:${market}:${limit}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.data;

  const cells: HeatmapCell[] = [];
  try {
    for (let pn = 1; pn <= 2 && cells.length < limit; pn++) {
      const url = `${EM_API}?pn=${pn}&pz=100&po=1&np=1&fltt=2&invt=2&fid=f20&fs=${FS[market]}&fields=f12,f14,f2,f3,f20,f100`;
      const r = await fetch(url, { headers: HEADERS, next: { revalidate: 0 } });
      if (!r.ok) break;
      const j = await r.json();
      const diff = j?.data?.diff;
      const arr: any[] = Array.isArray(diff) ? diff : diff ? Object.values(diff) : [];
      if (!arr.length) break;
      for (const d of arr) {
        const price = Number(d.f2);
        const cap = Number(d.f20);
        const chg = Number(d.f3);
        if (!d.f12 || !(price > 0)) continue;
        // HK: drop RMB dual-counter duplicates (code 8xxxx / name "…-R") — they
        // mirror the main HKD line (e.g. 80700 = 00700 Tencent).
        if (market === "hk") {
          const num = parseInt(String(d.f12), 10);
          if ((num >= 80000 && num < 90000) || /-R$/.test(String(d.f14 ?? ""))) continue;
        }
        cells.push({
          symbol: emToYahoo(market, String(d.f12)),
          name: d.f14 ?? String(d.f12),
          sector: cnToGics(String(d.f100 ?? "")),
          price,
          changePct: Number.isFinite(chg) ? chg : 0,
          marketCap: cap > 0 ? cap : 0,
        });
        if (cells.length >= limit) break;
      }
      if (arr.length < 100) break;
    }
    if (cells.length) cache.set(key, { exp: Date.now() + 60_000, data: cells });
    return cells;
  } catch {
    return cells;
  }
}
