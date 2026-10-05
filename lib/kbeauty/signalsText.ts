import { andList, stop, type ConcentrationRows } from "./companiesView";
import type { CompanyKind } from "./companyDrivers";
import { largestLane, type CompanyShelfRead, type LaneRead } from "./companyShelf";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import { MARKETS } from "./marketplaces";
import { INCUMBENCY_DAYS, type LaneConcentration } from "./shelfConcentration";
import { formatPct, formatPp, formatTonnes, formatUsd } from "./tradeFormat";
import { dayMonthLabel, monthLabel } from "./tradePeriods";
import { BREADTH_WINDOW, RESIDUAL, notDrawnWord, type BreadthMonth, type Contributions, type SlotClass, type UnitValueRow, type UnitValueSplit } from "./tradeBreadth";
import { WHY_TEXT, type Why } from "./tradeView";
import { UNIVERSE_REVIEWED_ON } from "./universe";
import { UNWEIGHED_MAX, type Movement } from "./trade";

/**
 * Release 2's sentences — one templated sentence and one limit line per
 * reading (R2.1 company shelf, R2.2 breadth, R2.3 who holds the shelf, R2.4
 * unit value, R2.5 concentration as filed). DETERMINISTIC TEMPLATES: numbers
 * in, fixed wording out, nothing generated. The limit is mandatory UI, never a
 * tooltip: these readings are the easiest on the board to over-read.
 *
 * WORDS. Verbs a number cannot contradict — rose, fell, held, charted — and
 * never a causal, predictive or evaluative word: BANNED_WORDS lists the stems
 * a test keeps out of every sentence here. No "sustainability" anywhere: a
 * reading of breadth, durability or concentration is a reading, not a verdict.
 *
 * TONE. Each reading also says which of the board's hues its marks may wear
 * (lib/kbeauty/signal.ts): blue only for something buyable today, amber only
 * for unread / not comparable / coverage / stale, green and red only for
 * movement, and everything else — a standing fact, a share as filed — neutral.
 */

export interface SignalText {
  text: string;
  limit: string;
}

/** Stems no Release 2 sentence may contain (case-insensitive substrings). */
export const BANNED_WORDS = [
  "correlat",
  "track",
  "lead",
  "lag",
  "explain",
  "driv",
  "predict",
  "outperform",
  "beat",
  "strong",
  "weak",
  "healthy",
  "sustainab",
  "premium",
] as const;

/** The banned stems a text contains, if any. */
export function bannedIn(text: string): string[] {
  const t = text.toLowerCase();
  return BANNED_WORDS.filter((w) => t.includes(w));
}

/** The hues a Release 2 mark may wear. */
export type Tone = "tradable" | "caution" | "up" | "down" | "flat" | "neutral";

const pct0 = (x: number) => `${Math.round(x * 100)}%`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ─── R2.1 On Amazon · last 30 days ──────────────────────────────────────────

export const COMPANY_SHELF_LIMIT = `Amazon Best Sellers top-100 ranks on two ladders in ${MARKETS.length} markets — a rank, not sales; untitled slots make every count a floor; listings are credited to the owner the map records for each day, so a map change re-reads the whole window.`;

export const NO_OWN_BRANDS = "No brands of its own; the ladder credits brand owners, not their manufacturers or distributors.";

/** Standing, neutral notes per company (Amorepacific's Holdings brands). */
export const COMPANY_SHELF_NOTES: Record<string, string> = {
  amorepacific:
    "Innisfree and Etude belong to Amorepacific Holdings (002790.KS) and are not counted here, although some of their overseas sales run through Amorepacific's subsidiaries and sit in its revenue lines.",
};

function listingsPhrase(l: LaneRead): string {
  const n = l.listings;
  return l.brands.length === 1 ? `${plural(n, `${l.brands[0]} listing`)}` : `${plural(n, "listing")} of ${l.brands.length} brands`;
}

function topListingClause(l: LaneRead): string {
  const t = l.topListing;
  if (!t) return "";
  if (t.single) return "; all of it was one listing";
  return t.bound
    ? `; its top listing was ≤${pct0(t.share)} of its rank-weighted presence`
    : `; its top listing was ${pct0(t.share)} of its rank-weighted presence among titled listings`;
}

