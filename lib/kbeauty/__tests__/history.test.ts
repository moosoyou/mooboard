import { describe, expect, it } from "vitest";
import type { ShelfCapture, ShelfSlot } from "../shelf";
import {
  BARE_TOLERANCE,
  buildHistory,
  calendarDates,
  compareWindows,
  coverageSpan,
  separateMarketEvents,
  type HistoryInput,
  type MarketCalendar,
  type OwnerRef,
  type SeriesDay,
} from "../history";
import { marketWideTurnover, SALE_QUORUM, SALE_QUORUM_MARKETS, TAXONOMY_BREAK_CHURN } from "../shelf";
import { OWNER_CARD_FLOORS, moveLine, ownerRead, shownMove, turnoverCards, turnoversWithin } from "../historyText";
import { RANK_RECALC, SLOT_CHANGE_CAVEAT, snapshotLine } from "../amazonTerms";
import fs from "node:fs";
import path from "node:path";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

/** A full 100-slot ladder. `titled(rank)` supplies titles; undefined = bare.
 *  `shift` slides the ASIN sequence, so a shift of N replaces N ASINs with
 *  ones never seen before — N% churn against an unshifted ladder. */
function ladder(
  market: string,
  date: string,
  titled: (rank: number) => string | undefined,
  opts: { shift?: number; extra?: Partial<ShelfSlot>[]; depth?: number } = {},
): ShelfCapture {
  const depth = opts.depth ?? 100;
  const slots: ShelfSlot[] = Array.from({ length: depth }, (_, i) => {
    const rank = i + 1;
    const asin = `A${String(i + (opts.shift ?? 0)).padStart(3, "0")}`;
    const title = titled(rank);
    return title ? { rank, asin, title } : { rank, asin };
  });
  for (const e of opts.extra ?? []) slots.push(e as ShelfSlot);
  return { marketplace: market, node: "beauty", date, expectedSlots: 100, slots };
}

const OWNERS: Record<string, OwnerRef> = {
  apr: { id: "apr", name: "APR", ticker: "278470.KS", listed: true, expression: "direct" },
  amore: { id: "amore", name: "Amorepacific", ticker: "090430.KS", listed: true, expression: "direct" },
  cosrx: { id: "cosrx", name: "COSRX Inc", listed: false, expression: "none_private" },
};

/** Titles starting with a known brand attribute; COSRX changes hands on 2026-08-05. */
const attribute = (t: string) => (t.startsWith("medicube") ? "medicube" : t.startsWith("COSRX") ? "COSRX" : null);
const resolve = (brand: string, date: string) =>
  brand === "medicube" ? OWNERS.apr : brand === "COSRX" ? (date >= "2026-08-05" ? OWNERS.amore : OWNERS.cosrx) : null;

function input(captures: HistoryInput["captures"], runs: HistoryInput["runs"] = []): HistoryInput {
  return { node: "beauty", captures, runs, attribute, resolve };
}

/** Every slot titled; medicube at ranks 1 and 2, everything else a non-K title. */
const allTitled = (rank: number) => (rank <= 2 ? `medicube item ${rank}` : `Other brand ${rank}`);

describe("calendar — observed means a ladder that passes validation", () => {
  it("labels observed / failed (with the run reason) / unread days distinctly", () => {
    const h = buildHistory(
      input(
        {
          US: {
            "2026-08-01": ladder("US", "2026-08-01", allTitled),
            "2026-08-03": ladder("US", "2026-08-03", allTitled),
          },
        },
        [{ marketplace: "US", captureDate: "2026-08-02", status: "error", error: "short_ladder: 50/100 slots parsed" }],
      ),
    );
    expect(h.window.dates).toEqual(["2026-08-01", "2026-08-02", "2026-08-03"]);
    expect(h.calendar.US.days.map((d) => d.state)).toEqual(["observed", "failed", "observed"]);
    expect(h.calendar.US.days[1].reason).toMatch(/short_ladder/);
    expect(h.calendar.US.observed).toEqual(["2026-08-01", "2026-08-03"]);
  });

  it("treats a banked short ladder as failed, not observed, and a day with no row as unread", () => {
    const short = { ...ladder("US", "2026-08-02", allTitled), slots: ladder("US", "2026-08-02", allTitled).slots.slice(0, 50) };
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", allTitled),
          "2026-08-02": short,
          "2026-08-04": ladder("US", "2026-08-04", allTitled),
        },
      }),
    );
    expect(h.calendar.US.days.map((d) => d.state)).toEqual(["observed", "failed", "unread", "observed"]);
    expect(h.calendar.US.days[1].reason).toMatch(/short_ladder/);
  });

  it("calendarDates is inclusive and skips nothing", () => {
    expect(calendarDates("2026-07-30", "2026-08-02")).toEqual(["2026-07-30", "2026-07-31", "2026-08-01", "2026-08-02"]);
  });
});

