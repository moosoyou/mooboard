import { describe, expect, it } from "vitest";
import { COMPANY_SHELF_NODES, companyShelf, largestLane, nodeShortLabel, onAmazonLeftOut } from "../companyShelf";
import { DURABLE_RESIDENCY } from "../history";
import { L, ledgerOf, type Place } from "./shelfFixtures";
import { atLeast, floorChange } from "../amazonTerms";
import { slotChange } from "../overviewText";

/**
 * "On Amazon · last 30 days". The ledgers are real `buildHistory` folds of
 * hand-placed ladders (shelfFixtures.ts): 60 days from 1 Aug to 29 Sep 2026,
 * so the window is 31 Aug–29 Sep and the prior window 1–30 Aug.
 */

const FROM = "2026-08-01";
const TO = "2026-09-29";
const APR = { companyId: "apr", ticker: "278470.KS" };
const AMORE = { companyId: "amorepacific", ticker: "090430.KS" };

/** The US lane: everything a hand count needs. */
function usDay(date: string): { place: Record<number, Place> } {
  const place: Record<number, Place> = {
    3: L("AN1", "Anua toner"),
    5: L("MC1", "medicube cream"),
    8: L("CX1", "COSRX snail"),
    15: L("IN1", "Innisfree serum"),
    30: L("EQ1", "EquityBrand mask"),
    50: L("IL1", "Illiyoon cream"),
    70: "bare",
  };
  if (date !== TO) place[20] = L("MC2", "medicube pad");
  if (date >= "2026-09-20" && date <= "2026-09-24") place[40] = L("AG1", "AGE-R device");
  if (date <= "2026-08-25") place[60] = L("MC0", "medicube old");
  return { place };
}

const US = ledgerOf(FROM, TO, { US: usDay });

describe("who counts — direct on the company's own ticker", () => {
  const apr = companyShelf({ beauty: US }, APR);
  const us = apr.lanes[0];

  it("counts direct owners, names the equity-accounted ones and never counts them", () => {
    expect(apr.lanes.map((l) => `${l.node}/${l.market}`)).toEqual(["beauty/US"]);
    expect(apr.equityAccounted).toEqual(["Equity Co"]);
    // MC1 30 + MC2 29 + AG1 5 slot-days; EQ1 (equity-accounted) is not among them.
    expect(us.slotDays).toBe(64);
    expect(us.brands).toEqual(["medicube", "AGE-R"]);
  });

  it("never counts Innisfree for Amorepacific (090430.KS): it is Amorepacific Holdings' (002790.KS)", () => {
    const am = companyShelf({ beauty: US }, AMORE).lanes[0];
    expect(am.brands.sort()).toEqual(["COSRX", "Illiyoon"]);
    // COSRX from 10 Sep (20 days) + Illiyoon 30.
    expect(am.slotDays).toBe(50);
  });

  it("shares are of attributed K-brand slot-days over the days read", () => {
    // K slots a day: AN1, MC1, CX1, IN1, EQ1, IL1 every day, MC2 on 29 of 30, AG1 on 5.
    expect(us.kSlotDays).toBe(6 * 30 + 29 + 5);
    expect(us.share).toBeCloseTo(64 / 214, 12);
    expect(us.meanSlots).toBeCloseTo(64 / 30, 12);
    expect(us.days).toBe(30);
    expect(us.collected).toBe(30);
    expect(us.window).toEqual({ from: "2026-08-31", to: TO });
  });
});