/** The card's sentence for the company's largest lane, or why there is none. */
export function companyShelfText(name: string, kind: CompanyKind, read: CompanyShelfRead | null): SignalText & { notes: string[] } {
  const notes: string[] = [];
  if (read?.companyId && COMPANY_SHELF_NOTES[read.companyId]) notes.push(COMPANY_SHELF_NOTES[read.companyId]);
  if (read?.equityAccounted.length) notes.push(stop(`Equity-accounted, not counted: ${andList(read.equityAccounted)}`));
  notes.push(`Ownership map reviewed ${dayMonthLabel(UNIVERSE_REVIEWED_ON)} ${UNIVERSE_REVIEWED_ON.slice(0, 4)}.`);
  const limit = COMPANY_SHELF_LIMIT;
  if (kind === "odm" || kind === "distributor") return { text: NO_OWN_BRANDS, limit, notes };
  if (!read) return { text: `${name}'s Amazon ladders are not loaded.`, limit, notes };
  if (read.none) return { text: `${name} held no K-brand slot on the Amazon ladders read in the last 30 days.`, limit, notes };
  const l = largestLane(read);
  if (!l) {
    const held = read.lanes.map((x) => `${x.marketLabel} · ${x.nodeLabel} (${plural(x.days, "day")})`);
    return { text: `${name}'s lanes have fewer than ${MIN_HISTORY_DAYS} days read in the last 30 days, so none is read yet: ${andList(held)}.`, limit, notes };
  }
  let text =
    `On Amazon ${l.marketLabel} · ${l.nodeLabel}, ${name} held ${pct0(l.share ?? 0)} of attributed K-brand slots over ${plural(l.days, "day")} read, ` +
    `across ${listingsPhrase(l)} (${l.durable} durable)${topListingClause(l)}.`;
  // The share is slot-days over ATTRIBUTED K-brand slot-days: an untitled slot
  // is in neither, and may or may not be the company's, so the share is not a
  // floor in either direction — only the counts are.
  if (l.floor) text += " Counts are floors: some slots carried no title, and the share leaves them out.";
  return { text, limit, notes };
}

/** The change cell: green / red / grey on the slot band, amber when not comparable, neutral when not collected. */
export function laneChangeTone(l: LaneRead): Tone {
  if (l.change.why) return l.change.caution ? "caution" : "neutral";
  return l.change.direction ?? "neutral";
}

// ─── R2.2 Breadth and concentration ─────────────────────────────────────────

const SLOT_TONE: Record<SlotClass, Tone> = {
  up: "up",
  down: "down",
  flat: "flat",
  unread: "caution",
  break: "caution",
  small_base: "neutral",
  no_prior: "neutral",
};

/**
 * The breadth section's amber hatch, in the words both of its legends use: the
 * count chart draws it for a month whose World was not read in full and for a
 * month the category's definition changes inside (no count either way), and
 * as the cap over blocs not read or not comparable; the matrix for each. So it
 * never reads "not read" alone — fourteen months of Sheet masks around Oct
 * 2019 were read in full and are hatched for the definition change.
 */
export const BREADTH_HATCH_LEGEND = "not read in full, or not comparable (definition change)";

/** A direction-matrix dot: green / red / grey; amber hatch for unread or not comparable; an empty ring for a small base. */
export function slotTone(c: SlotClass): Tone {
  return SLOT_TONE[c];
}

/** Why a bloc sits in the residual, as a reason clause for its tooltip. */
const FOLDED_REASON: Record<Why, string> = {
  unread: "not read in full for these months or a year earlier",
  break: "not comparable — the series' definition changes inside the windows",
  no_prior: "no year-earlier window on the axis",
  small_base: WHY_TEXT.small_base,
  no_weight: WHY_TEXT.no_weight,
  incomplete: WHY_TEXT.incomplete,
};

/**
 * A bloc folded into the residual, named by its own reason in the residual
 * label's words (notDrawnWord) and the direction matrix's hues: amber for not
 * read or not comparable, neutral for no prior on the axis — a standing fact,
 * not a data caution. Never "not read" for every reason.
 */
export function foldedSlotText(s: { label: string; why?: Why }): { word: string; title: string; tone: Tone } {
  const why: Why = s.why ?? "unread";
  return {
    word: notDrawnWord(why),
    title: `${s.label}: ${FOLDED_REASON[why]}, so it is inside the residual`,
    tone: why === "unread" || why === "break" || why === "no_prior" || why === "small_base" ? SLOT_TONE[why] : "neutral",
  };
}

/** A contribution bar: green / red, grey under the pp flat band. */
export function contributionTone(m: Movement | null): Tone {
  return m ?? "neutral";
}

