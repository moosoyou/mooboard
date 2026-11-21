import { describe, expect, it } from "vitest";
import { BARE_TOLERANCE, WINDOW_OK_DAYS } from "../history";
import { INCUMBENCY_DAYS, INCUMBENCY_MIN_SPAN, dayCounts, laneConcentration, shelfConcentration } from "../shelfConcentration";
import { concentrationChangeTone, laneConcentrationText, ownerTone } from "../signalsText";
import { floorChange } from "../amazonTerms";
import { L, ledgerOf, type Place } from "./shelfFixtures";

/**
 * "Who holds the K-beauty shelf" on real `buildHistory` ledgers of
 * hand-placed ladders: 60 days, 1 Aug–29 Sep 2026, so the latest 7-day window
 * is 23–29 Sep and the one before it 16–22 Sep.
 */

const FROM = "2026-08-01";
const TO = "2026-09-29";

/** Anua (The Founders, private) holds two slots a day; APR, COSRX and Innisfree one each; a bare slot at #70. */
function base(date: string): { place: Record<number, Place> } {
  const place: Record<number, Place> = {
    3: L("AN1", "Anua toner"),
    5: L("MC1", "medicube cream"),
    8: L("CX1", "COSRX snail"),
    9: L("AN2", "Anua oil"),
    15: L("IN1", "Innisfree serum"),
    70: "bare",
  };
  if (date >= "2026-09-25") place[44] = L("AN3", "Anua new");
  return { place };
}

const H = ledgerOf(FROM, TO, { US: base });

describe("counts per read day", () => {
  it("counts distinct K-brands, owners and owners buyable today", () => {
    const d = dayCounts(H, "US");
    const sep29 = d.find((x) => x.date === TO)!;
    // medicube, Anua, COSRX, Innisfree; APR, The Founders, COSRX Inc (Amorepacific's from 10 Sep), Holdings.
    expect([sep29.brands, sep29.owners, sep29.tradable]).toEqual([4, 4, 3]);
    // Before 10 Sep COSRX is credited to its private owner: still an owner, not a buyable one.
    const aug = d.find((x) => x.date === "2026-08-15")!;
    expect([aug.owners, aug.tradable]).toEqual([4, 2]);
  });

  it("prints the medians as floors ('≥') while any slot was bare", () => {
    const l = laneConcentration(H, "US");
    expect(l.counts).toEqual({ brands: 4, owners: 4, tradable: 3, floor: true });
    const clean = ledgerOf(FROM, TO, {
      US: (d) => {
        const x = base(d);
        delete x.place[70];
        return x;
      },
    });
    expect(laneConcentration(clean, "US").counts.floor).toBe(false);
  });
});

describe("listings whose parent is not established", () => {
  // The fixture's LAKA resolves to the map's "Parent not established" bucket, as LAKA did on live data until 2026-11-21
  // (id unresolved-indie, not the ledger's fallback "unresolved"): live, it was counted as an owner in Beauty US, Facial US
  // and Facial DE.
  const withLaka = ledgerOf(FROM, TO, {
    US: (d) => {
      const x = base(d);
      for (const r of [20, 21, 22, 23]) x.place[r] = L(`LK${r}`, "LAKA tint");
      return x;
    },
  });

  it("are K-brand slots, never an owner: not counted, never named top owner, though they chart the most", () => {
    const d = dayCounts(withLaka, "US").find((x) => x.date === TO)!;
    // medicube, Anua, COSRX, Innisfree and LAKA are five K-brands; the owners are still the four of the base ladder.
    expect([d.brands, d.owners, d.tradable]).toEqual([5, 4, 3]);
    const l = laneConcentration(withLaka, "US");
    expect(l.top!.id).toBe("the-founders");
    expect([l.top, l.second, ...l.tiedWith].map((o) => o?.id)).not.toContain("unresolved-indie");
    // Their slots stay in the K-brand total the shares are of: 5 + 4 LAKA a day, and Anua's third listing from 25 Sep.
    expect(l.top!.meanK).toBeCloseTo((2 * 9 + 5 * 10) / 7, 12);
  });
});

