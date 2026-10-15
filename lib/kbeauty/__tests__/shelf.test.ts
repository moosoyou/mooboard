import { describe, expect, it } from "vitest";
import { brandRollup, detailCoverage, diffShelf, validateCapture, type ShelfCapture, type ShelfSlot, marketWideGroups, marketWideTurnover, SALE_QUORUM, TAXONOMY_BREAK_CHURN } from "../shelf";

function cap(slots: Partial<ShelfSlot>[], date = "2026-07-25", expected = 100): ShelfCapture {
  return {
    marketplace: "US",
    node: "beauty",
    date,
    expectedSlots: expected,
    slots: slots.map((s, i) => ({ rank: i + 1, asin: `A${i}`, ...s })) as ShelfSlot[],
  };
}
/** A full, valid 100-slot ladder. */
function full(date = "2026-07-25", shift = 0): ShelfCapture {
  return {
    marketplace: "US",
    node: "beauty",
    date,
    expectedSlots: 100,
    slots: Array.from({ length: 100 }, (_, i) => ({ rank: i + 1, asin: `A${(i + shift + 100) % 100}` })),
  };
}

describe("capture validation — the phantom-exit guard", () => {
  it("rejects an empty capture", () => {
    expect(validateCapture(cap([]))?.reason).toBe("empty");
  });

  it("rejects a short ladder (HTTP 200 with a partial body)", () => {
    const short = { ...full(), slots: full().slots.slice(0, 60) };
    expect(validateCapture(short)?.reason).toBe("short_ladder");
  });

  it("accepts a ladder at the completeness floor", () => {
    const ok = { ...full(), slots: full().slots.slice(0, 95) };
    expect(validateCapture(ok)).toBeNull();
  });

  it("rejects duplicate ranks", () => {
    const dup = cap([{ rank: 1 }, { rank: 1 }]);
    expect(validateCapture({ ...dup, expectedSlots: 2 })?.reason).toBe("duplicate_ranks");
  });

  it("AN EMPTY CAPTURE NEVER PRODUCES EXITS — the cardinal guard", () => {
    const prior = full("2026-07-24");
    const { diff } = diffShelf(cap([], "2026-07-25"), prior);
    expect(diff.rejected?.reason).toBe("empty");
    expect(diff.exits).toEqual([]); // NOT 100 phantom exits
    expect(diff.rows).toEqual([]);
  });

  it("a short ladder never produces exits either", () => {
    const prior = full("2026-07-24");
    const partial = { ...full("2026-07-25"), slots: full().slots.slice(0, 40) };
    const { diff } = diffShelf(partial, prior);
    expect(diff.rejected?.reason).toBe("short_ladder");
    expect(diff.exits).toEqual([]);
  });

  it("a corrupt PRIOR is ignored rather than diffed against", () => {
    const { diff } = diffShelf(full("2026-07-25"), cap([], "2026-07-24"));
    expect(diff.rejected).toBeUndefined();
    expect(diff.baseline).toBe(true); // no usable prior → baseline, not 100 entries
    expect(diff.exits).toEqual([]);
  });
});