function windowWords(b: { period: string }): string {
  return `the ${BREADTH_WINDOW} months to ${monthLabel(b.period)}`;
}

/**
 * The section's limit. Rest of world's share is the one of the contributions
 * the card shows — 3 or 12 months, as toggled — and names its months, so it
 * can never sit beside bars of a different window unlabelled.
 */
export function breadthLimit(c?: Contributions | null): string {
  const share = c && c.state === "ok" && !c.notRead.length && c.residualShare != null ? `, ${pct0(c.residualShare)} of World in the ${c.len} months to ${monthLabel(c.period)}` : "";
  return `Directions and pp of Korea-reported shipments by destination bloc — Rest of world is one residual (World minus every named country${share}); Hong Kong, the Netherlands, Poland, the UAE and Singapore forward goods elsewhere; shipments are not sell-through, and a count is not a size (see the contributions beside it).`;
}

/**
 * The section's sentence: how many blocs rose, which were not counted and
 * why, and the largest contributing bloc when the rule allows one (never the
 * residual). The count is always the 3-month YoY; the contributor clause is
 * over the window of `c` — the toggle's 3 or 12 months — and says which when
 * it is not the count's, so it matches the bars beside it.
 */
export function breadthText(b: BreadthMonth, c?: Contributions | null): SignalText {
  const limit = breadthLimit(c);
  const month = monthLabel(b.period);
  if (b.state === "world_unread") return { text: `World is not read in full for ${windowWords(b)} or the same months a year earlier, so there is no breadth reading.`, limit };
  if (b.state === "break") return { text: `The category's customs definition changes inside these windows, so there is no breadth reading for ${month}.`, limit };
  if (b.state === "no_prior") return { text: `No 3-month YoY for ${month}: the months a year earlier are not on the axis.`, limit };
  if (b.thin) return { text: `Too few destinations read for a breadth reading in ${month}.`, limit };
  const label = (keys: string[]) => andList(b.slots.filter((s) => keys.includes(s.key)).map((s) => s.label));
  let text = `In ${windowWords(b)}, exports rose against a year earlier in ${b.up} of ${b.of} read destinations`;
  const more: string[] = [];
  if (b.down) more.push(`fell in ${b.down}`);
  if (b.flat) more.push(`moved less than ±1% in ${b.flat}`);
  text += more.length ? `, ${andList(more)}.` : ".";
  if (b.unread.length) text += ` Not read in full, so not counted: ${label(b.unread)}.`;
  if (b.broken.length) text += ` Not comparable: ${label(b.broken)}.`;
  if (b.smallBase.length) text += ` Small base, not counted: ${label(b.smallBase)}.`;
  if (c?.largest && c.world.pct != null) {
    const rw = residualBeside(c);
    const over = c.len === BREADTH_WINDOW ? "The largest contributing bloc was" : `Over the ${c.len} months to ${monthLabel(c.period)}, the largest contributing bloc was`;
    text += ` ${over} ${c.largest.label}, ${formatPp(c.largest.pp)} of World's ${formatPct(c.world.pct)}${rw ? `; Rest of world, every country outside the named blocs taken together, added ${formatPp(rw.pp)}` : ""}.`;
  }
  return { text, limit };
}

/**
 * Rest of world beside the named bloc. The residual is never named as the
 * largest contributor — it is several dozen countries, not a bloc — but when
 * its bar is at least as long as the named bloc's, as printed (to 0.1pp), the
 * sentence gives its pp too, so "the largest bloc" never reads as "most of
 * the growth" (live, Aug 2026: United States and Rest of world both +10.3pp).
 * Only where a bloc is named, so every bloc was read and the residual is
 * plain Rest of world.
 */
export function residualBeside(c?: Contributions | null): { pp: number } | null {
  if (!c?.largest) return null;
  const r = c.slots.find((s) => s.key === RESIDUAL);
  if (r?.pp == null) return null;
  const tenths = (x: number) => Math.round(x * 10);
  return tenths(r.pp) >= tenths(c.largest.pp) ? { pp: r.pp } : null;
}

/** Under the contribution bars: the identity the bars keep. */
export function contributionsFooter(c: Contributions): string | null {
  if (c.state !== "ok" || c.world.pct == null) return null;
  return `World ${formatPct(c.world.pct)} = the sum of the bars`;
}