describe("whole-count medians", () => {
  it("takes the lower middle day on an even number of read days — never '11.5 owners'", () => {
    // Six read days in the window to 29 Sep (27 Sep not read); Innisfree charts on three of them: 3 or 4 owners a day.
    const h = ledgerOf(FROM, TO, {
      US: (d) => {
        if (d === "2026-09-27") return null;
        const x = base(d);
        delete x.place[70];
        if (["2026-09-23", "2026-09-25", "2026-09-28"].includes(d)) delete x.place[15];
        return x;
      },
    });
    const l = laneConcentration(h, "US");
    expect(l.window.days).toBe(6);
    expect(l.counts).toEqual({ brands: 3, owners: 3, tradable: 2, floor: false });
    for (const v of [l.counts.brands, l.counts.owners, l.counts.tradable]) expect(Number.isInteger(v), String(v)).toBe(true);
  });
});

describe("a tie at the top", () => {
  // From 23 Sep APR charts a second listing: two slots a day, as many as The Founders (Anua) before its third from 25 Sep.
  const tie = (to: string) =>
    ledgerOf(FROM, to, {
      US: (d) => {
        const x = base(d);
        delete x.place[44];
        if (d >= "2026-09-23") x.place[30] = L("MC2", "medicube pad");
        return x;
      },
    });

  it("is said as a tie, and the owner both windows share is the one named — never the alphabet's first", () => {
    const l = laneConcentration(tie(TO), "US");
    // APR Corp sorts first by name; The Founders held the most over the 7 days before, and still holds as many.
    expect(l.top!.id).toBe("the-founders");
    expect(l.tiedWith).toEqual([{ id: "apr", name: "APR Corp" }]);
    expect(l.change.previousTop).toBeUndefined();
    expect(l.change.delta).toBe(0);
    expect(laneConcentrationText(l).text).toMatch(/; The Founders and APR Corp tied for the most K-brand slots, ≥2\.0 of ≥6\.0 a day each \(33% each\)\./);
  });
});

describe("the top owner", () => {
  it("is the owner with the most K-brand slot-days over the 7 days to the newest read day, with its plain share", () => {
    const l = laneConcentration(H, "US");
    expect(l.window).toEqual({ from: "2026-09-23", to: TO, days: 7 });
    expect(l.top!.name).toBe("The Founders");
    // Anua: 2 slots a day, 3 on 25–29 Sep (AN3) → 2+2+3×5 = 19 of K 5,5,6×5 = 40.
    expect(l.top!.slots).toBe(19);
    expect(l.top!.share).toBeCloseTo(19 / 40, 12);
    expect(l.second!.share).toBeCloseTo(7 / 40, 12);
  });

  it("is blue only when it can be bought today: The Founders is grey, APR blue", () => {
    expect(ownerTone(laneConcentration(H, "US").top)).toBe("neutral");
    const apr = ledgerOf(FROM, TO, { US: (d) => ({ place: { ...base(d).place, 20: L("MC2", "medicube pad"), 21: L("MC3", "medicube toner") } }) });
    const l = laneConcentration(apr, "US");
    expect(l.top!.name).toBe("APR Corp");
    expect(ownerTone(l.top)).toBe("tradable");
    expect(l.tradableOwners.map((o) => o.name)).toEqual(["APR Corp", "Amorepacific Holdings", "COSRX Inc"]);
  });
});