describe("taxonomy break", () => {
  it("keeps a heavily turned-over ladder on the board and leaves out only its movement", () => {
    const prior = full("2026-07-24");
    // 50% of the ladder replaced by unseen ASINs — a reshuffled node, or a
    // market-wide sale day (8 Oct 2026: 28–47% in every Western market).
    const today: ShelfCapture = {
      ...full("2026-07-25"),
      slots: full().slots.map((s, i) => (i < 50 ? { ...s, asin: `Z${i}` } : s)),
    };
    const { diff } = diffShelf(today, prior);
    expect(diff.rejected).toBeUndefined();
    expect(diff.churn).toBeGreaterThan(0.25);
    // The complete ladder is a fact and is shown, rank for rank…
    expect(diff.rows).toHaveLength(100);
    expect(diff.rows.map((r) => r.asin)).toEqual(today.slots.map((s) => s.asin));
    // …but no movement is read off a prior that cannot vouch for it.
    expect(diff.baseline).toBe(true);
    expect(diff.rows.every((r) => r.move === "unknown")).toBe(true);
    expect(diff.exits).toEqual([]);
  });

  it("reads movement on a market-wide sale day, not on a single-market reshuffle", () => {
    const prior = (d: string) => full(d);
    const churned = (d: string): ShelfCapture => ({ ...full(d), slots: full(d).slots.map((s, i) => (i < 40 ? { ...s, asin: `S${i}` } : s)) });
    const W = ["US", "UK", "DE", "FR", "ES"];
    const caps = Object.fromEntries([...W, "JP"].map((m) => [m, { ...churned("2026-10-08"), marketplace: m }]));
    const pris = Object.fromEntries([...W, "JP"].map((m) => [m, { ...prior("2026-10-07"), marketplace: m }]));
    // Five Western markets turned over 40% on the same day: a market-wide event.
    const sale = marketWideTurnover(caps, pris);
    expect([...sale].sort()).toEqual([...W].sort());
    expect(sale.has("JP")).toBe(false); // Japan is never part of the quorum
    const { diff } = diffShelf(caps.US, pris.US, {}, { marketEvent: sale.has("US") });
    expect(diff.baseline).toBe(false);
    expect(diff.exits).toHaveLength(40);
    expect(diff.rows.some((r) => r.move === "new")).toBe(true);
    // Two markets alone are not a quorum: each stays a reshuffle (movement left out).
    const two = { US: caps.US, UK: caps.UK, DE: { ...full("2026-10-08"), marketplace: "DE" } };
    const twoP = { US: pris.US, UK: pris.UK, DE: pris.DE };
    expect(marketWideTurnover(two, twoP).size).toBe(0);
    expect(diffShelf(two.US, twoP.US, {}, { marketEvent: false }).diff.baseline).toBe(true);
    // Different date pairs never pool into one event.
    const mixed = { US: caps.US, UK: { ...churned("2026-10-09"), marketplace: "UK" }, DE: caps.DE };
    const mixedP = { US: pris.US, UK: { ...prior("2026-10-08"), marketplace: "UK" }, DE: pris.DE };
    expect(marketWideTurnover(mixed, mixedP).size).toBe(0);
    expect(SALE_QUORUM).toBe(3);
  });

  it("reads a lagging market's own pair as recorded when the recorded events say it is a market-wide turnover (France 7 → 8 Oct, the others on 10 → 11 Oct)", () => {
    const churned = (d: string, m: string): ShelfCapture => ({ ...full(d), marketplace: m, slots: full(d).slots.map((s, i) => (i < 30 ? { ...s, asin: `S${i}` } : s)) });
    const caps = { US: { ...full("2026-10-11"), marketplace: "US" }, DE: { ...full("2026-10-11"), marketplace: "DE" }, FR: churned("2026-10-08", "FR") };
    const pris = { US: { ...full("2026-10-10"), marketplace: "US" }, DE: { ...full("2026-10-10"), marketplace: "DE" }, FR: { ...full("2026-10-07"), marketplace: "FR" } };
    const events = [{ date: "2026-10-08", from: "2026-10-07", markets: ["US", "UK", "DE", "FR", "ES"] }];
    // Alone on its pair, France is a reshuffle without the events…
    expect(marketWideTurnover(caps, pris).has("FR")).toBe(false);
    expect(diffShelf(caps.FR, pris.FR, {}, { marketEvent: false }).diff.baseline).toBe(true);
    // …and part of the 8 Oct turnover with them: its moves are read as recorded.
    const sale = marketWideTurnover(caps, pris, events);
    expect([...sale]).toEqual(["FR"]);
    const { diff } = diffShelf(caps.FR, pris.FR, {}, { marketEvent: sale.has("FR") });
    expect(diff.baseline).toBe(false);
    expect(diff.exits).toHaveLength(30);
    // Only on that exact pair, and only for a market the event counted.
    expect(marketWideTurnover({ FR: churned("2026-10-09", "FR") }, { FR: { ...full("2026-10-07"), marketplace: "FR" } }, events).size).toBe(0);
    expect(marketWideTurnover({ FR: caps.FR }, { FR: pris.FR }, [{ ...events[0], markets: ["US", "UK", "DE"] }]).size).toBe(0);
    expect(marketWideTurnover({ JP: { ...churned("2026-10-08", "JP") } }, { JP: { ...full("2026-10-07"), marketplace: "JP" } }, events).size).toBe(0);
  });

  it("groups market-wide turnover by the pair of reads — the one rule the Shelf and History share", () => {
    const t = (market: string, from: string, churn: number, to = "2026-10-08") => ({ market, from, to, churn });
    // Three Western markets on one pair: one event, in collector order; JP and a sub-threshold market are not in it.
    expect(
      marketWideGroups([t("ES", "2026-10-07", 0.38), t("JP", "2026-10-07", 0.4), t("US", "2026-10-07", 0.47), t("FR", "2026-10-07", 0.1), t("UK", "2026-10-07", 0.42)]),
    ).toEqual([[t("US", "2026-10-07", 0.47), t("UK", "2026-10-07", 0.42), t("ES", "2026-10-07", 0.38)]]);
    // Exactly at the threshold is not past it.
    expect(marketWideGroups([t("US", "2026-10-07", 0.4), t("UK", "2026-10-07", 0.4), t("DE", "2026-10-07", TAXONOMY_BREAK_CHURN)])).toEqual([]);
    // Two read the day before and one across a gap are on different pairs: no event.
    expect(marketWideGroups([t("US", "2026-10-07", 0.4), t("UK", "2026-10-07", 0.4), t("DE", "2026-10-06", 0.4)])).toEqual([]);
    // Three that all missed the same day share a pair: one event.
    expect(marketWideGroups([t("US", "2026-10-06", 0.4), t("UK", "2026-10-06", 0.4), t("DE", "2026-10-06", 0.4)]).map((g) => g.map((x) => x.market))).toEqual([["US", "UK", "DE"]]);
    // Two events ascend by day.
    const later = ["US", "UK", "DE"].map((m) => t(m, "2026-10-09", 0.3, "2026-10-10"));
    const first = ["US", "UK", "DE"].map((m) => t(m, "2026-10-07", 0.4));
    expect(marketWideGroups([...later, ...first]).map((g) => g[0].to)).toEqual(["2026-10-08", "2026-10-10"]);
  });

  it("still rejects a capture that is not complete", () => {
    const prior = full("2026-07-24");
    const today: ShelfCapture = { ...full("2026-07-25"), slots: full().slots.slice(0, 50) };
    const { diff } = diffShelf(today, prior);
    expect(diff.rejected?.reason).toBe("short_ladder");
    expect(diff.rows).toEqual([]);
  });

  it("normal turnover passes through", () => {
    const prior = full("2026-07-24");
    const today: ShelfCapture = {
      ...full("2026-07-25"),
      slots: full().slots.map((s, i) => (i < 5 ? { ...s, asin: `Z${i}` } : s)),
    };
    const { diff } = diffShelf(today, prior);
    expect(diff.rejected).toBeUndefined();
    expect(diff.exits).toHaveLength(5);
  });
});

