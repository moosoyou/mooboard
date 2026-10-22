import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { concentrationRows } from "../companiesView";
import { formatPct, formatPp } from "../tradeFormat";
import { COMPANY_DRIVERS, driverById } from "../companyDrivers";
import { companyShelf } from "../companyShelf";
import { shelfConcentration } from "../shelfConcentration";
import {
  BANNED_WORDS,
  COMPANY_SHELF_LIMIT,
  CONCENTRATION_LIMIT,
  NO_OWN_BRANDS,
  SHELF_CONCENTRATION_LIMIT,
  UNIT_VALUE_3M_NOTE,
  UNIT_VALUE_LEGEND,
  UNIT_VALUE_LIMIT,
  bannedIn,
  breadthLimit,
  breadthText,
  companyShelfText,
  concentrationChangeTone,
  concentrationText,
  concentrationTone,
  contributionTone,
  contributionsFooter,
  laneChangeTone,
  laneConcentrationText,
  ownerTone,
  residualBeside,
  slotTone,
  slotTooltip,
  unitIdentityText,
  unitTone,
  unitValueText,
} from "../signalsText";
import { buildTradePayload } from "../trade";
import { RESIDUAL, breadthAt, contributions, contributionsDrawn, hasBreadthReading, unitValueSplit } from "../tradeBreadth";
import { syntheticCells } from "./companyFixtures";
import { companiesPayload } from "./overviewFixtures";
import { L, ledgerOf, type Place } from "./shelfFixtures";

/**
 * Release 2's templates: word for word where the wording carries a rule, and
 * across a battery of inputs for the words they must never use and the hues
 * their marks may wear.
 */

const FROM = "2026-08-01";
const TO = "2026-09-29";

function usDay(date: string): { place: Record<number, Place> } {
  const place: Record<number, Place> = {
    3: L("AN1", "Anua toner"),
    5: L("MC1", "medicube cream"),
    8: L("CX1", "COSRX snail"),
    30: L("EQ1", "EquityBrand mask"),
    70: "bare",
  };
  if (date !== TO) place[20] = L("MC2", "medicube pad");
  if (date >= "2026-09-20" && date <= "2026-09-24") place[40] = L("AG1", "AGE-R device");
  return { place };
}
const ROOT = ledgerOf(FROM, TO, { US: usDay, UK: (d) => (d >= "2026-09-22" ? usDay(d) : null) });
// Facial, banked from 12 Sep: the same ladder without the AGE-R device, MC1 18 + MC2 17 = 35
// slot-days over 18 days (1.9 a day), under Beauty US's 2.1, so the card's sentence reads Beauty.
function faceDay(date: string): { place: Record<number, Place> } {
  const { place } = usDay(date);
  delete place[40];
  return { place };
}
const FACE = ledgerOf("2026-09-12", TO, { US: faceDay }, "beauty/face");

function payload(region: Record<string, number>, skip?: (p: string, hs: string, per: string) => boolean) {
  const cells = syntheticCells("2024-01", "2026-08", { region: region as never }, skip);
  return buildTradePayload({ cells, runs: [], now: new Date("2026-09-20T00:00:00Z"), keyConfigured: true, source: "banked", windowMonths: 132, since: "2024-01" });
}
const UNREAD = (p: string, hs: string, per: string) => per >= "2025-06" && (p === "RU" || (p === "IL" && hs.startsWith("3305")));

