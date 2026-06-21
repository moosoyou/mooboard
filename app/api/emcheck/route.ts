import { NextResponse } from "next/server";

// Temporary diagnostic: does East Money (and a Tencent fallback) reach us from
// Vercel's network? Probed because both 502'd / were per-symbol-only from local
// dev. Remove once the source decision is made.
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const VARIANTS: { name: string; url: string; referer?: string }[] = [
  {
    name: "em_shanghai_push2",
    url: "https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=20&po=1&np=1&fltt=2&invt=2&fid=f20&fs=m:1+t:2,m:1+t:23&fields=f12,f14,f2,f3,f20,f100",
    referer: "https://quote.eastmoney.com/",
  },
  {
    name: "em_hk_push2_m128",
    url: "https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=20&po=1&np=1&fltt=2&invt=2&fid=f20&fs=m:128+t:3,m:128+t:4,m:128+t:1,m:128+t:2&fields=f12,f14,f2,f3,f20,f100",
    referer: "https://quote.eastmoney.com/",
  },
  {
    name: "em_hk_push2_m116",
    url: "https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=20&po=1&np=1&fltt=2&invt=2&fid=f20&fs=m:116&fields=f12,f14,f2,f3,f20,f100",
    referer: "https://quote.eastmoney.com/",
  },
  {
    name: "em_shanghai_delay",
    url: "https://push2delay.eastmoney.com/api/qt/clist/get?pn=1&pz=20&po=1&np=1&fltt=2&invt=2&fid=f20&fs=m:1+t:2,m:1+t:23&fields=f12,f14,f2,f3,f20,f100",
    referer: "https://quote.eastmoney.com/",
  },
];

async function probe(v: { name: string; url: string; referer?: string }) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(v.url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Referer: v.referer ?? "",
      },
      signal: ctrl.signal,
      cache: "no-store",
    });
    const text = await r.text();
    let count: number | null = null;
    let first: unknown = null;
    try {
      const j = JSON.parse(text);
      const diff = j?.data?.diff;
      if (Array.isArray(diff)) {
        count = diff.length;
        first = diff[0];
      } else if (diff && typeof diff === "object") {
        const vals = Object.values(diff);
        count = vals.length;
        first = vals[0];
      }
    } catch {
      /* not json */
    }
    return { name: v.name, status: r.status, ok: r.ok, bytes: text.length, count, first, snippet: text.slice(0, 140) };
  } catch (e) {
    return { name: v.name, error: String(e) };
  } finally {
    clearTimeout(t);
  }
}

export async function GET() {
  const results = await Promise.all(VARIANTS.map(probe));
  return NextResponse.json({ ts: Date.now(), results });
}