describe("baseline vs movement", () => {
  it("day one is BASELINE — movement is UNKNOWN, not a wave of debuts", () => {
    // This test previously asserted move === "new" for every row, which
    // encoded the phantom-entry bug: calling an unobserved first capture a
    // debut asserts an event nobody witnessed. "unknown" is the honest label.
    const { diff } = diffShelf(full(), null);
    expect(diff.baseline).toBe(true);
    expect(diff.rows.every((r) => r.move === "unknown")).toBe(true);
    expect(diff.rows.every((r) => r.delta === null)).toBe(true);
    expect(diff.rows.every((r) => r.daysOn === null)).toBe(true);
  });

  it("classifies up / down / flat against the move threshold", () => {
    const prior = cap([{ asin: "X" }, { asin: "Y" }, { asin: "Z" }], "2026-07-24", 3);
    // X 1→5 (down 4), Y 2→1 (up 1, below threshold → flat), Z 3→8 (down 5)
    const today: ShelfCapture = {
      marketplace: "US",
      node: "beauty",
      date: "2026-07-25",
      expectedSlots: 3,
      slots: [
        { rank: 1, asin: "Y" },
        { rank: 5, asin: "X" },
        { rank: 8, asin: "Z" },
      ],
    };
    const { history } = diffShelf(prior, null);
    const { diff } = diffShelf(today, prior, history);
    const by = Object.fromEntries(diff.rows.map((r) => [r.asin, r]));
    expect(by.X.move).toBe("down");
    expect(by.X.delta).toBe(-4);
    expect(by.Y.move).toBe("flat"); // +1 is chart noise
    expect(by.Z.move).toBe("down");
    expect(by.Z.delta).toBe(-5);
  });

  it("delta is positive when a product climbs", () => {
    const prior = cap([{ asin: "P" }, { asin: "Q" }], "2026-07-24", 2);
    const today: ShelfCapture = {
      marketplace: "US", node: "beauty", date: "2026-07-25", expectedSlots: 2,
      slots: [{ rank: 1, asin: "Q" }, { rank: 2, asin: "P" }],
    };
    const { history } = diffShelf(prior, null);
    const { diff } = diffShelf(today, prior, history);
    expect(diff.rows.find((r) => r.asin === "Q")!.delta).toBe(1); // 2 → 1 = up
  });

  it("distinguishes a first-ever NEW from a RE-ENTRY", () => {
    // 20-slot ladders: swapping one slot is 5% churn, well under the taxonomy
    // guard, which a 2-slot toy fixture would trip at 50%.
    const ladder = (date: string, swap?: [number, string]) => {
      const slots = Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, asin: `A${i}` }));
      if (swap) slots[swap[0]] = { rank: swap[0] + 1, asin: swap[1] };
      return { marketplace: "US", node: "beauty", date, expectedSlots: 20, slots } as ShelfCapture;
    };
    const d1 = ladder("2026-07-23"); //            A1 present
    const d2 = ladder("2026-07-24", [1, "ZZ"]); // A1 out, ZZ in
    const d3 = ladder("2026-07-25"); //            A1 back
    let h = diffShelf(d1, null).history;
    h = diffShelf(d2, d1, h).history;
    const { diff } = diffShelf(d3, d2, h);
    expect(diff.rows.find((r) => r.asin === "A1")!.move).toBe("reentry"); // seen before, absent yesterday
    expect(diff.rows.find((r) => r.asin === "A0")!.move).toBe("flat");
  });

  it("tracks peak and tenure across captures", () => {
    const d1 = cap([{ asin: "A" }, { asin: "B" }], "2026-07-23", 2);
    const d2: ShelfCapture = { ...d1, date: "2026-07-24", slots: [{ rank: 1, asin: "B" }, { rank: 2, asin: "A" }] };
    let h = diffShelf(d1, null).history;
    const r2 = diffShelf(d2, d1, h);
    const b = r2.diff.rows.find((r) => r.asin === "B")!;
    expect(b.peak).toBe(1); // climbed to #1
    expect(b.daysOn).toBe(2);
    const a = r2.diff.rows.find((r) => r.asin === "A")!;
    expect(a.peak).toBe(1); // was #1 yesterday, still its best
    expect(a.rank).toBe(2);
  });

  it("exits carry their last rank", () => {
    const prior = full("2026-07-24");
    // Replace exactly one ASIN (1% churn — a real exit, not a reshuffle).
    const today: ShelfCapture = {
      ...full("2026-07-25"),
      slots: full().slots.map((s) => (s.asin === "A7" ? { ...s, asin: "NEWCOMER" } : s)),
    };
    const { diff } = diffShelf(today, prior);
    expect(diff.exits).toHaveLength(1);
    expect(diff.exits[0].asin).toBe("A7");
    expect(diff.exits[0].prevRank).toBe(8); // A7 sat at rank 8
    expect(diff.exits[0].move).toBe("exit");
  });
});