/** A matrix dot's tooltip: "United States Aug 2026: 3-month YoY +20.0% ($1.21bn vs $1.01bn)". */
export function slotTooltip(s: BreadthMonth["slots"][number], period: string): string {
  const head = `${s.label} ${monthLabel(period)}`;
  const sums = s.value != null && s.prior != null ? ` (${formatUsd(s.value)} vs ${formatUsd(s.prior)})` : "";
  if (s.pct != null && s.cls !== "small_base") return `${head}: 3-month YoY ${formatPct(s.pct)}${sums}`;
  if (s.cls === "unread") return `${head}: not read in full${s.missing ? ` (${s.missing[0]} of ${s.missing[1]} read)` : ""}, so not counted`;
  if (s.cls === "break") return `${head}: not comparable — ${WHY_TEXT.break}`;
  if (s.cls === "small_base") return `${head}: small base — ${WHY_TEXT.small_base}${sums}`;
  return `${head}: ${WHY_TEXT.no_prior}`;
}

// ─── R2.3 Who holds the K-beauty shelf ──────────────────────────────────────

export const SHELF_CONCENTRATION_LIMIT =
  "Share of attributed K-brand slot-days on one Amazon top-100 ladder — not a share of sales; untitled slots and brands the map does not know are not counted; the top owner may be private; 'first charted' is counted from the first banked day.";

/** The top owner's bar and chip: blue only when it can be bought today, grey otherwise. */
export function ownerTone(o: { tradable: boolean } | null): Tone {
  return o?.tradable ? "tradable" : "neutral";
}

/** The 7-vs-7 change: green / red / grey on the slot band; amber when not comparable; neutral when not collected. */
export function concentrationChangeTone(l: LaneConcentration): Tone {
  if (l.change.why) return l.change.caution ? "caution" : "neutral";
  return l.change.direction ?? "neutral";
}

const median1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export function laneConcentrationText(l: LaneConcentration): SignalText {
  const limit = SHELF_CONCENTRATION_LIMIT;
  const where = `On Amazon ${l.marketLabel} · ${l.nodeLabel}`;
  if (l.state === "held") return { text: `${where}: ${plural(l.observed, "banked day")} — shown from ${MIN_HISTORY_DAYS}.`, limit };
  if (!l.top || l.counts.brands == null) return { text: `${where}: no K-brand charted in the 7 days to ${l.latest ? dayMonthLabel(l.latest) : "the newest read"}.`, limit };
  const ge = l.counts.floor ? "at least " : "";
  let text =
    `${where}, ${ge}${median1(l.counts.brands)} K-brands from ${ge}${median1(l.counts.owners ?? 0)} owners charted on the median day of the ${plural(l.window.days, "day")} read to ${dayMonthLabel(l.window.to)}; ` +
    (l.tiedWith.length
      ? `${andList([l.top.name, ...l.tiedWith.map((o) => o.name)])} tied for the most K-brand slots, ${l.top.meanSlots.toFixed(1)} of ${l.top.meanK.toFixed(1)} a day each (${pct0(l.top.share ?? 0)} each).`
      : `${l.top.name} held the most K-brand slots, ${l.top.meanSlots.toFixed(1)} of ${l.top.meanK.toFixed(1)} a day (${pct0(l.top.share ?? 0)}).`);
  if (l.incumbency.state === "ok") {
    text += ` ${l.incumbency.charted} of ${l.incumbency.of} listings on the latest ladder first charted ${INCUMBENCY_DAYS} or more days earlier${l.incumbency.censored ? ` (${l.incumbency.censored} of them since the first banked day, so they may have charted earlier)` : ""}.`;
  } else {
    text += ` Collected since ${dayMonthLabel(l.incumbency.since)}: too recent to count listings charted ${INCUMBENCY_DAYS} or more days.`;
  }
  return { text, limit };
}

// ─── R2.4 Volume and unit value ─────────────────────────────────────────────

export const UNIT_VALUE_LIMIT =
  "Dollars per net kilogram, FOB at the Korean border — it moves with the product mix inside one customs line (sunscreen and fillers share 3304.99), with transfer prices to companies' own subsidiaries and with the dollar, so it is not a shelf price; compare within a category, never across.";

export const UNIT_VALUE_LEGEND = "○ kilograms ● dollars per kilogram · value = kilograms × dollars per kilogram";
export const UNIT_VALUE_3M_NOTE = "3-month unit values swing widely; the 12-month reading is the steadier.";