describe("tenure — censoring, runs and continuity", () => {
  it("marks a listing present on the first observed day as censored", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", allTitled),
          "2026-08-02": ladder("US", "2026-08-02", allTitled),
        },
      }),
    );
    const apr = h.owners.find((o) => o.id === "apr")!;
    const li = apr.markets.US.listings[0];
    expect(li.censored).toBe(true);
    expect(li.days).toBe(2);
    expect(li.first).toBe("2026-08-01");
    expect(li.onLatest).toBe(true);
    expect(li.current).toBe(2);
  });

  it("a listing that debuts after the first observed day is not censored", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", (r) => `Other brand ${r}`),
          "2026-08-02": ladder("US", "2026-08-02", allTitled),
        },
      }),
    );
    const li = h.owners.find((o) => o.id === "apr")!.markets.US.listings[0];
    expect(li.censored).toBe(false);
    expect(li.first).toBe("2026-08-02");
    expect(li.days).toBe(1);
  });

  it("cuts runs at a gap-spanning pair whose churn exceeds the threshold, but keeps presence exact", () => {
    // Day 1 and day 3 observed, day 2 unread; day 3 rotates 40% of the ladder.
    // medicube stays at ranks 1-2 (asin ids A000/A001 shift too, so pin them).
    const pin = (date: string, shift: number) => {
      const cap = ladder("US", date, (r) => (r > 2 ? `Other brand ${r}` : undefined), { shift });
      cap.slots[0] = { rank: 1, asin: "K1", title: "medicube pad" };
      cap.slots[1] = { rank: 2, asin: "K2", title: "medicube serum" };
      return cap;
    };
    const h = buildHistory(
      input({
        US: { "2026-08-01": pin("2026-08-01", 0), "2026-08-03": pin("2026-08-03", 40) },
      }),
    );
    expect(h.calendar.US.breaks).toEqual([{ date: "2026-08-03", kind: "continuity_unobservable", churn: expect.closeTo(0.4, 2) }]);
    const li = h.owners.find((o) => o.id === "apr")!.markets.US.listings[0];
    expect(li.days).toBe(2); // presence is exact on both days
    expect(li.longest).toBe(1); // but no run is credited across the break
    expect(li.current).toBe(1);
  });

  it("classifies a calendar-adjacent high-churn pair as a reshuffle", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", allTitled),
          "2026-08-02": ladder("US", "2026-08-02", allTitled, { shift: 30 }),
        },
      }),
    );
    expect(h.calendar.US.breaks[0].kind).toBe("reshuffle");
  });

  it("credits a run across an unread day when churn is low — presence on both sides is the observation", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", allTitled),
          "2026-08-03": ladder("US", "2026-08-03", allTitled),
          "2026-08-04": ladder("US", "2026-08-04", allTitled),
        },
      }),
    );
    const li = h.owners.find((o) => o.id === "apr")!.markets.US.listings[0];
    expect(li.longest).toBe(3);
    expect(h.calendar.US.days[1].state).toBe("unread");
  });

  it("dedupes an ASIN Amazon lists at two ranks to its best rank", () => {
    const cap = ladder("US", "2026-08-01", allTitled);
    cap.slots[59] = { rank: 60, asin: "A000", title: "medicube item 1" }; // same ASIN as rank 1
    const h = buildHistory(input({ US: { "2026-08-01": cap } }));
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.listingCount).toBe(2);
    expect(us.slotDays).toBe(2);
    expect(us.listings.find((l) => l.asin === "A000")!.peak).toBe(1);
  });
});

describe("hero share — a bound only when the bound is established", () => {
  it("establishes the bound when no bare slot outranks the window hero", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", (r) => (r <= 2 ? `medicube item ${r}` : r > 90 ? undefined : `Other ${r}`)),
        },
      }),
    );
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.boundDays).toBe(1);
    expect(us.observed).toBe(1);
    // weights 100 and 99 → hero share 100/199
    expect(us.heroShare).toBeCloseTo(100 / 199, 6);
  });

  it("does not establish the bound when a bare slot sits above the hero", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", (r) => (r === 1 ? undefined : r <= 3 ? `medicube item ${r}` : `Other ${r}`)),
        },
      }),
    );
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.boundDays).toBe(0);
    expect(us.heroShare).not.toBeNull();
  });

  it("does not establish the bound when heroes rotate above a persistent bare slot", () => {
    // Three listings take turns at #5 while a never-titled ASIN sits at #35
    // every day. Each DAY's best outranks the bare slot, but the WINDOW hero
    // holds #5 on only a third of the days — on the others the bare slot
    // outranks it, so a hidden listing could out-weigh the printed hero.
    const caps: Record<string, ShelfCapture> = {};
    for (let i = 0; i < 9; i++) {
      const date = `2026-08-${String(i + 1).padStart(2, "0")}`;
      const cap = ladder("US", date, (r) => (r === 35 ? undefined : `Other ${r}`));
      cap.slots[4] = { rank: 5, asin: `K${i % 3}`, title: `medicube rotating ${i % 3}` };
      cap.slots[34] = { rank: 35, asin: "BARE00001" };
      caps[date] = cap;
    }
    const h = buildHistory(input({ US: caps }));
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.listingCount).toBe(3);
    expect(us.heroShare).toBeCloseTo(1 / 3, 6);
    expect(us.boundDays).toBe(3); // only the days the window hero itself held #5
    expect(us.observed).toBe(9);
  });

  it("does not establish the bound on observed days the owner is absent while a bare slot exists", () => {
    const caps: Record<string, ShelfCapture> = {
      "2026-08-01": ladder("US", "2026-08-01", (r) => (r <= 2 ? `medicube item ${r}` : r === 3 ? undefined : `Other ${r}`)),
      "2026-08-02": ladder("US", "2026-08-02", (r) => (r === 1 ? undefined : `Other ${r}`)),
    };
    const h = buildHistory(input({ US: caps }));
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.presenceDays).toBe(1);
    expect(us.observed).toBe(2);
    expect(us.boundDays).toBe(1);
  });

  it("states no share for a single visible listing", () => {
    const h = buildHistory(
      input({ US: { "2026-08-01": ladder("US", "2026-08-01", (r) => (r === 1 ? "medicube only" : `Other ${r}`)) } }),
    );
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.listingCount).toBe(1);
    expect(us.heroShare).toBeNull();
  });
});

describe("bareBest — the per-day best bare rank the bound is tested against (Release 2)", () => {
  it("equals the minimum bare rank of each observed day, null when no slot was bare", () => {
    const caps: Record<string, ShelfCapture> = {
      "2026-08-01": ladder("US", "2026-08-01", (r) => (r === 35 || r === 80 ? undefined : r <= 2 ? `medicube ${r}` : `Other ${r}`)),
      "2026-08-02": ladder("US", "2026-08-02", allTitled),
      "2026-08-03": ladder("US", "2026-08-03", (r) => (r >= 61 ? undefined : `Other ${r}`)),
    };
    const h = buildHistory(input({ US: caps }));
    expect(h.backdrop.US.map((d) => [d.date, d.bareBest, d.bare])).toEqual([
      ["2026-08-01", 35, 2],
      ["2026-08-02", null, 0],
      ["2026-08-03", 61, 40],
    ]);
  });

  it("keeps boundDays and heroShare exactly as before — bareBest is the same minimum, exported", () => {
    const caps: Record<string, ShelfCapture> = {};
    for (let i = 0; i < 9; i++) {
      const date = `2026-08-${String(i + 1).padStart(2, "0")}`;
      const cap = ladder("US", date, (r) => (r === 35 ? undefined : `Other ${r}`));
      cap.slots[4] = { rank: 5, asin: `K${i % 3}`, title: `medicube rotating ${i % 3}` };
      cap.slots[34] = { rank: 35, asin: "BARE00001" };
      caps[date] = cap;
    }
    const h = buildHistory(input({ US: caps }));
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.heroShare).toBeCloseTo(1 / 3, 6);
    expect(us.boundDays).toBe(3);
    // The same days, re-derived from the exported field: the hero below bareBest.
    const hero = us.listings[0];
    const recomputed = h.backdrop.US.filter((d, i) => d.bareBest == null || (hero.ranks[i] != null && hero.ranks[i]! < d.bareBest)).length;
    expect(recomputed).toBe(us.boundDays);
    expect(h.backdrop.US.every((d) => d.bareBest === 35)).toBe(true);
  });
});