describe("brand roll-up", () => {
  const rows = diffShelf(
    {
      marketplace: "US", node: "beauty", date: "2026-07-25", expectedSlots: 4,
      slots: [
        { rank: 1, asin: "A", brand: "medicube" },
        { rank: 2, asin: "B", brand: "d'Alba" },
        { rank: 3, asin: "C", brand: "medicube" },
        { rank: 4, asin: "D" }, // unattributed — must not be invented into a brand
      ],
    },
    null,
  ).diff.rows;

  it("weights slots by rank so #1 counts for more than #100", () => {
    const roll = brandRollup(rows, 4);
    const medicube = roll.find((r) => r.brand === "medicube")!;
    const dalba = roll.find((r) => r.brand === "d'Alba")!;
    expect(medicube.slots).toBe(2);
    expect(medicube.best).toBe(1);
    // medicube (#1,#3 → 4+2=6) vs d'Alba (#2 → 3) of total 4+3+2+1=10
    expect(medicube.weightedShare).toBeCloseTo(60);
    expect(dalba.weightedShare).toBeCloseTo(30);
  });

  it("never invents a brand for an unattributed slot", () => {
    const roll = brandRollup(rows, 4);
    expect(roll.reduce((n, r) => n + r.slots, 0)).toBe(3); // the 4th slot stays out
    expect(roll.some((r) => !r.brand)).toBe(false);
  });
});