describe("listings — the ledger's residency rules on the window slice", () => {
  const us = companyShelf({ beauty: US }, APR).lanes[0];

  it("clips to the 30 days: a listing seen only before the window is not one of them", () => {
    expect(us.listings).toBe(3); // MC1, MC2, AG1 — not MC0
  });

  it("durable needs residency ≥ 0.75 AND the newest day; transient ≤ 0.25", () => {
    expect(DURABLE_RESIDENCY).toBe(0.75);
    // MC1 durable; MC2 at 29/30 is absent on the newest day; AG1 at 5/30 is transient.
    expect(us.durable).toBe(1);
    expect(us.transient).toBe(1);
  });

  it("skips days credited to another owner (`elsewhere`) instead of counting them absent", () => {
    // COSRX is credited to its private owner until 10 Sep: 10 of the 30 days are
    // elsewhere, so its residency is 20 of 20, durable — not 20 of 30.
    const am = companyShelf({ beauty: US }, AMORE).lanes[0];
    expect(am.durable).toBe(2);
    expect(am.listings).toBe(2);
  });

  it("weighs the top listing by rank (weight 101 − rank) and bounds it only above every bare slot", () => {
    const top = us.topListing!;
    expect(top.asin).toBe("MC1");
    expect(top.share).toBeCloseTo((96 * 30) / (96 * 30 + 81 * 29 + 61 * 5), 12);
    expect(top.bound).toBe(true); // #5 every day; the best bare slot is #70
    expect(top.single).toBe(false);
    expect(top.censored).toBe(true); // on the ladder on its first collected day
    // One day a bare slot sits at #2, above it: the share is among titled listings only.
    const uk = ledgerOf(FROM, TO, {
      UK: (d) => {
        const x = usDay(d);
        if (d === "2026-09-15") x.place[2] = "bare";
        return x;
      },
    });
    expect(companyShelf({ beauty: uk }, APR).lanes[0].topListing!.bound).toBe(false);
  });

  it("reads the top brand only with more than one brand, best rank on the newest day, and days in the top 10", () => {
    expect(us.topBrand).toEqual({ brand: "medicube", share: 59 / 64 });
    expect(us.best).toBe(5);
    expect(us.top10Days).toBe(30);
    expect(companyShelf({ beauty: US }, AMORE).lanes[0].topBrand!.brand).toBe("Illiyoon");
  });

  it("names no top brand on a tie — the alphabetical order of a tie is not a reading", () => {
    // Illiyoon only from 10 Sep, when COSRX is Amorepacific's too: 20 slot-days each.
    const tie = ledgerOf(FROM, TO, {
      US: (d) => {
        const x = usDay(d);
        if (d < "2026-09-10") delete x.place[50];
        return x;
      },
    });
    const am = companyShelf({ beauty: tie }, AMORE).lanes[0];
    expect(am.slotDays).toBe(40);
    expect(am.brands.sort()).toEqual(["COSRX", "Illiyoon"]);
    expect(am.topBrand).toBeNull();
  });

  it("marks every count a floor while any slot was bare", () => {
    expect(us.floor).toBe(true);
  });
});

describe("held, coverage and staleness", () => {
  it("holds a lane with fewer than 14 days read in the window", () => {
    const fr = ledgerOf(FROM, TO, { FR: (d) => (d >= "2026-09-20" ? usDay(d) : null) });
    const l = companyShelf({ beauty: fr }, APR).lanes[0];
    expect(l.state).toBe("held");
    expect(l.days).toBe(10);
  });

  /**
   * Slots only on held lanes: the card's On Amazon block is left out, and the
   * Reference names the company, so "unread" is never read as "absent" (VT Co.
   * and iFamily SC, whose only lanes were Japan's, in October 2026). A company
   * with no slot at all is not left out: its card says so in one sentence.
   */
  it("knows a company whose only lanes are held — not one with no slot, nor one with a shown lane", () => {
    const fr = ledgerOf(FROM, TO, { FR: (d) => (d >= "2026-09-20" ? usDay(d) : null) });
    expect(onAmazonLeftOut(companyShelf({ beauty: fr }, APR))).toBe(true);
    expect(onAmazonLeftOut(companyShelf({ beauty: US }, APR))).toBe(false);
    expect(onAmazonLeftOut(companyShelf({ beauty: US }, { companyId: "lg-hnh", ticker: "051900.KS" }))).toBe(false);
  });

  it("reads Beauty and Facial skin care only — never Japan's Makeup ladder", () => {
    expect([...COMPANY_SHELF_NODES]).toEqual(["beauty", "beauty/face"]);
    expect(COMPANY_SHELF_NODES.map(nodeShortLabel)).toEqual(["Beauty", "Facial skin care"]);
  });

  it("flags coverage under 0.8 in amber: 'N of M days read'", () => {
    const uk = ledgerOf(FROM, TO, { UK: (d, i) => (i >= 30 && i % 3 === 0 ? null : usDay(d)) });
    const l = companyShelf({ beauty: uk }, APR).lanes[0];
    expect(l.state).toBe("shown");
    expect(l.cautions.find((c) => c.kind === "coverage")!.label).toBe("20 of 30 days read");
  });

  it("flags a lane whose newest read is 3 or more days behind the ladder's newest day", () => {
    const h = ledgerOf(FROM, TO, { US: usDay, DE: (d) => (d <= "2026-09-26" ? usDay(d) : null) });
    const de = companyShelf({ beauty: h }, APR).lanes.find((l) => l.market === "DE")!;
    expect(de.cautions.map((c) => c.kind)).toContain("stale");
    expect(de.window.to).toBe("2026-09-26");
    expect(companyShelf({ beauty: h }, APR).lanes.find((l) => l.market === "US")!.cautions).toEqual([]);
  });
});