describe("ownership — credited per day to the owner true on that day", () => {
  it("splits a brand's slot-days across an era boundary", () => {
    const titled = (r: number) => (r === 1 ? "COSRX snail" : `Other ${r}`);
    const h = buildHistory(
      input({
        US: {
          "2026-08-04": ladder("US", "2026-08-04", titled),
          "2026-08-05": ladder("US", "2026-08-05", titled),
          "2026-08-06": ladder("US", "2026-08-06", titled),
        },
      }),
    );
    const before = h.owners.find((o) => o.id === "cosrx")!;
    const after = h.owners.find((o) => o.id === "amore")!;
    expect(before.markets.US.slotDays).toBe(1);
    expect(after.markets.US.slotDays).toBe(2);
    expect(h.backdrop.US.map((b) => b.owners)).toEqual([{ cosrx: 1 }, { amore: 1 }, { amore: 1 }]);
    // Each owner's view marks the other owner's days as "elsewhere", never as
    // absence, and censoring/first-seen follow the ladder, not the owner.
    const priorView = before.markets.US.listings[0];
    const nextView = after.markets.US.listings[0];
    expect(priorView.elsewhere).toEqual([1, 2]);
    expect(nextView.elsewhere).toEqual([0]);
    expect(nextView.censored).toBe(true);
    expect(nextView.first).toBe("2026-08-04");
    expect(nextView.days).toBe(2);
  });

  it("files an attributed brand the map cannot place under an explicit unresolved owner", () => {
    const h = buildHistory({
      node: "beauty",
      captures: { US: { "2026-08-01": ladder("US", "2026-08-01", (r) => (r === 1 ? "medicube x" : `Other ${r}`)) } },
      runs: [],
      attribute,
      resolve: () => null,
    });
    expect(h.owners[0].id).toBe("unresolved");
    expect(h.owners[0].expression).toBe("unresolved");
  });
});

describe("backdrop and blindness", () => {
  it("counts attributed and bare slots per day and flags an incomplete top-30", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", (r) => (r <= 2 ? `medicube ${r}` : r === 20 || r > 80 ? undefined : `Other ${r}`)),
        },
      }),
    );
    const b = h.backdrop.US[0];
    expect(b.k).toBe(2);
    expect(b.k30).toBe(2);
    expect(b.bare).toBe(21);
    expect(b.bare30).toBe(1);
    expect(b.top30Complete).toBe(false);
    expect(h.blindByBand["81-100"]).toBe(100);
    expect(h.blindByBand["1-30"]).toBeCloseTo(3.3, 1);
    expect(h.attributedSlotDays).toBe(2);
    expect(h.totalSlotDays).toBe(100);
  });

  it("keeps the top-30 exact when Amazon repeats an ASIN inside it", () => {
    const cap = ladder("US", "2026-08-01", allTitled);
    cap.slots[9] = { rank: 10, asin: "A000", title: "medicube item 1" }; // same ASIN as rank 1
    const h = buildHistory(input({ US: { "2026-08-01": cap } }));
    expect(h.backdrop.US[0].top30Complete).toBe(true);
    expect(h.backdrop.US[0].bare30).toBe(0);
  });

  it("extends the window to a day on which every lane failed", () => {
    const h = buildHistory(
      input({ US: { "2026-08-01": ladder("US", "2026-08-01", allTitled) } }, [
        { marketplace: "US", captureDate: "2026-08-02", status: "error", error: "empty: capture returned no slots" },
      ]),
    );
    expect(h.window.dates).toEqual(["2026-08-01", "2026-08-02"]);
    expect(h.calendar.US.days[1]).toEqual({ date: "2026-08-02", state: "failed", reason: "empty: capture returned no slots" });
  });

  it("returns an empty ledger, not a throw, when nothing is banked", () => {
    const h = buildHistory(input({}));
    expect(h.owners).toEqual([]);
    expect(h.window.dates).toEqual([]);
  });
});

describe("compareWindows — medians, withheld when coverage differs", () => {
  const day = (i: number, slots: number, best: number | null, bare: number): SeriesDay => ({ date: `2026-08-${String(i + 1).padStart(2, "0")}`, slots, best, bare });

  it("needs fourteen observed days", () => {
    expect(compareWindows(Array.from({ length: 13 }, (_, i) => day(i, 1, 5, 3)))).toBeNull();
  });

  it("compares medians when bare-slot means are within tolerance", () => {
    const s = [...Array.from({ length: 7 }, (_, i) => day(i, 2, 10, 3)), ...Array.from({ length: 7 }, (_, i) => day(i + 7, 3, 4, 4))];
    const c = compareWindows(s)!;
    expect(c.comparable).toBe(true);
    expect(c.slotsPrior).toBe(2);
    expect(c.slotsLast).toBe(3);
    expect(c.bestPrior).toBe(10);
    expect(c.bestLast).toBe(4);
    expect(c.reason).toBeUndefined();
  });

  it("flags the comparison when bare slots moved by the tolerance or more", () => {
    const s = [...Array.from({ length: 7 }, (_, i) => day(i, 2, 10, 3)), ...Array.from({ length: 7 }, (_, i) => day(i + 7, 1, 12, 3 + BARE_TOLERANCE))];
    const c = compareWindows(s)!;
    expect(c.comparable).toBe(false);
    expect(c.reason).toMatch(/untitled slots/);
  });

  it("withholds the whole comparison when a continuity break falls inside the fourteen days", () => {
    const s = Array.from({ length: 14 }, (_, i) => day(i, 2, 5, 3));
    const c = compareWindows(s, [{ date: s[9].date, kind: "reshuffle", churn: 0.4 }])!;
    expect(c.comparable).toBe(false);
    expect(c.reason).toMatch(/reshuffled on 2026-08-10/);
    // A break before the window does not affect it.
    expect(compareWindows(s, [{ date: "2026-07-01", kind: "reshuffle", churn: 0.4 }])!.comparable).toBe(true);
  });

  it("withholds the best-rank median when a window has fewer than four days present", () => {
    const s = [...Array.from({ length: 7 }, (_, i) => day(i, i < 3 ? 1 : 0, i < 3 ? 8 : null, 3)), ...Array.from({ length: 7 }, (_, i) => day(i + 7, 1, 6, 3))];
    const c = compareWindows(s)!;
    expect(c.bestPrior).toBeNull();
    expect(c.bestLast).toBe(6);
    expect(c.reason).toMatch(/fewer than 4/);
  });
});

