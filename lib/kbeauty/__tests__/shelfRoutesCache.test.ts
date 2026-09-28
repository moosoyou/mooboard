import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SHELF_CACHE_CONTROL } from "../cachePolicy";
import { LADDERS_5MK, LADDERS_PRIOR } from "../fixtures/ladders5mk";

/**
 * Edge caching on the shelf read routes. The ladders route set no
 * Cache-Control at all, so every load of the board's default tab was a MISS
 * that paid the full store read. Successful reads are now cacheable; failures
 * must never be, or a 500 would be served from the edge for fifteen minutes
 * after the store had recovered.
 */
const store = vi.hoisted(() => ({
  hasBankedData: vi.fn(),
  getLatestPair: vi.fn(),
  getHistory: vi.fn(),
}));
vi.mock("@/lib/kbeauty/shelfStore.supabase", () => ({ ...store, HISTORY_WINDOW_DAYS: 180 }));

const ladders = () => import("@/app/api/kbeauty/ladders/route").then((m) => m.GET());
const history = () =>
  import("@/app/api/kbeauty/history/route").then((m) =>
    m.GET(new NextRequest("http://localhost/api/kbeauty/history?node=beauty")),
  );

beforeEach(() => {
  for (const f of Object.values(store)) f.mockReset();
});

describe("ladders route", () => {
  it("caches a banked 200 with the history route's policy", async () => {
    store.hasBankedData.mockResolvedValue(true);
    store.getLatestPair.mockResolvedValue({ latest: LADDERS_5MK, prior: LADDERS_PRIOR });
    const res = await ladders();
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe("banked");
    expect(res.headers.get("cache-control")).toBe(SHELF_CACHE_CONTROL);
  });

  it("caches the fixture 200 too", async () => {
    store.hasBankedData.mockResolvedValue(false);
    const res = await ladders();
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe("fixture");
    expect(res.headers.get("cache-control")).toBe(SHELF_CACHE_CONTROL);
  });

  it("never caches a failed read", async () => {
    store.hasBankedData.mockResolvedValue(true);
    store.getLatestPair.mockRejectedValue(new Error("kb_slot read failed: timeout"));
    const res = await ladders();
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
  });

  it("answers a failed banked-data probe with the uncached 500, never the cached fixture", async () => {
    // In production the store is never empty, so a fixture there could only
    // be a masked store failure — and a cached one would tell every viewer
    // "demo snapshot, collector not yet run" for fifteen minutes after the
    // store came back.
    store.hasBankedData.mockRejectedValue(new Error("kb_slot probe failed: fetch failed"));
    const res = await ladders();
    expect(res.status).toBe(500);
    expect((await res.json()).source).toBeUndefined();
    expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
    expect(store.getLatestPair).not.toHaveBeenCalled();
  });
});

describe("history route", () => {
  it("caches a 200 with the same policy", async () => {
    store.getHistory.mockResolvedValue({ captures: {}, runs: [], runsTruncated: false, windowDays: 180 });
    const res = await history();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(SHELF_CACHE_CONTROL);
  });

  it("never caches a failed or unprovisioned read", async () => {
    store.getHistory.mockRejectedValue(new Error("history read failed: timeout"));
    const failed = await history();
    expect(failed.status).toBe(500);
    expect(failed.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);

    store.getHistory.mockRejectedValue(new Error('relation "kb_slot" does not exist'));
    const unprovisioned = await history();
    expect(unprovisioned.status).toBe(503);
    expect(unprovisioned.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
  });
});
