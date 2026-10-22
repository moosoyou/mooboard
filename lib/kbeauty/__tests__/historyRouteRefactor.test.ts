import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { aliasesFrom, brandAttributor } from "../attribution";
import { buildIndex, exposureOf, resolveBrand } from "../bridge";
import { buildHistory, calendarDates, type OwnerRef } from "../history";
import { NODES } from "../nodes";
import type { ShelfCapture, ShelfSlot } from "../shelf";
import { makeShelfResolvers } from "../shelfResolve";
import { KBEAUTY_COMPANIES } from "../universe";

/**
 * Commit (a) of the Track record: the History route's attribution and
 * ownership moved to lib/kbeauty/shelfResolve.ts. Its full ledger and its
 * `view=events` answers must be byte-identical to what the route answered
 * before, on a fixture read with real titles (K-brands of several owners,
 * untitled slots, a market-wide turnover, a reshuffle in Japan). "Before" is
 * the route's resolvers as they stood on main 29c13ea, copied here verbatim.
 */
const store = vi.hoisted(() => ({ getHistory: vi.fn() }));
vi.mock("@/lib/kbeauty/shelfStore.supabase", () => ({ ...store, HISTORY_WINDOW_DAYS: 180 }));

/** The route's resolvers on main 29c13ea, before the move. */
function resolversBefore() {
  const aliases = aliasesFrom(KBEAUTY_COMPANIES);
  const idx = buildIndex(KBEAUTY_COMPANIES);
  const attribute = brandAttributor(aliases);
  const resolve = (brand: string, date: string, market: string): OwnerRef | null => {
    const r = resolveBrand(idx, brand, date, market);
    if (!r) return null;
    return {
      id: r.company.id,
      name: r.company.nameEn,
      ticker: exposureOf(r, market).ticker,
      viaName: r.via?.nameEn,
      pendingViaName: r.pendingVia?.nameEn,
      listed: r.company.listed,
      expression: r.expression,
      ipoStatus: r.company.ipoStatus,
    };
  };
  return { attribute, resolve };
}

const K_TITLES = [
  "medicube Zero Pore Pad 2.0",
  "COSRX Advanced Snail 96 Mucin Power Essence",
  "Anua Heartleaf 77% Soothing Toner",
  "Beauty of Joseon Relief Sun: Rice + Probiotics",
  "SKIN1004 Madagascar Centella Ampoule",
  "LANEIGE Lip Sleeping Mask",
  "Dr.Jart+ Cicapair Tiger Grass Color Correcting Treatment",
  "TIRTIR Mask Fit Red Cushion",
  "Biodance Bio-Collagen Real Deep Mask",
  "innisfree Daily UV Defense Sunscreen",
];

/** A 100-slot ladder: K titles at ranks 1–10 rotated by day, ranks 91–95 untitled, the rest filler shifted by `shift`. */
function ladder(market: string, date: string, i: number, shift: number): ShelfCapture {
  const slots: ShelfSlot[] = Array.from({ length: 100 }, (_, k) => {
    const rank = k + 1;
    if (rank <= 10) {
      const t = (k + i) % K_TITLES.length;
      return { rank, asin: `K${market}${t}`, title: K_TITLES[t] };
    }
    if (rank >= 91 && rank <= 95) return { rank, asin: `BARE${rank}` };
    return { rank, asin: `F${market}${k + shift}`, title: `Filler product ${k + shift}` };
  });
  // Amazon repeats a product across its two pages now and then.
  if (i % 5 === 0) slots[60] = { ...slots[60], asin: slots[2].asin, title: slots[2].title };
  return { marketplace: market, node: "beauty", date, expectedSlots: 100, slots };
}

function fixtureRead() {
  const dates = calendarDates("2026-09-20", "2026-10-12");
  const captures: Record<string, Record<string, ShelfCapture>> = {};
  for (const m of ["US", "UK", "DE", "FR", "ES", "JP"]) {
    captures[m] = {};
    dates.forEach((d, i) => {
      if (m === "DE" && (d === "2026-10-02" || d === "2026-10-03")) return; // not read
      // A market-wide turnover on 8 Oct (40% of the filler swapped in the Western markets); Japan reshuffles alone on 30 Sep.
      const shift = (m !== "JP" && d >= "2026-10-08" ? 40 : 0) + (m === "JP" && d >= "2026-09-30" ? 30 : 0);
      captures[m][d] = ladder(m, d, i, shift);
    });
  }
  const runs = [{ marketplace: "DE", captureDate: "2026-10-02", status: "error", error: "bot_check: automated access" }];
  return { captures, runs, runsTruncated: false, windowDays: 180 };
}

const route = (qs: string) => import("@/app/api/kbeauty/history/route").then((m) => m.GET(new NextRequest(`http://localhost/api/kbeauty/history?${qs}`)));

beforeEach(() => store.getHistory.mockReset());

describe("history route after the shelfResolve move — byte-identical answers", () => {
  it("answers the full ledger exactly as before", async () => {
    const read = fixtureRead();
    store.getHistory.mockResolvedValue(read);
    const res = await route("node=beauty");
    expect(res.status).toBe(200);
    const body = await res.text();
    const { attribute, resolve } = resolversBefore();
    const ledger = buildHistory({ node: "beauty", captures: read.captures, runs: read.runs, attribute, resolve });
    const before = JSON.stringify({ ...ledger, source: "banked", windowDays: read.windowDays, runsTruncated: false, nodes: NODES.map((n) => ({ key: n.key, label: n.label })) });
    expect(body).toBe(before);
    // The fixture exercises what it should: K-brands of several owners, a turnover, a break.
    const parsed = JSON.parse(body);
    expect(parsed.owners.length).toBeGreaterThan(4);
    expect(parsed.marketEvents.map((e: { date: string }) => e.date)).toEqual(["2026-10-08"]);
    expect(parsed.calendar.JP.breaks.map((b: { date: string }) => b.date)).toEqual(["2026-09-30"]);
  });

  it("answers view=events exactly as before", async () => {
    const read = fixtureRead();
    store.getHistory.mockResolvedValue(read);
    const res = await route("node=beauty&view=events");
    const { attribute, resolve } = resolversBefore();
    const ledger = buildHistory({ node: "beauty", captures: read.captures, runs: read.runs, attribute, resolve });
    expect(await res.text()).toBe(JSON.stringify({ node: ledger.node, marketEvents: ledger.marketEvents }));
  });

  it("resolves every brand and owner as the route's own resolvers did", () => {
    const a = makeShelfResolvers();
    const b = resolversBefore();
    for (const t of K_TITLES) for (const m of ["US", "DE", "JP"]) expect(a.attribute(t, m)).toBe(b.attribute(t, m));
    for (const c of KBEAUTY_COMPANIES) for (const br of c.brands ?? []) for (const m of ["US", "UK", "JP"]) expect(a.resolve(br.brand, "2026-10-21", m)).toEqual(b.resolve(br.brand, "2026-10-21", m));
  });
});