/**
 * The owner read-out must never assert what the company's own record denies.
 * Craver declares `ipoState: "exploring"` — "own Japan listing plan reported" —
 * yet its brands resolve to `ipo_pending` because GOODAI, its parent, filed.
 * The sentence said "Private with an IPO in preparation" with no way to name
 * the filer, so a reader took it as Craver's own listing.
 */
describe("ownerRead names the entity a claim actually belongs to", () => {
  const market = {
    marketplace: "JP",
    presenceDays: 10,
    observed: 10,
    listingCount: 2,
    durable: 1,
    transient: 0,
    best: 12,
    slotDays: 20,
    bareLatest: 3,
    heroShare: 0.6,
    boundDays: 10,
    series: [],
    breaks: [],
    listings: [],
    latestSlots: 2,
  } as unknown as Parameters<typeof ownerRead>[0]["markets"][string];

  const owner = (extra: Record<string, unknown>) =>
    ({
      id: "craver",
      name: "Craver Corporation",
      listed: false,
      brands: ["SKIN1004"],
      markets: { JP: market },
      ...extra,
    }) as unknown as Parameters<typeof ownerRead>[0];

  it("says whose filing it is when the state was inherited", () => {
    const r = ownerRead(owner({ expression: "ipo_pending", pendingViaName: "GOODAI GLOBAL INC." }), "Beauty · Top 100");
    expect(r.cannot).toContain("GOODAI GLOBAL INC. is the entity preparing to list, not this owner");
  });

  it("keeps the plain sentence when the owner filed on its own account", () => {
    const r = ownerRead(owner({ expression: "ipo_pending" }), "Beauty · Top 100");
    expect(r.cannot).toContain("Private with an IPO in preparation");
    expect(r.cannot).not.toContain("not this owner");
  });

  it("says on every card what a change in slots can come from (framing point 2): its Watch line reads the 7 vs 7", () => {
    const r = ownerRead(owner({ expression: "direct", ticker: "001040.KS", viaName: "CJ Corp" }), "Beauty · Top 100");
    // After the rank and floor sentences, before the ownership clause.
    expect(r.cannot).toContain(`printed without\u00a0≥. ${SLOT_CHANGE_CAVEAT} Consolidated into 001040.KS via CJ Corp;`);
    expect(r.cannot.split("it does not show that K-brands sold more").length - 1).toBe(1);
    // The floor sentence is amazonTerms' (floorSentence), naming what the card prints with ≥ — slots and titled listings — and
    // then its day counts, printed bare and floors too: an owner's day with its listings untitled or missed is not counted.
    // Days read ("84 / 84 days read") are exact and not named.
    expect(r.cannot).toContain(`${OWNER_CARD_FLOORS} `);
    expect(r.cannot).toContain(
      "Every slot and listing count is a floor\u00a0(≥): untitled slots and titles the matcher misses are not counted. Days present and top-10 listing-days are floors for the same reasons, printed without\u00a0≥.",
    );
    expect(r.cannot).not.toContain("Every count is a floor");
    expect(r.cannot).not.toMatch(/days read are floors|days read (is|are) a floor/);
  });

  it("names the card's own figures by History's window, never \"top-10 days\", and leaves \"track record\" to Shelf · Track record", () => {
    const r = ownerRead(owner({ expression: "direct", ticker: "001040.KS", viaName: "CJ Corp" }), "Beauty · Top 100");
    // The card's stat prints "243 top-10 listing-days" (a sum over listings, which can exceed the days read): its Cannot say names that figure,
    // and the window it counts over ("up to" 180 days: the bank began on 26 Jul); "track record" names the Track record's figures alone.
    // Top-10 listing-days sum over listings, so they do not "count reads": both figures are counted over the window's reads.
    expect(r.cannot).toContain("each read is a snapshot; days present and top-10 listing-days are counted over History's window of up to 180 days of reads, and neither is sales.");
    expect(r.cannot).not.toMatch(/180-day/);
    expect(r.cannot).not.toMatch(/count reads|still not sales/);
    expect(r.cannot).toContain("recalculated about hourly from sales, recent ones weighted more, and read here once a day at 07:00 KST");
    // The clause is RANK_RECALC itself, as RANK_SHORT and MOVE_CAVEAT build it — never a local copy.
    expect(r.cannot).toContain(`(Amazon Beauty · Top 100), ${RANK_RECALC}, and read here once a day at 07:00 KST`);
    expect(read("lib/kbeauty/historyText.ts")).not.toMatch(/recalculated about hourly/);
    expect(r.cannot).not.toMatch(/track record/i);
    expect(r.cannot).not.toMatch(/top-10 days/);
    expect(read("components/kbeauty/ShelfHistoryPanel.tsx")).toContain("${mk.top10Days} top-10 listing-days");
    // Shelf · Today points at the Track record in the words that view prints (its lede: how often each listing held a slot, and how high).
    expect(snapshotLine("07:20 KST")).toBe("One read a day at 07:20 KST: a snapshot of a ranking Amazon recalculates about hourly. The track record (how often each listing held a slot over the last 30 days of reads, and how high) is in Shelf\u00a0·\u00a0Track record.");
    expect(snapshotLine("07:00 KST")).not.toMatch(/presence|top-10 days/);
    expect(snapshotLine("07:00 KST")).not.toMatch(/listing-days|Shelf · History/);
  });

  it("names the ancestor a consolidating ticker belongs to", () => {
    const r = ownerRead(
      owner({ expression: "direct", ticker: "001040.KS", viaName: "CJ Corp" }),
      "Beauty · Top 100",
    );
    expect(r.cannot).toContain("001040.KS via CJ Corp");
  });

  it("names the scope of the transient count: every market's listings, as in Shows — never the main market's sentence alone", () => {
    // France holds 7 listings (4 transient), Spain 9 (8): 12 of 16 across the two, more than France's own 7.
    const fr = { ...market, marketplace: "FR", listingCount: 7, transient: 4, slotDays: 30 };
    const es = { ...market, marketplace: "ES", listingCount: 9, transient: 8, slotDays: 10 };
    const two = ownerRead(owner({ expression: "direct", markets: { FR: fr, ES: es } }), "Beauty · Top 100");
    expect(two.watch).toContain("Across 2 markets, 12 of ≥16 titled listings at ≤\u00a025% residency.");
    const one = ownerRead(owner({ expression: "direct", markets: { FR: fr } }), "Beauty · Top 100");
    expect(one.watch).toContain("In Amazon France, 4 of ≥7 titled listings at ≤\u00a025% residency.");
    // One rule in the card: the listings total is a floor (≥) wherever it prints, its parts bare.
    expect(one.shows).toMatch(/: ≥7 titled listings, \d+ durable \(/);
  });

  it("names the whole when every titled listing is transient: never \"1 of ≥1 titled listing\"", () => {
    // Mediheal on History (Beauty), 22 Oct: one titled listing in Amazon Japan, transient.
    const jp1 = { ...market, marketplace: "JP", listingCount: 1, transient: 1, slotDays: 3 };
    const single = ownerRead(owner({ expression: "direct", markets: { JP: jp1 } }), "Beauty · Top 100");
    // Worded from the floored count in Shows ("≥1 titled listing"): the one seen, never "its only" or "single visible".
    expect(single.shows).toContain(": ≥1 titled listing, ");
    expect(single.watch).toContain("In Amazon Japan, the one titled listing seen is at ≤\u00a025% residency.");
    expect(single.watch).toContain("One titled listing seen in Amazon Japan.");
    expect(single.watch).not.toMatch(/1 of ≥1|its only|single visible/);
    const fr = { ...market, marketplace: "FR", listingCount: 3, transient: 3, slotDays: 6 };
    const es = { ...market, marketplace: "ES", listingCount: 2, transient: 2, slotDays: 4 };
    const all = ownerRead(owner({ expression: "direct", markets: { FR: fr, ES: es } }), "Beauty · Top 100");
    expect(all.watch).toContain("Across 2 markets, all ≥5 titled listings at ≤\u00a025% residency.");
    // "≥" and "≤" never end a line apart from their figure: a no-break space after each in the card's prose.
    expect(all.shows).toContain("(≥\u00a075% residency and on the latest read day)");
    expect(`${all.shows} ${all.watch}`).not.toMatch(/[≥≤] /);
  });
});

describe("turnoversWithin — a whole-window figure names the turnovers its days span", () => {
  const ev = (date: string) => ({ date });
  it("names each turnover from the first day to the last, both counted, and nothing outside them", () => {
    expect(turnoversWithin([ev("2026-10-08")], "2026-07-26", "2026-10-21")).toBe("the market-wide turnover of 8 Oct");
    expect(turnoversWithin([ev("2026-10-10"), ev("2026-10-08"), ev("2026-10-08")], "2026-10-08", "2026-10-10")).toBe("the market-wide turnovers of 8 Oct and 10 Oct");
    expect(turnoversWithin([ev("2026-10-08")], "2026-10-09", "2026-10-21")).toBeNull();
    expect(turnoversWithin([ev("2026-10-08")], "2026-09-01", "2026-10-07")).toBeNull();
    expect(turnoversWithin(null, "2026-09-01", "2026-10-21")).toBeNull();
  });
});

describe("shownMove — a 7 vs 7 is shown only where it is a reading", () => {
  const day = (i: number, slots: number) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, slots, best: slots ? 40 : null, bare: 0 });
  const m = (slots: (i: number) => number) => ({ marketplace: "US", series: Array.from({ length: 14 }, (_, i) => day(i, slots(i))), breaks: [] }) as unknown as Parameters<typeof shownMove>[0];

  it("leaves out 0 → 0: an owner with no slot in either window did not move", () => {
    expect(shownMove(m(() => 0))).toBeNull();
    expect(moveLine(m(() => 0))).toBeNull();
  });

  it("keeps a move into or out of the ladder", () => {
    expect(shownMove(m((i) => (i < 7 ? 0 : 2)))).toMatchObject({ slotsPrior: 0, slotsLast: 2 });
    expect(moveLine(m((i) => (i < 7 ? 2 : 0)))).toMatch(/^Amazon US: ≥2 → 0 slots a day \(medians\)/);
  });
});