describe("R2.1 On Amazon · last 30 days", () => {
  const apr = companyShelf({ beauty: ROOT, "beauty/face": FACE }, { companyId: "apr", ticker: "278470.KS" });

  it("reads the company's largest lane in one sentence, with its limit", () => {
    const r = companyShelfText("APR Corp", "brand", apr);
    expect(r.text).toBe(
      // 64 of 154 K slot-days (MC1 30 + MC2 29 + AG1 5, of AN1, MC1, CX1, EQ1 every day plus MC2 and AG1);
      // MC1's weight 96 × 30 of 96 × 30 + 81 × 29 + 61 × 5, and #5 outranks the bare #70 every day.
      // That untitled slots make the counts floors is the limit's, once — not a clause in the sentence.
      // The brand count is a K count too (framing point 5): "of ≥2 brands", as Today's "≥19 K-brands".
      "On Amazon US · Beauty, APR Corp held 42% of attributed K-brand slot-days over the last 30 days, across ≥3 listings of ≥2 brands (1 durable); its top listing was ≤52% of its rank-weighted slot-days.",
    );
    expect(r.limit).toBe(COMPANY_SHELF_LIMIT);
    // The floor sentence names the brand count it prints with ≥ ("of ≥2 brands"), and its top-10 days, floors too though bare (amazonTerms.floorSentence).
    expect(r.limit).toContain("Every slot, listing and brand count is a floor\u00a0(≥): untitled slots, brands outside the board's map and titles the matcher misses are not counted. Top-10 days are floors for the same reasons, printed without\u00a0≥.");
    // Framing point 2 in the board's one wording (amazonTerms), ending on what a change does not show.
    expect(r.limit).toContain(
      "read once a day — Amazon's own relative ranking; slots are listings, not units, revenue or market share. A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
    );
    expect(r.notes).toContain("Equity-accounted, not counted: Equity Co.");
    expect(r.notes.at(-1)).toMatch(/^Ownership map reviewed \d{1,2} [A-Z][a-z]{2} 20\d\d\.$/);
  });

  it("puts 'among titled listings' after the slot-days it qualifies", () => {
    const lane = apr.lanes.find((l) => l.node === "beauty" && l.market === "US")!;
    const unbound = { ...apr, lanes: [{ ...lane, topListing: { ...lane.topListing!, bound: false } }] };
    const text = companyShelfText("APR Corp", "brand", unbound).text!;
    expect(text).toMatch(/; its top listing was 52% of its rank-weighted slot-days among titled listings\./);
    expect(text).not.toMatch(/among titled listings of its/);
  });

  it("words a lane whose slots were one titled listing from the floored count before it: the one seen, never \"one listing\" beside \"≥1\"", () => {
    const lane = apr.lanes.find((l) => l.node === "beauty" && l.market === "US")!;
    const one = { ...apr, lanes: [{ ...lane, listings: 1, durable: 1, brands: [lane.brands[0]], topListing: { ...lane.topListing!, single: true, bound: false } }] };
    const text = companyShelfText("APR Corp", "brand", one).text!;
    expect(text).toMatch(/across ≥1 \S+ listing \(1 durable\); all of it was the one titled listing seen\.$/);
    expect(text).not.toMatch(/all of it was one listing/);
  });

  it("gives ODMs and the distributor one neutral sentence, an absent company one sentence, never a row of zeros", () => {
    expect(companyShelfText("Cosmax", "odm", null).text).toBe(NO_OWN_BRANDS);
    expect(companyShelfText("Silicon2", "distributor", null).text).toBe(NO_OWN_BRANDS);
    const none = companyShelf({ beauty: ROOT }, { companyId: "lg-hnh", ticker: "051900.KS" });
    expect(companyShelfText("LG H&H", "conglomerate", none).text).toBe(
      "LG H&H held no attributed K-brand slot on the Beauty or Facial skin care lists on the days read in the last 30 days (a floor, not proof of absence).",
    );
    // "No slot" is a fact only when every ladder was read.
    expect(companyShelfText("LG H&H", "conglomerate", none, { allRead: false }).text).toBeNull();
  });

  it("states nothing while every lane is still held, and dates a lane read for less than 30 days", () => {
    const held = companyShelf({ beauty: ledgerOf("2026-09-20", TO, { US: usDay }) }, { companyId: "apr", ticker: "278470.KS" });
    expect(held.lanes.map((l) => l.state)).toEqual(["held"]);
    expect(companyShelfText("APR Corp", "brand", held).text).toBeNull();
    const short = companyShelf({ beauty: ledgerOf("2026-09-10", TO, { US: usDay }) }, { companyId: "apr", ticker: "278470.KS" });
    expect(companyShelfText("APR Corp", "brand", short).text).toMatch(/^On Amazon US · Beauty, APR Corp held 42% of attributed K-brand slot-days over 10 Sep – 29 Sep, /);
  });

  it("words a share taken on fewer days than the span as what it is — never 'the last 30 days'", () => {
    // Two failed reads inside the 30-day window: the share is a mean over the 28 days read.
    const gappy = ledgerOf(FROM, TO, { US: (d) => (d === "2026-09-15" || d === "2026-09-16" ? null : usDay(d)), UK: usDay });
    const read = companyShelf({ beauty: gappy }, { companyId: "apr", ticker: "278470.KS" });
    const lane = read.lanes.find((l) => l.market === "US")!;
    expect(lane.span.full).toBe(true);
    expect(lane.days).toBe(28);
    const text = companyShelfText("APR Corp", "brand", { ...read, lanes: [lane] }).text!;
    expect(text).toMatch(/^On Amazon US · Beauty, APR Corp held \d+% of attributed K-brand slot-days on the 28 days read in the last 30, /);
    expect(text).not.toMatch(/over the last 30 days/);
    // A shorter lane with a gap: its own span, and the days read inside it.
    const shortGappy = companyShelf(
      { beauty: ledgerOf("2026-09-10", TO, { US: (d) => (d === "2026-09-15" ? null : usDay(d)), UK: usDay }) },
      { companyId: "apr", ticker: "278470.KS" },
    );
    const sl = shortGappy.lanes.find((l) => l.market === "US")!;
    expect(companyShelfText("APR Corp", "brand", { ...shortGappy, lanes: [sl] }).text).toMatch(/slot-days on the 19 days read from 10 Sep to 29 Sep, /);
  });

  it("carries Amorepacific's standing note on the Holdings brands", () => {
    const am = companyShelf({ beauty: ROOT }, { companyId: "amorepacific", ticker: "090430.KS" });
    expect(companyShelfText("Amorepacific", "brand", am).notes[0]).toMatch(/^Innisfree and Etude belong to Amorepacific Holdings \(002790\.KS\) and are not counted here/);
  });

  it("colours the change green / red / grey, amber when not comparable, neutral when not collected", () => {
    const us = apr.lanes.find((l) => l.node === "beauty" && l.market === "US")!;
    expect(laneChangeTone(us)).toBe(us.change.direction);
    const face = apr.lanes.find((l) => l.node === "beauty/face")!;
    expect(face.change.why).toBe("not_collected");
    expect(laneChangeTone(face)).toBe("neutral");
  });
});