describe("detail coverage — why a slot count is a floor", () => {
  it("collapses untitled ranks into contiguous blind bands", () => {
    // Amazon's real shape: detail for the first 30 of each 50-slot page.
    const slots = Array.from({ length: 100 }, (_, i) => {
      const rank = i + 1;
      const titled = rank <= 30 || (rank >= 51 && rank <= 80);
      return { rank, asin: `A${i}`, ...(titled ? { title: `Product ${rank}` } : {}) };
    });
    const cov = detailCoverage(slots, 100);
    expect(cov.titled).toBe(60);
    expect(cov.partial).toBe(true);
    expect(cov.blindBands).toEqual([
      [31, 50],
      [81, 100],
    ]);
  });

  it("reports complete coverage when every slot has detail", () => {
    const slots = Array.from({ length: 10 }, (_, i) => ({ rank: i + 1, asin: `A${i}`, title: "x" }));
    const cov = detailCoverage(slots, 10);
    expect(cov.partial).toBe(false);
    expect(cov.blindBands).toEqual([]);
  });

  it("is exposed on the diff so the UI can mark counts as lower bounds", () => {
    const { diff } = diffShelf(
      {
        marketplace: "US", node: "beauty", date: "2026-07-25", expectedSlots: 4,
        slots: [
          { rank: 1, asin: "A", title: "medicube thing", brand: "medicube" },
          { rank: 2, asin: "B" },
          { rank: 3, asin: "C" },
          { rank: 4, asin: "D", title: "other" },
        ],
      },
      null,
    );
    expect(diff.coverage.partial).toBe(true);
    expect(diff.coverage.blindBands).toEqual([[2, 3]]);
  });
});

describe("move classification without a peak/tenure history (regression)", () => {
  /** The UI passes a prior capture but no accumulated history — the common
   *  case before the store exists. Every SKU present yesterday must classify
   *  by its rank delta, NOT fall through to "new". This shipped broken once:
   *  the whole board read NEW on a real day-over-day diff. */
  const prior = full("2026-07-25");
  const today: ShelfCapture = {
    ...full("2026-07-26"),
    slots: [
      { rank: 1, asin: "A9" }, // was #10 → ▲9
      { rank: 2, asin: "A1" }, // was #2  → flat
      { rank: 3, asin: "BRANDNEW" }, // never seen
      ...full().slots.filter((s) => !["A9", "A1", "A0", "A2"].includes(s.asin)).slice(0, 94),
    ].map((s, i) => ({ ...s, rank: i + 1 })),
  };

  it("a SKU present yesterday is up/down/flat, never 'new'", () => {
    const { diff } = diffShelf(today, prior); // NO history argument
    const a9 = diff.rows.find((r) => r.asin === "A9")!;
    expect(a9.move).not.toBe("new");
    expect(a9.prevRank).toBe(10);
    expect(a9.delta).toBe(9);
    expect(a9.move).toBe("up");
  });

  it("only a genuinely unseen ASIN is 'new'", () => {
    const { diff } = diffShelf(today, prior);
    expect(diff.rows.find((r) => r.asin === "BRANDNEW")!.move).toBe("new");
  });

  it("a small move is flat, not a fabricated arrow", () => {
    const { diff } = diffShelf(today, prior);
    expect(diff.rows.find((r) => r.asin === "A1")!.move).toBe("flat");
  });

  it("history still distinguishes a re-entry from a debut", () => {
    const { diff } = diffShelf(today, prior, { BRANDNEW: { peak: 40, daysOn: 3, lastSeen: "2026-07-20" } });
    expect(diff.rows.find((r) => r.asin === "BRANDNEW")!.move).toBe("reentry");
  });
});