/**
 * A market that joined a node late is not a market that failed. Japan joined
 * the root node on 2026-09-20 while the others go back to July; drawn over the
 * shared window, its first eight weeks read as "not read" — hatched in the
 * caution colour and counted against its coverage.
 *
 * The start is DECLARED on the node, not inferred from the calendar: a genuinely
 * failed early day whose run row is missing looks exactly like a day nobody
 * collected, so inference hid real failures and flattered coverage.
 */
describe("coverage span", () => {
  const dates = ["2026-09-18", "2026-09-19", "2026-09-20", "2026-09-21"];

  it("counts from the declared start", () => {
    expect(coverageSpan(dates, "2026-09-20")).toEqual(["2026-09-20", "2026-09-21"]);
  });

  it("is the whole window when the market has no declared start", () => {
    expect(coverageSpan(dates, undefined)).toEqual(dates);
  });

  it("declares Japan's late start on the root node and nothing it did not do", async () => {
    const { collectedSince } = await import("../nodes");
    expect(collectedSince("beauty", "JP")).toBe("2026-09-20");
    for (const m of ["US", "UK", "DE", "FR", "ES"]) expect(collectedSince("beauty", m), m).toBeUndefined();
    // Every market on the newer nodes started with the node itself.
    for (const m of ["US", "JP"]) expect(collectedSince("beauty/face", m), m).toBeUndefined();
  });
});

/**
 * The strip's blue line is `kt`, not `k`. `k` counts every attributed K-brand
 * slot whoever owns it; drawn in the colour that means "you can buy it", it
 * overstated the buyable shelf by half or more in three markets on live data.
 */
describe("backdrop — the buyable part of the K-brand count", () => {
  const withCosrx = (rank: number) =>
    rank <= 2 ? `medicube item ${rank}` : rank === 3 ? "COSRX snail essence" : `Other brand ${rank}`;

  it("counts only slots whose owner is listed (direct or diluted)", () => {
    const h = buildHistory(input({ US: { "2026-08-01": ladder("US", "2026-08-01", withCosrx) } }));
    const day = h.backdrop.US[0];
    expect(day.k).toBe(3); // medicube ×2 + COSRX
    expect(day.kt).toBe(2); // COSRX was privately held on this date
  });

  it("follows ownership through time — the same slot becomes buyable when its owner does", () => {
    const h = buildHistory(input({ US: { "2026-08-06": ladder("US", "2026-08-06", withCosrx) } }));
    expect(h.backdrop.US[0].kt).toBe(3); // Amorepacific, listed, owns COSRX from 2026-08-05
  });

  it("never exceeds the total it is part of", () => {
    const h = buildHistory(
      input({
        US: {
          "2026-08-01": ladder("US", "2026-08-01", withCosrx),
          "2026-08-06": ladder("US", "2026-08-06", withCosrx),
        },
      }),
    );
    for (const d of h.backdrop.US) expect(d.kt).toBeLessThanOrEqual(d.k);
  });
});