describe("R2.2 Breadth and concentration", () => {
  it("reads n of m compared and the named destination contributing most under the rule — every destination read", () => {
    const p = payload({ US: 3.0, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, AU: 1.4, ROW: 1.3 });
    const end = p.periods.length - 1;
    const b = breadthAt(p.bases.all, p.periods, end);
    const c = contributions(p.bases.all, p.periods, end, 3);
    expect(breadthText(b, c)!.text).toMatch(
      /^In the 3 months to Aug 2026 against a year earlier, exports rose in 9 of 12 destinations compared, fell in 1 and moved less than ±1% in 2\. The named destination contributing most was the EU-27, \+\d+\.\dpp of World's \+\d+\.\d%\.$/,
    );
    expect(breadthText(b, c)!.limit).toBe(breadthLimit());
    // Without drawn contributions the sentence is the count alone.
    expect(breadthText(b)!.text).toBe("In the 3 months to Aug 2026 against a year earlier, exports rose in 9 of 12 destinations compared, fell in 1 and moved less than ±1% in 2.");
    const all = payload({ US: 3.0, UK: 1.2 });
    const c2 = contributions(all.bases.all, all.periods, end, 3);
    expect(contributionsFooter(c2)).toMatch(/^World \+\d+\.\d% = the sum of the bars$/);
    // The limit is one fixed sentence: no residual share, no reason a bloc was left out.
    expect(breadthLimit()).not.toMatch(/% of World in the|not read|not counted/);
  });

  it("reads the contributor and Rest of world's share over the window the bars show — 12 months when toggled, and says so", () => {
    // Live, Sheet masks + 12 months: the sentence said "EU-27, +8.2pp" (3 months) beside bars of +11.8pp (12 months).
    const all = payload({ US: 3.0, UK: 1.2 });
    const end = all.periods.length - 1;
    const b = breadthAt(all.bases.all, all.periods, end);
    const c12 = contributions(all.bases.all, all.periods, end, 12);
    const t = breadthText(b, c12)!;
    // The count stays the 3-month YoY; the contributor clause names its own 12 months.
    expect(t.text).toMatch(/^In the 3 months to Aug 2026 against a year earlier, exports rose in /);
    expect(t.text).toContain(`Over the 12 months to Aug 2026, the named destination contributing most was the ${c12.largest!.label}, ${formatPp(c12.largest!.pp)} of World's ${formatPct(c12.world.pct!)}`);
    // The component passes the toggled contributions, and only when they can be drawn in full.
    const src = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ExportsBreadth.tsx"), "utf8");
    expect(src).toMatch(/const text = shown \? breadthText\(shown, drawn \? c : null, marks\) : null;/);
    expect(src).toMatch(/\{breadthLimit\(\)\}/);
  });

  it("gives Rest of world's pp beside the named destination when it added at least as much (to 0.1pp) — never calls the named one the largest", () => {
    const end = payload({}).periods.length - 1;
    const p = payload({ US: 1.2, ROW: 3.0 });
    const c = contributions(p.bases.all, p.periods, end, 3);
    const residual = c.slots.find((s) => s.key === RESIDUAL)!;
    expect(c.largest?.key).toBe("US");
    expect(residual.pp!).toBeGreaterThan(c.largest!.pp);
    expect(residualBeside(c)).toEqual({ pp: residual.pp });
    expect(breadthText(breadthAt(p.bases.all, p.periods, end), c)!.text).toMatch(
      /The named destination contributing most was the United States, \+\d+\.\dpp of World's \+\d+\.\d%; Rest of world, every country outside the named destinations taken together, added \+\d+\.\dpp\.$/,
    );
    // Rest of world is one of the destinations the count compares, so a contributor that is not it is never "the largest".
    expect(breadthText(breadthAt(p.bases.all, p.periods, end), c)!.text).not.toMatch(/largest/);
    // Equal as printed (live, Aug 2026: both +10.3pp) still reads it; a bar shorter as printed does not.
    const withResidual = (pp: number) => ({ ...c, slots: c.slots.map((s) => (s.key === RESIDUAL ? { ...s, pp } : s)), largest: { ...c.largest!, pp: 10.28 } });
    expect(residualBeside(withResidual(10.27))).toEqual({ pp: 10.27 });
    expect(residualBeside(withResidual(10.24))).toBeNull();
    // "At least as much" is signed, as the Reference says: a Rest of world that took away more than the named one added is not given.
    expect(residualBeside(withResidual(-12.5))).toBeNull();
    // No named bloc, no residual clause.
    expect(residualBeside({ ...c, largest: null })).toBeNull();
    const q = payload({ US: 3.0, UK: 1.2 });
    expect(residualBeside(contributions(q.bases.all, q.periods, end, 3))).toBeNull();
  });

  it("leaves the contributions card out when any bloc cannot be drawn — never a residual that is not Rest of world", () => {
    // Japan with no series on the axis: the bloc would have to be folded into the residual.
    const p = payload({ US: 3.0, UK: 1.2 });
    const end = p.periods.length - 1;
    const series = Object.fromEntries(Object.entries(p.bases.all.series).filter(([k]) => k !== "JP")) as typeof p.bases.all.series;
    const c = contributions({ ...p.bases.all, series }, p.periods, end, 3);
    expect(c.notRead.map((x) => x.key)).toEqual(["JP"]);
    expect(contributionsDrawn(c)).toBe(false);
    expect(c.largest).toBeNull();
    // The residual is always called what it is.
    expect(c.slots.find((x) => x.key === RESIDUAL)!.label).toBe("Rest of world");
    expect(contributionsDrawn(contributions(p.bases.all, p.periods, end, 3))).toBe(true);
  });

  it("has no sentence for a month without a complete reading", () => {
    // Russia unread for Feb 2025 only (the board month is still Aug 2026): the windows holding it have no reading.
    const p = payload({ US: 1.2 }, (partner, _hs, per) => partner === "RU" && per === "2025-02");
    expect(p.periods.at(-1)).toBe("2026-08");
    const b = breadthAt(p.bases.all, p.periods, p.periods.indexOf("2025-03"));
    expect(b.unread).toEqual(["RUCA", "ROW"]);
    expect(hasBreadthReading(b)).toBe(false);
    expect(breadthText(b)).toBeNull();
    const end = p.periods.length - 1;
    const thin = { ...breadthAt(p.bases.all, p.periods, end), thin: true };
    expect(breadthText(thin)).toBeNull();
    expect(breadthText(breadthAt(p.bases.all, p.periods, end))).not.toBeNull();
  });

  it("colours dots and bars by movement; any other slot is blank and neutral — no amber", () => {
    expect([slotTone("up"), slotTone("down"), slotTone("flat")]).toEqual(["up", "down", "flat"]);
    expect([slotTone("unread"), slotTone("break"), slotTone("small_base"), slotTone("no_prior")]).toEqual(["neutral", "neutral", "neutral", "neutral"]);
    expect([contributionTone("up"), contributionTone(null)]).toEqual(["up", "neutral"]);
    const p = payload({ US: 1.2 });
    const b = breadthAt(p.bases.all, p.periods, p.periods.length - 1);
    expect(slotTooltip(b.slots[0], b.period)).toMatch(/^United States Aug 2026: 3-month YoY \+20\.0% \(\$[\d.]+(mn|bn) vs \$[\d.]+(mn|bn)\)$/);
    // A slot that is not read has no tooltip: nothing is drawn there.
    const q = payload({ US: 1.2 }, (partner, _hs, per) => partner === "RU" && per === "2025-02");
    const h = breadthAt(q.bases.all, q.periods, q.periods.indexOf("2025-03"));
    expect(h.slots.find((s) => s.key === "RUCA")!.cls).toBe("unread");
    expect(slotTooltip(h.slots.find((s) => s.key === "RUCA")!, h.period)).toBeNull();
  });
});