/** Why a row's kg / $/kg split is not shown, in words. */
export function unitWhyText(r: UnitValueRow): string | null {
  if (!r.why) return null;
  if (r.why === "weight_missing") return `weight missing on ${((r.unweighedShare ?? 0) * 100).toFixed(1)}% of value`;
  if (r.why === "no_weight") return "no unit value — no weight reported";
  if (r.why === "unread") return r.missing ? `not read in full (${r.missing[0]} of ${r.missing[1]} read)` : "not read in full";
  if (r.why === "break") return "not comparable";
  if (r.why === "small_base") return "small base";
  return WHY_TEXT[r.why];
}

/** A row's value cell: green / red / grey within ±1%; amber for unread, not comparable or weight missing; neutral otherwise. */
export function unitTone(r: UnitValueRow): { value: Tone; split: Tone } {
  const value: Tone = r.v != null ? (Math.abs(r.v) <= 0.01 ? "flat" : r.v > 0 ? "up" : "down") : r.valueWhy === "unread" || r.valueWhy === "break" ? "caution" : "neutral";
  const split: Tone = r.why === "weight_missing" || r.why === "unread" || r.why === "break" ? "caution" : "neutral";
  return { value, split };
}

/** The identity in words, for a row's tooltip: "+40.0% = kg +28.0% × $/kg +9.4%". */
export function unitIdentityText(r: UnitValueRow): string {
  if (r.v == null) return `${r.label}: ${unitWhyText(r) ?? "—"}`;
  if (r.k == null || r.p == null) return `${r.label}: value ${formatPct(r.v)}; ${unitWhyText(r)}`;
  return `${r.label}: ${formatPct(r.v)} = kg ${formatPct(r.k)} × $/kg ${formatPct(r.p)} (${formatTonnes(r.kg.cur)} against ${formatTonnes(r.kg.prior)})`;
}

/** Why a destination's split is not shown, in the few words the sentence groups by. */
const SPLIT_OUT_WORD: Record<NonNullable<UnitValueRow["why"]>, string> = {
  unread: "not read in full",
  break: "not comparable",
  small_base: "small base",
  no_prior: "no prior-year figure",
  no_weight: "no weight reported",
  weight_missing: `weight missing on more than ${UNWEIGHED_MAX * 100}% of value`,
  incomplete: "the period is not complete yet",
};

/**
 * World's identity, then for how many destinations the split is SHOWN and why
 * the rest are not — never whether they split "the same way" as World: a
 * destination with a split can move the other way on either factor.
 */
export function unitValueText(u: UnitValueSplit, bucketLabel: string): SignalText {
  const limit = UNIT_VALUE_LIMIT;
  if (u.state !== "ok") return { text: u.reason ?? "", limit };
  const w = u.rows[0];
  const span = `${u.len} months to ${monthLabel(u.period)}`;
  if (w.v == null || w.k == null || w.p == null) return { text: `World ${bucketLabel}, ${span}: ${unitWhyText(w) ?? "no reading"}.`, limit };
  const dest = u.rows.slice(1);
  const shown = dest.filter((r) => r.k != null && r.p != null).length;
  const out = new Map<string, string[]>();
  for (const r of dest) {
    if (r.k != null && r.p != null) continue;
    const word = r.why ? SPLIT_OUT_WORD[r.why] : "no reading";
    out.set(word, [...(out.get(word) ?? []), r.label]);
  }
  let text = `World ${bucketLabel}, ${span} against a year earlier: value ${formatPct(w.v)} = kilograms ${formatPct(w.k)} × dollars per kilogram ${formatPct(w.p)}.`;
  text += ` The split is shown for ${shown === dest.length ? `all ${dest.length}` : `${shown} of ${dest.length}`} destinations`;
  text += out.size ? `; ${[...out].map(([word, labels]) => `${word}: ${andList(labels)}`).join("; ")}.` : ".";
  return { text, limit };
}

// ─── R2.5 Concentration as filed ────────────────────────────────────────────

export const CONCENTRATION_LIMIT =
  "As filed for one period pair; the notes must disclose a customer at 10% of revenue or more (K-IFRS 1108 / IFRS 8 ¶34) and the business section sometimes names smaller ones; customers are mostly unnamed and bases differ (consolidated vs parent), so 'none disclosed' means none at 10% or more, not none; region lines are each company's own taxonomy.";

export function concentrationText(r: ConcentrationRows): SignalText {
  return { text: `${r.customers.text}. ${r.region.text}.`, limit: CONCENTRATION_LIMIT };
}

/** Concentration as filed is never a caution and never a movement. */
export function concentrationTone(): Tone {
  return "neutral";
}