/**
 * The fold reads each slot on its own marketplace. A brand whose rights are
 * split by territory (Physiogel: LG H&H's in Asia-Pacific and North America
 * only) is a K-brand slot inside the territory and an ordinary slot outside —
 * never "parent not established", which would still count it.
 */
describe("territory — the fold passes each slot's marketplace to both gates", () => {
  it("counts the same listing on US and not on DE", async () => {
    const { aliasesFrom, brandAttributor } = await import("../attribution");
    const { buildIndex, resolveBrand } = await import("../bridge");
    const { KBEAUTY_COMPANIES } = await import("../universe");
    const idx = buildIndex(KBEAUTY_COMPANIES);
    const attr = brandAttributor(aliasesFrom(KBEAUTY_COMPANIES));
    const seen: string[] = [];
    const titledP = (rank: number) => (rank === 1 ? "Physiogel Daily Moisture Therapy Cream 150ml" : `Other brand ${rank}`);
    const h = buildHistory({
      node: "beauty",
      captures: {
        US: { "2026-10-07": ladder("US", "2026-10-07", titledP) },
        DE: { "2026-10-07": ladder("DE", "2026-10-07", titledP) },
      },
      runs: [],
      attribute: (t, m) => attr(t, m),
      resolve: (brand, date, m) => {
        seen.push(`${brand} ${m}`);
        const r = resolveBrand(idx, brand, date, m);
        return r ? { id: r.company.id, name: r.company.nameEn, listed: r.company.listed, expression: r.expression } : null;
      },
    });
    expect(h.attributedSlotDays).toBe(1);
    const lg = h.owners.find((o) => o.id === "lg-hnh")!;
    expect(Object.keys(lg.markets)).toEqual(["US"]);
    expect(h.owners.some((o) => o.id === "unresolved")).toBe(false);
    expect(seen).toEqual(["Physiogel US"]);
  });
});

/**
 * A market-wide sale day is not a reshuffle (history.ts rule 2). The shapes
 * below are the banked ones: on the read of 8 Oct 2026 (07:00 KST, 22:00 UTC
 * on 7 Oct, at the end of Amazon's 6–7 Oct Prime Big Deal Days) the
 * Beauty top 100 turned over US 47%, UK 42%, DE 35%, FR 28%, ES 38% from
 * 7 Oct, and no Western Beauty ladder had crossed 25% on any earlier banked
 * day; Facial skin care US 35%, UK 33%, DE 26%, ES 29%, with France not read
 * on 7 or 8 Oct; Japan was read on 6 and 7 Oct (6%) and not on 8 Oct.
 */