describe("R2.3 Who holds the K-beauty shelf", () => {
  const lanes = shelfConcentration(ROOT);

  it("reads counts, the top owner and incumbency for a shown lane; the component draws shown lanes only", () => {
    expect(laneConcentrationText(lanes[0]).text).toBe(
      // 23–29 Sep: APR 15 slots (MC1 7, MC2 6, AG1 2) of 36 K slots; on 29 Sep AN1, MC1, CX1 and EQ1, all there since 1 Aug.
      // "At least 30 days" is a floor the Reference states once — no censoring clause on the face.
      "On Amazon US · Beauty, ≥4 K-brands from ≥4 owners charted on the median read day of the 7 days to 29 Sep; APR Corp held the most K-brand slots, ≥2.1 of ≥5.1 a day (42%). All ≥4 K-brand listings on the latest read were first seen 30 or more days earlier.",
    );
    expect(lanes[1].state).toBe("held");
    expect(laneConcentrationText(lanes[0]).limit).toBe(SHELF_CONCENTRATION_LIMIT);
    // A lane collected for under 30 days has no incumbency clause at all.
    const face = laneConcentrationText(shelfConcentration(FACE)[0]).text;
    expect(face).toMatch(/\(38%\)\.$/);
    expect(face).not.toMatch(/too recent|Collected since/);
    const src = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ShelfConcentration.tsx"), "utf8");
    expect(src).toMatch(/lanes\.filter\(\(l\) => l\.state === "shown"\)/);
  });

  it("is blue only for an owner buyable today; the change amber only when not comparable", () => {
    expect(ownerTone({ tradable: true })).toBe("tradable");
    expect(ownerTone({ tradable: false })).toBe("neutral");
    expect(ownerTone(null)).toBe("neutral");
    expect(concentrationChangeTone(lanes[0])).toBe(lanes[0].change.direction);
  });
});