describe("the 7-vs-7 change", () => {
  it("compares the top owner with its own prior 7 days", () => {
    const l = laneConcentration(H, "US");
    expect(l.prior!.slots).toBe(14);
    // The difference of the two levels as printed (amazonTerms.floorChange): "≥2.7" against "≥2.0" is 0.7, not the raw 0.714.
    expect(l.change.delta).toBe(0.7);
    expect(l.change.delta).toBe(floorChange(19 / 7, 2));
    expect(l.change.direction).toBe("flat");
    expect(concentrationChangeTone(l)).toBe("flat");
  });

  it(`needs ${WINDOW_OK_DAYS} read days in each window`, () => {
    const thin = ledgerOf(FROM, TO, { US: (d) => (d >= "2026-09-16" && d <= "2026-09-19" ? null : base(d)) });
    const l = laneConcentration(thin, "US");
    expect(l.change.why).toBe("thin");
    expect(l.change.delta).toBeNull();
    expect(concentrationChangeTone(l)).toBe("caution");
    // The top owner itself still reads.
    expect(l.top!.name).toBe("The Founders");
  });

  it(`withholds the tick when the bare-slot means differ by ${BARE_TOLERANCE} or more`, () => {
    const bare = ledgerOf(FROM, TO, {
      US: (d) => {
        const x = base(d);
        if (d >= "2026-09-23") for (const r of [71, 72, 73]) x.place[r] = "bare";
        return x;
      },
    });
    const l = laneConcentration(bare, "US");
    expect(l.change.why).toBe("bare");
    expect(l.change.caution).toBe(true);
  });

  it("withholds it across a reshuffle", () => {
    const re = ledgerOf(FROM, TO, { US: (d) => ({ ...base(d), shift: d >= "2026-09-20" ? 40 : 0 }) });
    expect(laneConcentration(re, "US").change.why).toBe("break");
  });

  it("computes it across a market-wide sale day — the same turnover on three Western markets that day — and still withholds it for two", () => {
    const turned = (d: string) => ({ ...base(d), shift: d >= "2026-09-20" ? 40 : 0 });
    const sale = ledgerOf(FROM, TO, { US: turned, UK: turned, DE: turned });
    expect(sale.marketEvents.map((e) => [e.date, e.markets])).toEqual([["2026-09-20", ["US", "UK", "DE"]]]);
    for (const m of ["US", "UK", "DE"]) {
      const l = laneConcentration(sale, m);
      expect(l.change.why, m).toBeNull();
      expect(l.change.delta, m).toBe(laneConcentration(H, "US").change.delta);
    }
    const two = ledgerOf(FROM, TO, { US: turned, UK: turned, DE: base });
    expect(two.marketEvents).toEqual([]);
    expect(["US", "UK"].map((m) => laneConcentration(two, m).change.why)).toEqual(["break", "break"]);
  });

  it("names a different top owner over the prior 7 days", () => {
    const sw = ledgerOf(FROM, TO, {
      US: (d) => {
        const x = base(d);
        if (d < "2026-09-23") Object.assign(x.place, { 20: L("MC2", "medicube pad"), 21: L("MC3", "medicube toner") });
        return x;
      },
    });
    const l = laneConcentration(sw, "US");
    expect(l.top!.name).toBe("The Founders");
    expect(l.change.previousTop?.name).toBe("APR Corp");
  });
});

describe(`first seen ≥${INCUMBENCY_DAYS} days ago`, () => {
  it("counts the latest ladder's listings first seen 30 or more days earlier, censored ones flagged", () => {
    const l = laneConcentration(H, "US");
    expect(l.incumbency).toEqual({ state: "ok", charted: 5, of: 6, censored: 5, since: FROM });
  });

  it(`is a neutral '—' until the lane has ${INCUMBENCY_MIN_SPAN} days since collection began`, () => {
    const face = ledgerOf("2026-09-12", TO, { US: base }, "beauty/face");
    const l = laneConcentration(face, "US");
    expect(l.state).toBe("shown");
    expect(l.incumbency.state).toBe("too_new");
    expect(l.incumbency.since).toBe("2026-09-12");
    expect(laneConcentration(ledgerOf("2026-08-24", TO, { US: base }), "US").incumbency.state).toBe("ok"); // 37 days
    expect(laneConcentration(ledgerOf("2026-08-25", TO, { US: base }), "US").incumbency.state).toBe("too_new"); // 36
  });
});

describe("held lanes and order", () => {
  it("holds a market under 14 banked days — left out of the block, never named on the face", () => {
    const h = ledgerOf(FROM, TO, { US: base, UK: (d) => (d >= "2026-09-28" ? base(d) : null) });
    const lanes = shelfConcentration(h);
    expect(lanes.map((l) => `${l.market}:${l.state}`)).toEqual(["US:shown", "UK:held"]);
  });

  it("flags coverage below 0.8 since the market's collection began", () => {
    const h = ledgerOf(FROM, TO, { US: (d, i) => (i % 3 === 0 ? null : base(d)) });
    expect(laneConcentration(h, "US").coverage.low).toBe(true);
    expect(laneConcentration(H, "US").coverage.low).toBe(false);
  });
});