describe("market events — a sale day across the Western markets is not a reshuffle", () => {
  const FROM = "2026-09-24";
  const EVE = "2026-10-07";
  const SALE = "2026-10-08";
  /** medicube K1/K2 pinned at ranks 1–2 every day; the other 98 slide by `shift`
   *  from `on`, so the pair (on − 1, on) turns over exactly shift%. */
  const pinned = (market: string, date: string, shift: number): ShelfCapture => {
    const cap = ladder(market, date, (r) => (r > 2 ? `Other brand ${r}` : undefined), { shift });
    cap.slots[0] = { rank: 1, asin: "K1", title: "medicube pad" };
    cap.slots[1] = { rank: 2, asin: "K2", title: "medicube serum" };
    return cap;
  };
  /** One market read every day of [from, to] except `skip`; turnover `pct` on each day of `turns`. */
  const lane = (market: string, from: string, to: string, turns: Record<string, number>, skip: string[] = []) => {
    const out: Record<string, ShelfCapture> = {};
    let shift = 0;
    for (const d of calendarDates(from, to)) {
      shift += turns[d] ?? 0;
      if (!skip.includes(d)) out[d] = pinned(market, d, shift);
    }
    return out;
  };
  const westernSale = (churn: Record<string, number>, extra: HistoryInput["captures"] = {}) =>
    buildHistory(
      input({
        ...Object.fromEntries(Object.entries(churn).map(([m, c]) => [m, lane(m, FROM, SALE, { [SALE]: c })])),
        ...extra,
      }),
    );
  const BEAUTY = { US: 47, UK: 42, DE: 35, FR: 28, ES: 38 };

  it("reads the real 8 Oct Beauty shape as one market event: no break, no run cut, the 7-vs-7 comparable", () => {
    const h = westernSale(BEAUTY, { JP: lane("JP", FROM, "2026-10-07", { "2026-10-07": 6 }) });
    expect(h.marketEvents).toEqual([
      { kind: "market_event", date: SALE, from: EVE, markets: ["US", "UK", "DE", "FR", "ES"], churn: { US: 0.47, UK: 0.42, DE: 0.35, FR: 0.28, ES: 0.38 } },
    ]);
    for (const m of [...SALE_QUORUM_MARKETS, "JP"]) expect(h.calendar[m].breaks, m).toEqual([]);
    const apr = h.owners.find((o) => o.id === "apr")!;
    for (const m of SALE_QUORUM_MARKETS) {
      const mk = apr.markets[m];
      expect(mk.breaks, m).toEqual([]);
      // 15 observed days, 24 Sep–8 Oct: the run is not cut on the sale day.
      for (const li of mk.listings) expect([li.longest, li.current], `${m} ${li.asin}`).toEqual([15, 15]);
      const c = compareWindows(mk.series, mk.breaks)!;
      expect(c.comparable, m).toBe(true);
      expect(c.reason).toBeUndefined();
    }
  });

  it("reads the real 8 Oct Facial skin care shape the same way, France unread on 7–8 Oct", () => {
    const h = westernSale({ US: 35, UK: 33, DE: 26, ES: 29 }, { FR: lane("FR", FROM, SALE, {}, ["2026-10-07", SALE]), JP: lane("JP", FROM, "2026-10-07", {}, ["2026-10-04", "2026-10-06"]) });
    expect(h.marketEvents).toEqual([{ kind: "market_event", date: SALE, from: EVE, markets: ["US", "UK", "DE", "ES"], churn: { US: 0.35, UK: 0.33, DE: 0.26, ES: 0.29 } }]);
    for (const m of h.markets) expect(h.calendar[m].breaks, m).toEqual([]);
  });

  it("before the fold's cross-market step, each market's own calendar still sees the turnover — the step lifts exactly those", () => {
    const h = westernSale(BEAUTY);
    const own: Record<string, MarketCalendar> = Object.fromEntries(
      h.markets.map((m) => [m, { ...h.calendar[m], breaks: [{ date: SALE, kind: "reshuffle" as const, churn: h.marketEvents[0].churn[m] }] }]),
    );
    const frozen = JSON.stringify(own);
    const r = separateMarketEvents(own);
    expect(r.events.map((e) => e.date)).toEqual([SALE]);
    for (const m of h.markets) expect(r.calendar[m].breaks).toEqual([]);
    expect(JSON.stringify(own)).toBe(frozen); // pure: the input is not touched
  });

  it("keeps a single-market turnover a reshuffle that cuts the run", () => {
    const h = westernSale({ US: 30, UK: 5, DE: 5, FR: 5, ES: 5 });
    expect(h.marketEvents).toEqual([]);
    expect(h.calendar.US.breaks).toEqual([{ date: SALE, kind: "reshuffle", churn: expect.closeTo(0.3, 6) }]);
    for (const m of ["UK", "DE", "FR", "ES"]) expect(h.calendar[m].breaks).toEqual([]);
    const us = h.owners.find((o) => o.id === "apr")!.markets.US;
    expect(us.listings[0].longest).toBe(14);
    expect(us.listings[0].current).toBe(1);
    expect(compareWindows(us.series, us.breaks)!.reason).toMatch(/reshuffled on 2026-10-08/);
  });

  it(`keeps a two-market turnover as two breaks — the quorum is ${SALE_QUORUM}`, () => {
    const h = westernSale({ US: 30, UK: 40, DE: 5, FR: 5, ES: 5 });
    expect(h.marketEvents).toEqual([]);
    expect(h.calendar.US.breaks.map((b) => b.kind)).toEqual(["reshuffle"]);
    expect(h.calendar.UK.breaks.map((b) => b.kind)).toEqual(["reshuffle"]);
  });

  it("makes three markets past the threshold an event of those three; the two below it are not named", () => {
    const h = westernSale({ US: 30, UK: 40, DE: 26, FR: 10, ES: 12 });
    expect(h.marketEvents).toEqual([{ kind: "market_event", date: SALE, from: EVE, markets: ["US", "UK", "DE"], churn: { US: 0.3, UK: 0.4, DE: 0.26 } }]);
    for (const m of SALE_QUORUM_MARKETS) expect(h.calendar[m].breaks).toEqual([]);
  });

  it(`counts only turnover past ${TAXONOMY_BREAK_CHURN * 100}% — exactly at it is not a break, so not toward the quorum`, () => {
    const h = westernSale({ US: 30, UK: 40, DE: TAXONOMY_BREAK_CHURN * 100, FR: 10, ES: 10 });
    expect(h.marketEvents).toEqual([]);
    expect(h.calendar.DE.breaks).toEqual([]);
    expect(h.calendar.US.breaks).toHaveLength(1);
  });

  it("needs the same day: three markets past the threshold on three different days are three breaks", () => {
    const h = buildHistory(
      input({
        US: lane("US", FROM, SALE, { "2026-10-06": 30 }),
        UK: lane("UK", FROM, SALE, { "2026-10-07": 30 }),
        DE: lane("DE", FROM, SALE, { [SALE]: 30 }),
      }),
    );
    expect(h.marketEvents).toEqual([]);
    expect(["US", "UK", "DE"].map((m) => h.calendar[m].breaks.map((b) => b.date))).toEqual([["2026-10-06"], ["2026-10-07"], [SALE]]);
  });

  it("never counts Japan toward the quorum, and reads Japan by its own turnover on a Western sale day", () => {
    const two = buildHistory(
      input({ US: lane("US", FROM, SALE, { [SALE]: 40 }), UK: lane("UK", FROM, SALE, { [SALE]: 40 }), JP: lane("JP", FROM, SALE, { [SALE]: 40 }) }),
    );
    expect(two.marketEvents).toEqual([]);
    for (const m of ["US", "UK", "JP"]) expect(two.calendar[m].breaks.map((b) => b.kind), m).toEqual(["reshuffle"]);

    const five = westernSale(BEAUTY, { JP: lane("JP", FROM, SALE, { [SALE]: 40 }) });
    expect(five.marketEvents[0].markets).toEqual(["US", "UK", "DE", "FR", "ES"]);
    expect(five.calendar.JP.breaks).toEqual([{ date: SALE, kind: "reshuffle", churn: expect.closeTo(0.4, 6) }]);
    expect(five.owners.find((o) => o.id === "apr")!.markets.JP.listings[0].current).toBe(1);
  });

  it("keeps a gap-spanning turnover a break even across a sale day — the turnover is spread over days nobody read", () => {
    // France unread on 7–8 Oct, then read on 9 Oct 40% away from 6 Oct.
    const h = westernSale(
      { US: 47, UK: 42, DE: 35, ES: 38 },
      { FR: lane("FR", FROM, "2026-10-09", { [SALE]: 40 }, ["2026-10-07", SALE]) },
    );
    expect(h.marketEvents.map((e) => e.markets)).toEqual([["US", "UK", "DE", "ES"]]);
    expect(h.calendar.FR.breaks).toEqual([{ date: "2026-10-09", kind: "continuity_unobservable", churn: expect.closeTo(0.4, 6) }]);
  });

  it("reads three markets that all missed the day before, and turned over across it, as one event from their shared read", () => {
    const missed = ["2026-10-07"];
    const h = buildHistory(
      input({
        US: lane("US", FROM, SALE, { [SALE]: 40 }, missed),
        UK: lane("UK", FROM, SALE, { [SALE]: 40 }, missed),
        DE: lane("DE", FROM, SALE, { [SALE]: 40 }, missed),
        FR: lane("FR", FROM, SALE, { [SALE]: 5 }),
      }),
    );
    expect(h.marketEvents).toEqual([{ kind: "market_event", date: SALE, from: "2026-10-06", markets: ["US", "UK", "DE"], churn: { US: 0.4, UK: 0.4, DE: 0.4 } }]);
    for (const m of ["US", "UK", "DE", "FR"]) expect(h.calendar[m].breaks, m).toEqual([]);
    // The card counts each market's K-brand slots on the shared read before (6 Oct), not the day before.
    expect(turnoverCards(h).map((c) => [c.title, c.from, c.rows.map((r) => r.market)])).toEqual([["Market-wide turnover · 8 Oct 2026", "2026-10-06", ["US", "UK", "DE"]]]);
  });

  it("keeps two markets read the day before and one that missed it as three breaks — they are not on the same pair of reads", () => {
    const h = buildHistory(
      input({
        US: lane("US", FROM, SALE, { [SALE]: 40 }),
        UK: lane("UK", FROM, SALE, { [SALE]: 40 }),
        DE: lane("DE", FROM, SALE, { [SALE]: 40 }, ["2026-10-07"]),
      }),
    );
    expect(h.marketEvents).toEqual([]);
    expect(["US", "UK", "DE"].map((m) => h.calendar[m].breaks.map((b) => b.kind))).toEqual([["reshuffle"], ["reshuffle"], ["continuity_unobservable"]]);
  });

  it("reads every shape exactly as the Shelf does — the same markets on the newest day, by the same rule", () => {
    /** The Shelf's read of the same lanes: each market's newest read against its read before. */
    const shelfRead = (caps: HistoryInput["captures"]) => {
      const today: Record<string, ShelfCapture> = {};
      const prior: Record<string, ShelfCapture> = {};
      for (const [m, days] of Object.entries(caps)) {
        const ds = Object.keys(days).sort();
        today[m] = days[ds[ds.length - 1]];
        if (ds.length > 1) prior[m] = days[ds[ds.length - 2]];
      }
      return [...marketWideTurnover(today, prior)].sort();
    };
    const historyRead = (caps: HistoryInput["captures"]) =>
      buildHistory(input(caps))
        .marketEvents.filter((e) => e.date === SALE)
        .flatMap((e) => e.markets)
        .sort();
    const lanes = (turns: Record<string, number>, missed: string[] = [], skip7: string[] = []) =>
      Object.fromEntries(Object.entries(turns).map(([m, c]) => [m, lane(m, FROM, SALE, { [SALE]: c }, skip7.includes(m) ? missed : [])]));
    const shapes: Record<string, HistoryInput["captures"]> = {
      "8 Oct Beauty, JP turning over too": lanes({ ...BEAUTY, JP: 40 }),
      "8 Oct Facial skin care, FR unread 7–8 Oct": {
        ...lanes({ US: 35, UK: 33, DE: 26, ES: 29 }),
        FR: lane("FR", FROM, SALE, {}, ["2026-10-07", SALE]),
      },
      "one market": lanes({ US: 30, UK: 5, DE: 5, FR: 5, ES: 5 }),
      "two markets": lanes({ US: 30, UK: 40, DE: 5, FR: 5, ES: 5 }),
      "two markets and JP": lanes({ US: 40, UK: 40, JP: 40 }),
      "three that all missed 7 Oct": lanes({ US: 40, UK: 40, DE: 40, FR: 5 }, ["2026-10-07"], ["US", "UK", "DE"]),
      "two read on 7 Oct, one not": lanes({ US: 40, UK: 40, DE: 40 }, ["2026-10-07"], ["DE"]),
      "three on 7 Oct, two that missed it": lanes(BEAUTY, ["2026-10-07"], ["FR", "ES"]),
    };
    const seen: Record<string, string[]> = {};
    for (const [name, caps] of Object.entries(shapes)) {
      expect(historyRead(caps), name).toEqual(shelfRead(caps));
      seen[name] = historyRead(caps);
    }
    expect(seen).toEqual({
      "8 Oct Beauty, JP turning over too": ["DE", "ES", "FR", "UK", "US"],
      "8 Oct Facial skin care, FR unread 7–8 Oct": ["DE", "ES", "UK", "US"],
      "one market": [],
      "two markets": [],
      "two markets and JP": [],
      "three that all missed 7 Oct": ["DE", "UK", "US"],
      "two read on 7 Oct, one not": [],
      "three on 7 Oct, two that missed it": ["DE", "UK", "US"],
    });
  });

  it("lifts only the event day: a market's reshuffle on another day stays", () => {
    const h = buildHistory(
      input(
        Object.fromEntries(
          SALE_QUORUM_MARKETS.map((m) => [m, lane(m, "2026-09-10", SALE, m === "US" ? { "2026-09-20": 30, [SALE]: 40 } : { [SALE]: 40 })]),
        ),
      ),
    );
    expect(h.marketEvents.map((e) => e.date)).toEqual([SALE]);
    expect(h.calendar.US.breaks).toEqual([{ date: "2026-09-20", kind: "reshuffle", churn: expect.closeTo(0.3, 6) }]);
    for (const m of ["UK", "DE", "FR", "ES"]) expect(h.calendar[m].breaks).toEqual([]);
  });

  it("is read per ladder: a ladder read in Japan alone (Makeup) can hold no event, and has no card", () => {
    const jp = buildHistory(input({ JP: lane("JP", FROM, SALE, { [SALE]: 60 }) }));
    expect(jp.marketEvents).toEqual([]);
    expect(turnoverCards(jp)).toEqual([]);
  });

  it("is dated once, on its History card: each market that turned over, by how much, and its K-brand slots on the two reads", () => {
    const h = westernSale(BEAUTY);
    expect(turnoverCards(h)).toEqual([
      {
        date: SALE,
        from: EVE,
        title: "Market-wide turnover · 8 Oct 2026",
        rows: (["US", "UK", "DE", "FR", "ES"] as const).map((m) => ({ market: m, churn: BEAUTY[m] / 100, before: { k: 2, floor: false }, on: { k: 2, floor: false } })),
        note: null,
      },
    ]);
  });

  it("names the ladder's other Western markets on the card, by why each is not a row: not read on the day, or turned over 25% or less", () => {
    // Facial skin care on 8 Oct: France not read on 7 or 8 Oct; and a market read on both days under the threshold.
    const h = westernSale({ US: 35, UK: 33, DE: 26, ES: 29 }, { FR: lane("FR", FROM, SALE, {}, ["2026-10-07", SALE]) });
    expect(turnoverCards(h)[0].rows.map((r) => r.market)).toEqual(["US", "UK", "DE", "ES"]);
    expect(turnoverCards(h)[0].note).toBe("Not read on 8 Oct: France.");
    const under = westernSale({ US: 30, UK: 40, DE: 26, FR: 10, ES: 10 });
    expect(turnoverCards(under)[0].note).toBe("Turned over 25% or less: France and Spain.");
  });
});