describe("R2.4 Volume and unit value", () => {
  const p = payload({ US: 1.3 });
  const end = p.periods.length - 1;

  it("states the identity for World and for how many destinations the split is shown — never 'the same way'", () => {
    const u = unitValueSplit(p.bases.all, p.periods, end, 12, "skincare");
    const t = unitValueText(u, "Skincare")!;
    expect(t.text).toMatch(/^World Skincare, 12 months to Aug 2026 against a year earlier: value \+\d+\.\d% = kilograms \+\d+\.\d% × dollars per kilogram (0\.0|[+−]\d+\.\d)%\.$/);
    expect(t.text).not.toMatch(/same way/);
    expect(t.limit).toBe(UNIT_VALUE_LIMIT);
    expect(unitIdentityText(u.rows[1])).toMatch(/^United States: \+\d+\.\d% = kg \+\d+\.\d% × \$\/kg (0\.0|[+−]\d+\.\d)% \([\d,.]+ t against [\d,.]+ t\)$/);
    expect(UNIT_VALUE_LEGEND).toBe("○ kilograms ● dollars per kilogram · value = kilograms × dollars per kilogram");
    expect(UNIT_VALUE_3M_NOTE).toMatch(/3-month unit values swing widely/);
  });

  it("never names the destinations without a split — the rows drawn are the ones with one", () => {
    const u = unitValueSplit(p.bases.all, p.periods, end, 12, "skincare");
    const rows = u.rows.map((r) => (r.key === "TW" ? { ...r, k: null, p: null, why: "no_weight" as const } : r));
    const t = unitValueText({ ...u, rows }, "Skincare")!.text;
    expect(t).toBe(unitValueText(u, "Skincare")!.text);
    expect(t).not.toMatch(/Taiwan|not read|no weight|weight missing|shown for/);
    // A row without a split reads as its label alone: no identity to state.
    expect(unitIdentityText(rows.find((r) => r.key === "TW")!)).toBe("Taiwan");
    // World without a split: no sentence at all.
    const noWorld = u.rows.map((r) => (r.key === "WORLD" ? { ...r, k: null, p: null, why: "weight_missing" as const } : r));
    expect(unitValueText({ ...u, rows: noWorld }, "Skincare")).toBeNull();
  });

  it("has no sentence for a bucket or basis without a unit value — the reason is the Reference's", () => {
    expect(unitValueText(unitValueSplit(p.bases.all, p.periods, end, 12, "makeup"), "Makeup")).toBeNull();
    expect(unitValueText(unitValueSplit(p.bases.hs3304, p.periods, end, 12, "skincare"), "Skincare")).toBeNull();
  });

  it("colours the value by movement only — no amber", () => {
    const split = unitValueSplit(p.bases.all, p.periods, end, 12, "skincare");
    // World moves under 1% (one partner of 59 grew): flat, grey; the United States +30%: up.
    expect(unitTone(split.rows[0])).toEqual({ value: "flat" });
    const row = split.rows[1];
    expect(unitTone(row)).toEqual({ value: "up" });
    expect(unitTone({ ...row, v: null, valueWhy: "unread", why: "unread" })).toEqual({ value: "neutral" });
    expect(unitTone({ ...row, why: "weight_missing", unweighedShare: 0.012, k: null, p: null })).toEqual({ value: "up" });
  });
});