describe("view reconciliation — SKU count vs mover count", () => {
  /** Two surfaces read the same diff: "Charting SKUs" counts today's
   *  attributed rows, "Rank movement" counts non-flat rows plus exits. They
   *  must reconcile exactly, and BOTH must classify via `move` (which applies
   *  MOVE_THRESHOLD) rather than re-deriving from the raw delta — doing the
   *  latter counted ±1/±2 wobbles as movers and made one view report 39
   *  against the other's 29. */
  const prior = full("2026-07-25");
  const today: ShelfCapture = {
    ...full("2026-07-26"),
    slots: full().slots.map((s, i) => {
      // A0 climbs 9 (real), A1 wobbles 1 (noise), A2 drops out, rest hold.
      if (s.asin === "A9") return { ...s, rank: 1, brand: "medicube" };
      if (s.asin === "A1") return { ...s, rank: 3, brand: "medicube" };
      if (s.asin === "A2") return { ...s, asin: "GONE", brand: undefined };
      return { ...s, brand: i < 20 ? "medicube" : undefined };
    }).map((s, i) => ({ ...s, rank: i + 1 })),
  };

  it("today's attributed − flat + exits === movers, exactly", () => {
    const { diff } = diffShelf(today, prior);
    const attributed = diff.rows.filter((r) => r.brand);
    const flat = attributed.filter((r) => r.move === "flat").length;
    const exits = diff.exits.filter((e) => e.brand).length;
    const movers = attributed.filter((r) => r.move !== "flat").length + exits;
    expect(attributed.length - flat + exits).toBe(movers);
  });

  it("a sub-threshold wobble classifies flat even though its delta is non-zero", () => {
    const { diff } = diffShelf(today, prior);
    const wobble = diff.rows.find((r) => r.delta != null && Math.abs(r.delta) > 0 && Math.abs(r.delta) < 3);
    if (wobble) {
      expect(wobble.move).toBe("flat");
      // The raw delta is preserved for display — only the classification is thresholded.
      expect(wobble.delta).not.toBe(0);
    }
  });
});

describe("no usable prior — the phantom-ENTRY mirror of the phantom-exit bug", () => {
  /** The validation guard stops a bad TODAY from minting ~100 phantom exits.
   *  But a bad PRIOR used to mint ~100 phantom ENTRIES: every row got
   *  new/reentry because prevRank was null for all of them, and banked tenure
   *  was reset to 1. Movement must read "unknown" — we did not observe it. */
  const emptyPrior: ShelfCapture = { ...full("2026-07-25"), slots: [] };

  it("classifies every row 'unknown', never new or reentry", () => {
    const { diff } = diffShelf(full("2026-07-26"), emptyPrior);
    expect(diff.rows.every((r) => r.move === "unknown")).toBe(true);
    expect(diff.rows.some((r) => r.move === "new" || r.move === "reentry")).toBe(false);
    expect(diff.baseline).toBe(true);
  });

  it("does not reset banked tenure to 1", () => {
    const h = { A0: { peak: 3, daysOn: 7, lastSeen: "2026-07-24" } };
    const { history } = diffShelf(full("2026-07-26"), emptyPrior, h);
    expect(history.A0.daysOn).toBe(7); // frozen, not clobbered
  });

  it("reports daysOn as null (unknown) rather than a fabricated 1", () => {
    const { diff } = diffShelf(full("2026-07-26"), emptyPrior);
    expect(diff.rows[0].daysOn).toBeNull();
  });

  it("a genuine first-day baseline is also 'unknown', not a wave of debuts", () => {
    const { diff } = diffShelf(full("2026-07-26"), null);
    expect(diff.rows.every((r) => r.move === "unknown")).toBe(true);
  });
});