describe("the change against the prior 30 days", () => {
  it("is computed when both windows qualify: mean slots a day, on the ±1 slot band", () => {
    const us = companyShelf({ beauty: US }, APR).lanes[0];
    // Prior: MC1 30 + MC2 30 + MC0 25 = 85 slot-days over 30 days.
    expect(us.prior!.meanSlots).toBeCloseTo(85 / 30, 12);
    // The difference of the two levels as printed: "≥2.1" against "≥2.8" is −0.7 (amazonTerms.floorChange).
    expect(us.change.delta).toBe(floorChange(64 / 30, 85 / 30));
    expect(us.change.delta).toBe(-0.7);
    expect(us.change.direction).toBe("flat");
    expect(us.change.sharePp).toBeCloseTo((64 / 214 - 85 / 235) * 100, 9);
  });

  it("prints a level under 0.1 to its first non-zero decimal, and its change as the difference of the printed levels (d'Alba Global, France · Beauty, 21 Oct 2026)", () => {
    // One medicube slot-day over the 20 days read in the window, none over the 30 before: 0.05 a day, which "≥0.0" hid
    // and beside which the raw change, rounded half-up, printed "flat (+0.1)" — a rise larger than its level.
    const day = (d: string, i: number) => {
      if (i >= 30 && i % 3 === 0) return null;
      const place: Record<number, Place> = { 3: L("AN1", "Anua toner"), 8: L("CX1", "COSRX snail"), 70: "bare" };
      if (d === "2026-09-20") place[40] = L("MC1", "medicube cream");
      return { place };
    };
    const l = companyShelf({ beauty: ledgerOf(FROM, TO, { FR: day }) }, APR).lanes[0];
    expect([l.market, l.state, l.days, l.slotDays]).toEqual(["FR", "shown", 20, 1]);
    expect(l.meanSlots).toBeCloseTo(0.05, 12);
    expect(l.prior!.meanSlots).toBe(0);
    expect(l.change.why).toBeNull();
    expect(atLeast(l.meanSlots!, 1)).toBe("≥0.05");
    expect(l.change.delta).toBe(0.05);
    expect(slotChange(l.change.delta!)).toBe("flat (+0.05)");
    expect(l.change.direction).toBe("flat");
  });

  it("is withheld across a continuity break (a reshuffle)", () => {
    const de = ledgerOf(FROM, TO, { DE: (d) => ({ ...usDay(d), shift: d >= "2026-09-15" ? 40 : 0 }) });
    const c = companyShelf({ beauty: de }, APR).lanes[0].change;
    expect(c.why).toBe("break");
    expect(c.delta).toBeNull();
    expect(c.caution).toBe(true);
    expect(c.detail).toMatch(/reshuffled on 15 Sep/);
  });

  it("is not withheld across a market-wide sale day (three Western markets turned over the same day); a two-market turnover still is", () => {
    const turned = (d: string) => ({ ...usDay(d), shift: d >= "2026-09-15" ? 40 : 0 });
    const sale = companyShelf({ beauty: ledgerOf(FROM, TO, { DE: turned, FR: turned, ES: turned }) }, APR);
    expect(sale.lanes.map((l) => l.market)).toEqual(["DE", "FR", "ES"]);
    for (const l of sale.lanes) {
      expect(l.change.why, l.market).toBeNull();
      expect(l.change.delta, l.market).toBe(-0.7);
    }
    const two = companyShelf({ beauty: ledgerOf(FROM, TO, { DE: turned, FR: turned, ES: usDay }) }, APR);
    expect(two.lanes.map((l) => l.change.why)).toEqual(["break", "break", null]);
  });

  it("is withheld when the bare-slot means differ by 2.5 or more", () => {
    const es = ledgerOf(FROM, TO, {
      ES: (d) => {
        const x = usDay(d);
        if (d >= "2026-08-31") for (const r of [71, 72, 73, 74, 75]) x.place[r] = "bare";
        return x;
      },
    });
    const c = companyShelf({ beauty: es }, APR).lanes[0].change;
    expect(c.why).toBe("bare");
    expect(c.detail).toBe("untitled slots 1.0 → 6.0 a day, so the floor moved on its own");
  });

  it("is withheld on a thin window", () => {
    const thin = ledgerOf(FROM, TO, { US: (d) => (d < "2026-08-31" && d > "2026-08-10" ? null : usDay(d)) });
    const c = companyShelf({ beauty: thin }, APR).lanes[0].change;
    expect(c.why).toBe("thin");
    expect(c.caution).toBe(true);
  });

  it("says 'collected only since' in neutral when the ladder does not reach back (Facial, from 12 Sep)", () => {
    const face = ledgerOf("2026-09-12", TO, { US: usDay }, "beauty/face");
    const l = companyShelf({ "beauty/face": face }, APR).lanes[0];
    expect(l.state).toBe("shown");
    expect(l.change.why).toBe("not_collected");
    expect(l.change.caution).toBe(false);
    expect(l.change.detail).toBe("collected only since 12 Sep");
    expect(l.prior).toBeNull();
    expect(l.nodeLabel).toBe("Facial skin care");
    expect(nodeShortLabel("beauty")).toBe("Beauty");
  });
});

