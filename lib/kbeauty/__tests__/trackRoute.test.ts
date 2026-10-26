import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SHELF_CACHE_CONTROL, trackCacheControl } from "../cachePolicy";
import { TRACK_READ_DAYS, type TrackRecordPayload } from "../trackRecord";
import { laneDaysOf, saleListRead } from "./trackFixtures";

/**
 * T11 and T16 — the History route's third answer, `view=track`: its own
 * bounded read, the shared lane-day and span readers, schema 1, its own edge
 * cache on success only, and the store's states (unknown list 400, not
 * provisioned 503, failed 500, none cached). The other two answers keep the
 * shelf policy.
 */
const store = vi.hoisted(() => ({ getHistory: vi.fn() }));
const passport = vi.hoisted(() => ({ readLaneDays: vi.fn(), readListingSpans: vi.fn() }));
vi.mock("@/lib/kbeauty/shelfStore.supabase", () => ({ ...store, HISTORY_WINDOW_DAYS: 180 }));
vi.mock("@/lib/kbeauty/passportStore.supabase", () => passport);

const route = (qs: string) => import("@/app/api/kbeauty/history/route").then((m) => m.GET(new NextRequest(`http://localhost/api/kbeauty/history?${qs}`)));

function serve(read = saleListRead()) {
  store.getHistory.mockResolvedValue({ captures: read.captures, runs: read.runs, runsTruncated: false, windowDays: TRACK_READ_DAYS });
  passport.readLaneDays.mockResolvedValue(laneDaysOf(read));
  passport.readListingSpans.mockImplementation(async (_node: string, _m: string, asins: string[]) => Object.fromEntries(asins.map((a) => [a, a === "SPKES" ? "2026-10-19" : "2026-08-20"])));
  return read;
}

beforeEach(() => {
  for (const f of [...Object.values(store), ...Object.values(passport)]) f.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-22T18:00:00Z")); // 03:00 KST on 23 Oct
});
afterEach(() => vi.useRealTimers());

describe("view=track", () => {
  it("answers schema 1 from its own 72-day read, the board's lane days and the spans of each lane's latest top 20", async () => {
    serve();
    const res = await route("node=beauty&view=track&v=abc123");
    expect(res.status).toBe(200);
    const p = (await res.json()) as TrackRecordPayload;
    expect([p.schema, p.view, p.node, p.newestRead]).toEqual([1, "track", "beauty", "2026-10-21"]);
    expect(p.lanes.map((l) => l.market)).toEqual(["US", "UK", "FR", "ES", "JP"]);
    expect(p.lanes.find((l) => l.market === "ES")!.spikers.map((r) => [r.asin, r.newWithin7])).toEqual([["SPKES", true]]);
    expect(store.getHistory).toHaveBeenCalledWith("beauty", TRACK_READ_DAYS);
    expect(passport.readLaneDays).toHaveBeenCalledWith(["beauty", "beauty/face", "beauty/makeup"]);
    // Spans for the latest top 20 of each lane with 21 or more banked reads: at most 20 a market.
    for (const [node, , asins] of passport.readListingSpans.mock.calls) {
      expect(node).toBe("beauty");
      expect((asins as string[]).length).toBeLessThanOrEqual(20);
    }
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=16200, stale-while-revalidate=86400");
  });

  it("answers 400 for an unknown list", async () => {
    const res = await route("node=beauty%2Fnope&view=track");
    expect(res.status).toBe(400);
  });

  it("answers 503 not_provisioned, uncached, when the slot read or either passport view is missing", async () => {
    const cases: [string, () => void][] = [
      ["slot", () => store.getHistory.mockRejectedValue(new Error("kb_slot history read (US) failed: 42P01 relation does not exist"))],
      ["lane days", () => passport.readLaneDays.mockRejectedValue(new Error("kb_lane_day read failed: Could not find the table 'public.kb_lane_day' in the schema cache"))],
      ["spans", () => passport.readListingSpans.mockRejectedValue(new Error("kb_listing_span read (US) failed: relation \"public.kb_listing_span\" does not exist"))],
    ];
    for (const [, fail] of cases) {
      serve();
      fail();
      const res = await route("node=beauty&view=track");
      expect(res.status).toBe(503);
      expect((await res.json()).kind).toBe("not_provisioned");
      expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
    }
  });

  it("answers 500 failed with no cache header", async () => {
    serve();
    passport.readLaneDays.mockRejectedValue(new Error("kb_lane_day read failed: timeout"));
    const res = await route("node=beauty&view=track");
    expect(res.status).toBe(500);
    expect((await res.json()).kind).toBe("failed");
    expect(res.headers.get("cache-control") ?? "").not.toMatch(/s-maxage|max-age|public/);
  });

  it("keeps the shelf policy on the full ledger and view=events, which read neither passport view", async () => {
    serve();
    for (const qs of ["node=beauty", "node=beauty&view=events"]) {
      const res = await route(qs);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe(SHELF_CACHE_CONTROL);
    }
    expect(passport.readLaneDays).not.toHaveBeenCalled();
    expect(passport.readListingSpans).not.toHaveBeenCalled();
  });

  it("T16 — stays under 120 KB on the root list's fixture (six markets, 64 days)", async () => {
    serve();
    const body = await (await route("node=beauty&view=track")).text();
    expect(body.length).toBeLessThan(120_000);
    expect(body.length).toBeGreaterThan(10_000);
  });
});

describe("trackCacheControl — fresh until the next 07:30 KST, 15 minutes to 6 hours, a day stale", () => {
  const at = (iso: string) => trackCacheControl(Date.parse(iso));
  it("pins the edges", () => {
    expect(at("2026-10-22T18:00:00Z")).toBe("public, s-maxage=16200, stale-while-revalidate=86400"); // 03:00 KST
    expect(at("2026-10-22T22:29:00Z")).toBe("public, s-maxage=900, stale-while-revalidate=86400"); // 07:29 KST
    expect(at("2026-10-22T22:31:00Z")).toBe("public, s-maxage=21600, stale-while-revalidate=86400"); // 07:31 KST
    expect(at("2026-10-23T05:00:00Z")).toBe("public, s-maxage=21600, stale-while-revalidate=86400"); // 14:00 KST
    expect(at("2026-10-22T20:00:00Z")).toBe("public, s-maxage=9000, stale-while-revalidate=86400"); // 05:00 KST
  });
});