describe("R2.5 Concentration as filed", () => {
  it("joins the customer and region lines with the limit, neutral", () => {
    const d = driverById("genic")!;
    const t = concentrationText(concentrationRows(d, null))!;
    expect(t.text).toBe("Largest customer: 69.8% of revenue, H1 2026 (consolidated, unnamed, derived); H1 2025: 68.9%. Largest disclosed line: Korea parent 100% of H1 2026 revenue (H1 2025 100%) · H1 2026: compared via a proxy 100%.");
    expect(t.limit).toBe(CONCENTRATION_LIMIT);
    // The notes' 10% rule, not a ceiling on what filings name (Silicon2's Boots UK is 4.1%).
    expect(CONCENTRATION_LIMIT).toMatch(/The notes must disclose a customer at 10% of revenue or more \(K-IFRS 1108, IFRS 8 ¶34\), so 'no customer at 10% or more' means none that large, not none/);
    expect(CONCENTRATION_LIMIT).not.toMatch(/only at 10%/);
    expect(concentrationTone()).toBe("neutral");
  });
});

describe("no Release 2 sentence uses a banned word", () => {
  it("BANNED_WORDS holds the agreed stems", () => {
    expect([...BANNED_WORDS]).toEqual(["correlat", "track", "lead", "lag", "explain", "driv", "predict", "outperform", "beat", "strong", "weak", "healthy", "sustainab", "premium"]);
    expect(bannedIn("A strong lead")).toEqual(["lead", "strong"]);
  });

  it("across every template and a battery of inputs", () => {
    const texts: string[] = [COMPANY_SHELF_LIMIT, CONCENTRATION_LIMIT, SHELF_CONCENTRATION_LIMIT, UNIT_VALUE_LIMIT, UNIT_VALUE_LEGEND, UNIT_VALUE_3M_NOTE, NO_OWN_BRANDS];
    for (const d of COMPANY_DRIVERS) {
      const shelf = companyShelf({ beauty: ROOT, "beauty/face": FACE }, { companyId: d.companyId, ticker: d.ticker });
      const r = companyShelfText(d.name, d.kind, shelf);
      texts.push(...[r.text].filter((x): x is string => !!x), ...r.notes);
      const fold = companiesPayload().companies.find((c) => c.companyId === d.companyId)!.fold;
      const c = concentrationRows(d, fold);
      texts.push(...[concentrationText(c)?.text, c.customers?.title, c.region?.title].filter((x): x is string => !!x));
    }
    for (const l of [...shelfConcentration(ROOT), ...shelfConcentration(FACE)]) texts.push(laneConcentrationText(l).text);
    for (const skip of [undefined, UNREAD]) {
      const p = payload({ US: 3.0, TW: 0.9, UK: 1.2 }, skip);
      const end = p.periods.length - 1;
      const b = breadthAt(p.bases.all, p.periods, end);
      const c = contributions(p.bases.all, p.periods, end, 3);
      const t = breadthText(b, c);
      if (t) texts.push(t.text, t.limit);
      texts.push(...b.slots.map((s) => slotTooltip(s, b.period)).filter((x): x is string => !!x));
      for (const bucket of ["skincare", "functional", "sheet_masks", "makeup", "other", "total"] as const) {
        const u = unitValueSplit(p.bases.all, p.periods, end, 12, bucket);
        const ut = unitValueText(u, bucket);
        if (ut) texts.push(ut.text);
        texts.push(...u.rows.map((r) => unitIdentityText(r)));
      }
    }
    expect(texts.length).toBeGreaterThan(100);
    for (const t of texts) expect(bannedIn(t), t).toEqual([]);
    for (const t of texts) expect(t, t).not.toMatch(/sustainab/i);
  });
});