describe("absence and order", () => {
  it("returns no rows and `none` for a company with no slot-day anywhere — never a row of zeros", () => {
    const r = companyShelf({ beauty: US }, { companyId: "cosmax", ticker: "192820.KS" });
    expect(r.lanes).toEqual([]);
    expect(r.none).toBe(true);
    expect(companyShelf({}, APR).none).toBe(true);
  });

  it("orders lanes by node then marketplace, and reads its sentence from the largest shown lane", () => {
    const root = ledgerOf(FROM, TO, { UK: usDay, US: (d) => ({ place: { ...usDay(d).place, 41: L("MC9", "medicube extra") } }) });
    const face = ledgerOf("2026-09-12", TO, { US: usDay }, "beauty/face");
    const r = companyShelf({ "beauty/face": face, beauty: root }, APR);
    expect(r.lanes.map((l) => `${l.node}/${l.market}`)).toEqual(["beauty/US", "beauty/UK", "beauty/face/US"]);
    expect(largestLane(r)!.market).toBe("US");
    expect(largestLane(r)!.node).toBe("beauty");
  });

  it("picks the sentence's lane by slots a read day, so a younger ladder's bank filling up does not switch it", () => {
    // Beauty US: MC1 30 + MC2 29 + AG1 5 = 64 slot-days over 30 days read, 2.1 a day.
    // Facial US, banked from 12 Sep: the same ladder plus one more medicube listing every day,
    // MC1 18 + MC2 17 + AG1 5 + MC8 18 = 58 slot-days over 18 days, 3.2 a day. Fewer slot-days
    // only because its bank is younger; at 3.2 a day it passes 64 on its 21st day read.
    const face = ledgerOf("2026-09-12", TO, { US: (d) => ({ place: { ...usDay(d).place, 41: L("MC8", "medicube serum") } }) }, "beauty/face");
    const r = companyShelf({ beauty: US, "beauty/face": face }, APR);
    const [root, fc] = r.lanes;
    expect([root.node, root.slotDays, root.days]).toEqual(["beauty", 64, 30]);
    expect([fc.node, fc.slotDays, fc.days]).toEqual(["beauty/face", 58, 18]);
    expect(fc.meanSlots!).toBeGreaterThan(root.meanSlots!);
    expect(largestLane(r)).toBe(fc);
  });

  it("breaks a tie in slots a read day by the declared order, and never reads a held lane", () => {
    const twin = companyShelf({ beauty: ledgerOf(FROM, TO, { UK: usDay, US: usDay }) }, APR);
    expect(twin.lanes.map((l) => l.market)).toEqual(["US", "UK"]);
    expect(twin.lanes[0].meanSlots).toBe(twin.lanes[1].meanSlots);
    expect(largestLane(twin)!.market).toBe("US");
    // 10 days read: held, however many slots a day it carries.
    const young = ledgerOf("2026-09-20", TO, { US: (d) => ({ place: { ...usDay(d).place, 41: L("MC8", "medicube serum") } }) }, "beauty/face");
    const r = companyShelf({ beauty: US, "beauty/face": young }, APR);
    expect(r.lanes[1]).toMatchObject({ node: "beauty/face", state: "held", days: 10 });
    expect(largestLane(r)!.node).toBe("beauty");
  });
});
