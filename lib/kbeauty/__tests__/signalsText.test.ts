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
  foldedSlotText,
  laneChangeTone,
  laneConcentrationText,
  ownerTone,
  residualBeside,
  slotTone,
  slotTooltip,
  unitIdentityText,
  unitTone,
  unitValueText,
  unitWhyText,
} from "../signalsText";
import { buildTradePayload } from "../trade";
import { RESIDUAL, breadthAt, contributions, residualLabel, unitValueSplit } from "../tradeBreadth";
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
      "On Amazon US · Beauty, APR Corp held 42% of attributed K-brand slots over 30 days read, across 3 listings of 2 brands (1 durable); its top listing was ≤52% of its rank-weighted presence. Counts are floors: some slots carried no title, and the share leaves them out.",
    );
    expect(r.limit).toBe(COMPANY_SHELF_LIMIT);
    expect(r.notes).toContain("Equity-accounted, not counted: Equity Co.");
    expect(r.notes.at(-1)).toMatch(/^Ownership map reviewed \d{1,2} [A-Z][a-z]{2} 20\d\d\.$/);
  });

  it("puts 'among titled listings' after the presence it qualifies", () => {
    const lane = apr.lanes.find((l) => l.node === "beauty" && l.market === "US")!;
    const unbound = { ...apr, lanes: [{ ...lane, topListing: { ...lane.topListing!, bound: false } }] };
    const text = companyShelfText("APR Corp", "brand", unbound).text;
    expect(text).toMatch(/; its top listing was 52% of its rank-weighted presence among titled listings\./);
    expect(text).not.toMatch(/among titled listings of its/);
  });

  it("gives ODMs and the distributor one neutral sentence, an absent company one sentence, never a row of zeros", () => {
    expect(companyShelfText("Cosmax", "odm", null).text).toBe(NO_OWN_BRANDS);
    expect(companyShelfText("Silicon2", "distributor", null).text).toBe(NO_OWN_BRANDS);
    const none = companyShelf({ beauty: ROOT }, { companyId: "lg-hnh", ticker: "051900.KS" });
    expect(companyShelfText("LG H&H", "conglomerate", none).text).toBe("LG H&H held no K-brand slot on the Amazon ladders read in the last 30 days.");
  });

  it("names lanes still held when none is shown", () => {
    const held = companyShelf({ beauty: ledgerOf("2026-09-20", TO, { US: usDay }) }, { companyId: "apr", ticker: "278470.KS" });
    expect(companyShelfText("APR Corp", "brand", held).text).toBe("APR Corp's lanes have fewer than 14 days read in the last 30 days, so none is read yet: US · Beauty (10 days).");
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
  it("reads n of m read, names what was not counted and why, and the largest contributor under the rule", () => {
    const p = payload({ US: 3.0, CN: 1.1, JP: 1.2, HK: 1.05, TW: 0.93, ASEAN: 1.3, EU27: 1.6, UK: 2.2, ROW: 1.3 }, UNREAD);
    const end = p.periods.length - 1;
    const b = breadthAt(p.bases.all, p.periods, end);
    const c = contributions(p.bases.all, p.periods, end, 3);
    expect(breadthText(b, c).text).toBe(
      "In the 3 months to Aug 2026, exports rose against a year earlier in 7 of 8 read destinations, fell in 1. Not read in full, so not counted: Middle East, Russia & Central Asia and Rest of world.",
    );
    // With every bloc read, the limit can state the residual's size and the contributor is named.
    const all = payload({ US: 3.0, UK: 1.2 });
    const c2 = contributions(all.bases.all, all.periods, end, 3);
    const t2 = breadthText(breadthAt(all.bases.all, all.periods, end), c2);
    expect(t2.text).toMatch(/The largest contributing bloc was United States, \+\d+\.\dpp of World's \+\d+\.\d%\.$/);
    expect(t2.limit).toMatch(/\(World minus every named country, \d+% of World in the 3 months to Aug 2026\)/);
    expect(breadthLimit(c)).not.toMatch(/% of World in the/);
    expect(contributionsFooter(c2)).toMatch(/^World \+\d+\.\d% = the sum of the bars$/);
  });

  it("reads the contributor and Rest of world's share over the window the bars show — 12 months when toggled, and says so", () => {
    // Live, Sheet masks + 12 months: the sentence said "EU-27, +8.2pp" (3 months) beside bars of +11.8pp (12 months).
    const all = payload({ US: 3.0, UK: 1.2 });
    const end = all.periods.length - 1;
    const b = breadthAt(all.bases.all, all.periods, end);
    const c12 = contributions(all.bases.all, all.periods, end, 12);
    const t = breadthText(b, c12);
    // The count stays the 3-month YoY; the contributor clause names its own 12 months.
    expect(t.text).toMatch(/^In the 3 months to Aug 2026, exports rose against a year earlier in /);
    expect(t.text).toContain(`Over the 12 months to Aug 2026, the largest contributing bloc was ${c12.largest!.label}, ${formatPp(c12.largest!.pp)} of World's ${formatPct(c12.world.pct!)}`);
    expect(t.limit).toContain(`, ${Math.round(c12.residualShare! * 100)}% of World in the 12 months to Aug 2026)`);
    expect(breadthLimit(c12)).toBe(t.limit);
    // The component passes the toggled contributions to both.
    const src = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ExportsBreadth.tsx"), "utf8");
    expect(src).toMatch(/const text = shown \? breadthText\(shown, c\) : null;/);
    expect(src).toMatch(/\{breadthLimit\(c\)\}/);
  });

  it("gives Rest of world's pp beside the named bloc when its bar is at least as long — never names it the largest", () => {
    const end = payload({}).periods.length - 1;
    const p = payload({ US: 1.2, ROW: 3.0 });
    const c = contributions(p.bases.all, p.periods, end, 3);
    const residual = c.slots.find((s) => s.key === RESIDUAL)!;
    expect(c.largest?.key).toBe("US");
    expect(residual.pp!).toBeGreaterThan(c.largest!.pp);
    expect(residualBeside(c)).toEqual({ pp: residual.pp });
    expect(breadthText(breadthAt(p.bases.all, p.periods, end), c).text).toMatch(
      /The largest contributing bloc was United States, \+\d+\.\dpp of World's \+\d+\.\d%; Rest of world, every country outside the named blocs taken together, added \+\d+\.\dpp\.$/,
    );
    // Equal as printed (live, Aug 2026: both +10.3pp) still reads it; a bar shorter as printed does not.
    const withResidual = (pp: number) => ({ ...c, slots: c.slots.map((s) => (s.key === RESIDUAL ? { ...s, pp } : s)), largest: { ...c.largest!, pp: 10.28 } });
    expect(residualBeside(withResidual(10.27))).toEqual({ pp: 10.27 });
    expect(residualBeside(withResidual(10.24))).toBeNull();
    // No named bloc, no residual clause.
    expect(residualBeside({ ...c, largest: null })).toBeNull();
    const q = payload({ US: 3.0, UK: 1.2 });
    expect(residualBeside(contributions(q.bases.all, q.periods, end, 3))).toBeNull();
  });

  it("names a bloc folded into the residual by its own reason, in the residual label's words — amber only for not read or not comparable", () => {
    expect(foldedSlotText({ label: "Middle East", why: "unread" })).toEqual({
      word: "not read",
      title: "Middle East: not read in full for these months or a year earlier, so it is inside the residual",
      tone: "caution",
    });
    expect(foldedSlotText({ label: "EU-27", why: "break" })).toEqual({
      word: "not comparable",
      title: "EU-27: not comparable — the series' definition changes inside the windows, so it is inside the residual",
      tone: "caution",
    });
    expect(foldedSlotText({ label: "Japan", why: "no_prior" })).toEqual({
      word: "no prior on the axis",
      title: "Japan: no year-earlier window on the axis, so it is inside the residual",
      tone: "neutral",
    });
    const blocs = [
      { label: "Middle East", why: "unread" as const },
      { label: "EU-27", why: "break" as const },
      { label: "Japan", why: "no_prior" as const },
    ];
    for (const b of blocs) {
      expect(residualLabel(blocs)).toContain(`${b.label}: ${foldedSlotText(b).word}`);
      expect(foldedSlotText(b).tone, b.why).toBe(slotTone(b.why));
    }

    // Through the fold: Middle East and Russia & Central Asia unread, Japan with no series on the axis.
    const p = payload({ US: 3.0, UK: 1.2 }, UNREAD);
    const end = p.periods.length - 1;
    const series = Object.fromEntries(Object.entries(p.bases.all.series).filter(([k]) => k !== "JP")) as typeof p.bases.all.series;
    const c = contributions({ ...p.bases.all, series }, p.periods, end, 3);
    const folded = c.slots.filter((x) => x.pp == null).map((x) => [x.key, foldedSlotText(x).word, foldedSlotText(x).tone]);
    expect(folded).toEqual([
      ["JP", "no prior on the axis", "neutral"],
      ["ME", "not read", "caution"],
      ["RUCA", "not read", "caution"],
    ]);
    expect(c.slots.find((x) => x.key === RESIDUAL)!.label).toBe(
      "Rest of world + blocs not drawn (Japan: no prior on the axis; Middle East: not read; Russia & Central Asia: not read)",
    );
  });

  it("says why there is no reading", () => {
    const p = payload({}, (partner, _hs, per) => partner === "WORLD" && per === "2026-08");
    const end = p.periods.length - 1;
    expect(breadthText(breadthAt(p.bases.all, p.periods, end)).text).toBe(
      "World is not read in full for the 3 months to Aug 2026 or the same months a year earlier, so there is no breadth reading.",
    );
    const thin = { ...breadthAt(payload({}).bases.all, p.periods, end), thin: true };
    expect(breadthText(thin).text).toBe("Too few destinations read for a breadth reading in Aug 2026.");
  });

  it("colours dots and bars by movement; amber only for unread or not comparable; a small base neutral", () => {
    expect([slotTone("up"), slotTone("down"), slotTone("flat")]).toEqual(["up", "down", "flat"]);
    expect([slotTone("unread"), slotTone("break")]).toEqual(["caution", "caution"]);
    expect([slotTone("small_base"), slotTone("no_prior")]).toEqual(["neutral", "neutral"]);
    expect([contributionTone("up"), contributionTone(null)]).toEqual(["up", "neutral"]);
    const p = payload({ US: 1.2 }, UNREAD);
    const b = breadthAt(p.bases.all, p.periods, p.periods.length - 1);
    expect(slotTooltip(b.slots[0], b.period)).toMatch(/^United States Aug 2026: 3-month YoY \+20\.0% \(\$[\d.]+(mn|bn) vs \$[\d.]+(mn|bn)\)$/);
    expect(slotTooltip(b.slots.find((s) => s.key === "RUCA")!, b.period)).toMatch(/^Russia & Central Asia Aug 2026: not read in full \(\d of 6 read\), so not counted$/);
  });
});

describe("R2.3 Who holds the K-beauty shelf", () => {
  const lanes = shelfConcentration(ROOT);

  it("reads counts, the top owner and incumbency for a shown lane; held lanes say so", () => {
    expect(laneConcentrationText(lanes[0]).text).toBe(
      // 23–29 Sep: APR 15 slots (MC1 7, MC2 6, AG1 2) of 36 K slots; on 29 Sep AN1, MC1, CX1 and EQ1, all there since 1 Aug.
      "On Amazon US · Beauty, at least 4 K-brands from at least 4 owners charted on the median day of the 7 days read to 29 Sep; APR Corp held the most K-brand slots, 2.1 of 5.1 a day (42%). 4 of 4 listings on the latest ladder first charted 30 or more days earlier (4 of them since the first banked day, so they may have charted earlier).",
    );
    expect(laneConcentrationText(lanes[1]).text).toBe("On Amazon UK · Beauty: 8 banked days — shown from 14.");
    expect(laneConcentrationText(lanes[0]).limit).toBe(SHELF_CONCENTRATION_LIMIT);
    const face = laneConcentrationText(shelfConcentration(FACE)[0]).text;
    expect(face).toMatch(/Collected since 12 Sep: too recent to count listings charted 30 or more days\.$/);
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
    const t = unitValueText(u, "Skincare");
    expect(t.text).toMatch(/^World Skincare, 12 months to Aug 2026 against a year earlier: value \+\d+\.\d% = kilograms \+\d+\.\d% × dollars per kilogram (0\.0|[+−]\d+\.\d)%\. The split is shown for all 11 destinations\.$/);
    expect(t.text).not.toMatch(/same way/);
    expect(t.limit).toBe(UNIT_VALUE_LIMIT);
    expect(unitIdentityText(u.rows[1])).toMatch(/^United States: \+\d+\.\d% = kg \+\d+\.\d% × \$\/kg (0\.0|[+−]\d+\.\d)% \([\d,.]+ t against [\d,.]+ t\)$/);
    expect(UNIT_VALUE_LEGEND).toBe("○ kilograms ● dollars per kilogram · value = kilograms × dollars per kilogram");
    expect(UNIT_VALUE_3M_NOTE).toMatch(/3-month unit values swing widely/);
  });

  it("names the destinations without a split, grouped by why", () => {
    const q = payload({ US: 1.3 }, UNREAD);
    const qEnd = q.periods.length - 1;
    const u = unitValueSplit(q.bases.all, q.periods, qEnd, 12, "skincare");
    // Russia unread from Jun 2025: its bloc, and Rest of world (World less every named member), are not read in full.
    expect(unitValueText(u, "Skincare").text).toMatch(/\. The split is shown for 9 of 11 destinations; not read in full: Russia & Central Asia and Rest of world\.$/);
    // Two reasons at once: each group named with its own.
    const rows = u.rows.map((r) => (r.key === "TW" ? { ...r, k: null, p: null, why: "no_weight" as const } : r));
    expect(unitValueText({ ...u, rows }, "Skincare").text).toMatch(
      /\. The split is shown for 8 of 11 destinations; no weight reported: Taiwan; not read in full: Russia & Central Asia and Rest of world\.$/,
    );
    const heavy = u.rows.map((r) => (r.key === "JP" ? { ...r, k: null, p: null, why: "weight_missing" as const, unweighedShare: 0.012 } : r));
    expect(unitValueText({ ...u, rows: heavy }, "Skincare").text).toMatch(/; weight missing on more than 0\.5% of value: Japan; /);
  });

  it("says why a bucket or a basis has no unit value", () => {
    expect(unitValueText(unitValueSplit(p.bases.all, p.periods, end, 12, "makeup"), "Makeup").text).toBe("No unit value for Makeup: it pools 9 customs lines, so its $ per kg moves mostly with the product mix.");
    expect(unitValueText(unitValueSplit(p.bases.hs3304, p.periods, end, 12, "skincare"), "Skincare").text).toMatch(/^Unit value is read on the All cosmetics basis only/);
  });

  it("is amber only for unread, not comparable or weight missing", () => {
    const split = unitValueSplit(p.bases.all, p.periods, end, 12, "skincare");
    // World moves under 1% (one partner of 59 grew): flat, grey; the United States +30%: up.
    expect(unitTone(split.rows[0])).toEqual({ value: "flat", split: "neutral" });
    const row = split.rows[1];
    expect(unitTone(row)).toEqual({ value: "up", split: "neutral" });
    expect(unitTone({ ...row, v: null, valueWhy: "unread", why: "unread" })).toEqual({ value: "caution", split: "caution" });
    expect(unitTone({ ...row, why: "weight_missing", unweighedShare: 0.012, k: null, p: null })).toEqual({ value: "up", split: "caution" });
    expect(unitTone({ ...row, v: null, valueWhy: "small_base", why: "small_base" })).toEqual({ value: "neutral", split: "neutral" });
    expect(unitWhyText({ ...row, why: "weight_missing", unweighedShare: 0.012 })).toBe("weight missing on 1.2% of value");
    expect(unitWhyText({ ...row, why: "no_weight" })).toBe("no unit value — no weight reported");
  });
});

describe("R2.5 Concentration as filed", () => {
  it("joins the customer and region lines with the limit, neutral", () => {
    const d = driverById("genic")!;
    const t = concentrationText(concentrationRows(d, null));
    expect(t.text).toBe("Largest customer: 69.8% of revenue, H1 2026 (consolidated, unnamed, derived); H1 2025: 68.9%. Largest disclosed line: Korea parent 100% of H1 2026 revenue (H1 2025 100%) · H1 2026: compared via a proxy 100%.");
    expect(t.limit).toBe(CONCENTRATION_LIMIT);
    // The notes' 10% rule, not a ceiling on what filings name (Silicon2's Boots UK is 4.1%).
    expect(CONCENTRATION_LIMIT).toMatch(/the notes must disclose a customer at 10% of revenue or more \(K-IFRS 1108 \/ IFRS 8 ¶34\) and the business section sometimes names smaller ones/);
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
      texts.push(r.text, ...r.notes);
      const fold = companiesPayload().companies.find((c) => c.companyId === d.companyId)!.fold;
      const c = concentrationRows(d, fold);
      texts.push(concentrationText(c).text, c.customers.title, c.region.title, c.footnote);
    }
    for (const l of [...shelfConcentration(ROOT), ...shelfConcentration(FACE)]) texts.push(laneConcentrationText(l).text);
    for (const skip of [undefined, UNREAD]) {
      const p = payload({ US: 3.0, TW: 0.9, UK: 1.2 }, skip);
      const end = p.periods.length - 1;
      const b = breadthAt(p.bases.all, p.periods, end);
      const c = contributions(p.bases.all, p.periods, end, 3);
      texts.push(breadthText(b, c).text, breadthText(b, c).limit, ...b.slots.map((s) => slotTooltip(s, b.period)));
      for (const bucket of ["skincare", "functional", "sheet_masks", "makeup", "other", "total"] as const) {
        const u = unitValueSplit(p.bases.all, p.periods, end, 12, bucket);
        texts.push(unitValueText(u, bucket).text, ...u.rows.map(unitIdentityText));
      }
    }
    expect(texts.length).toBeGreaterThan(100);
    for (const t of texts) expect(bannedIn(t), t).toEqual([]);
    for (const t of texts) expect(t, t).not.toMatch(/sustainab/i);
  });
});
