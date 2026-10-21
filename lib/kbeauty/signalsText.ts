import { andList, stop, type ConcentrationRows } from "./companiesView";
import type { CompanyKind } from "./companyDrivers";
import { COMPANY_SHELF_NODES, largestLane, nodeShortLabel, type CompanyShelfRead, type LaneRead } from "./companyShelf";
import { MIN_HISTORY_DAYS } from "./historyNodes";
import { FLOOR_REASONS, SLOT_CHANGE_CAVEAT, atLeast, floorSentence, partOfFloor } from "./amazonTerms";
import { INCUMBENCY_DAYS, type LaneConcentration } from "./shelfConcentration";
import { formatPct, formatPp, formatTonnes, formatUsd } from "./tradeFormat";
import { markText } from "./tradeNotes";
import { dayMonthLabel, monthLabel } from "./tradePeriods";
import { theName } from "./tradeRegions";
import { BREADTH_WINDOW, RESIDUAL, contributionsDrawn, hasBreadthReading, type BreadthMonth, type ContributionMarks, type Contributions, type SlotClass, type UnitValueRow, type UnitValueSplit } from "./tradeBreadth";
import { UNIVERSE_REVIEWED_ON } from "./universe";
import type { Movement } from "./trade";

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

/** "Beauty" and "Facial skin care": the ladders On Amazon reads, named — never "the Amazon ladders", as if Japan's Makeup ladder were among them. */
const SHELF_LADDERS = COMPANY_SHELF_NODES.map(nodeShortLabel);

/**
 * On Amazon's floor sentence: it prints slot, listing and brand counts with ≥
 * ("≥3 listings of ≥2 brands", "≥0.05" a day, "≥4 (1)"), and the company's
 * top-10 days bare — a floor too: a day its only top-10 listing was untitled or
 * missed is not counted. The top listing's own days on the list ("on 12 of 20
 * days read") are its ASIN's, not a floor (amazonTerms.FloorDays).
 */
export const COMPANY_SHELF_FLOORS = floorSentence(["slot", "listing", "brand"], { days: ["top-10 days"], reasons: FLOOR_REASONS });

// Framing points 1, 2 and 5 (amazonTerms), clear of BANNED_WORDS. "The markets shown": a lane under MIN_HISTORY_DAYS (Japan's, for now) is left out of the table.
export const COMPANY_SHELF_LIMIT = `Ranks in the Amazon Best Sellers top 100 on the ${andList(SHELF_LADDERS)} lists in the markets shown, read once a day — Amazon's own relative ranking; slots are listings, not units, revenue or market share. ${SLOT_CHANGE_CAVEAT} ${COMPANY_SHELF_FLOORS}`;

export const NO_OWN_BRANDS = "No brands of its own; the board credits a listing to its brand's owner, not to its manufacturer or distributor.";

/** Standing, neutral notes per company (Amorepacific's Holdings brands). */
export const COMPANY_SHELF_NOTES: Record<string, string> = {
  amorepacific:
    "Innisfree and Etude belong to Amorepacific Holdings (002790.KS) and are not counted here, although some of their overseas sales run through Amorepacific's subsidiaries and sit in its revenue lines.",
};

/**
 * "≥29 medicube listings", "≥3 listings of ≥2 brands": counts of attributed
 * listings and brands, so floors (≥), as the lane's table prints them — an
 * untitled slot or a matcher miss can hide another of its brands, as Today,
 * Movement and Who holds mark theirs. One brand is named, not counted.
 */
function listingsPhrase(l: LaneRead): string {
  const n = l.listings;
  const listings = n === 1 ? "listing" : "listings";
  return l.brands.length === 1 ? `${atLeast(n)} ${l.brands[0]} ${listings}` : `${atLeast(n)} ${listings} of ${atLeast(l.brands.length)} brands`;
}

function topListingClause(l: LaneRead): string {
  const t = l.topListing;
  if (!t) return "";
  // One listing: worded from the floored count before it ("≥1 … listing"), as On Amazon's cell is — never "one listing" beside a floor.
  if (t.single) return "; all of it was the one titled listing seen";
  return t.bound
    ? `; its top listing was ≤${pct0(t.share)} of its rank-weighted slot-days`
    : `; its top listing was ${pct0(t.share)} of its rank-weighted slot-days among titled listings`;
}

/** "the last 30 days", or a shorter lane's own span: "20 Sep – 5 Oct". */
export function laneSpanText(l: Pick<LaneRead, "span">): string {
  return l.span.full ? "the last 30 days" : `${dayMonthLabel(l.span.from)} – ${dayMonthLabel(l.span.to)}`;
}

/** Calendar days from `from` to `to`, both counted. */
const calendarDays = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/**
 * What a lane's share is taken over, worded by what it is. The share is the
 * company's slot-days ÷ attributed K-brand slot-days on the days READ, so it
 * is "over the last 30 days" only when every day of the span was read;
 * otherwise it is "on the 28 days read in the last 30" — the definition of the
 * number, never a 28-day figure printed as a 30-day one.
 */
export function laneShareSpanText(l: Pick<LaneRead, "span" | "days">): string {
  const length = calendarDays(l.span.from, l.span.to);
  const all = l.days >= length;
  if (l.span.full) return all ? `over the last ${length} days` : `on the ${l.days} days read in the last ${length}`;
  const from = dayMonthLabel(l.span.from);
  const to = dayMonthLabel(l.span.to);
  return all ? `over ${from} – ${to}` : `on the ${l.days} days read from ${from} to ${to}`;
}

/**
 * The card's sentence for the company's largest lane — or, for a company with
 * no slot-day on any lane, that fact, only when every ladder was read
 * (`allRead`). Null text when there is no complete read to state (the fold is
 * left out).
 */
export function companyShelfText(name: string, kind: CompanyKind, read: CompanyShelfRead | null, opts: { allRead?: boolean } = {}): { text: string | null; limit: string; notes: string[] } {
  const notes: string[] = [];
  if (read?.companyId && COMPANY_SHELF_NOTES[read.companyId]) notes.push(COMPANY_SHELF_NOTES[read.companyId]);
  if (read?.equityAccounted.length) notes.push(stop(`Equity-accounted, not counted: ${andList(read.equityAccounted)}`));
  notes.push(`Ownership map reviewed ${dayMonthLabel(UNIVERSE_REVIEWED_ON)} ${UNIVERSE_REVIEWED_ON.slice(0, 4)}.`);
  const limit = COMPANY_SHELF_LIMIT;
  if (kind === "odm" || kind === "distributor") return { text: NO_OWN_BRANDS, limit, notes };
  if (!read) return { text: null, limit, notes };
  // "On the days read": a floor over the days each ladder was read, as the Reference says of the same fact.
  // A zero is a floor too (framing point 5), worded as the Reference words it: "no attributed slot … — a floor, not proof of absence".
  if (read.none) return { text: opts.allRead === false ? null : `${name} held no attributed K-brand slot on the ${SHELF_LADDERS.join(" or ")} lists on the days read in the last 30 days (a floor, not proof of absence).`, limit, notes };
  const l = largestLane(read);
  if (!l) return { text: null, limit, notes };
  const text =
    `On Amazon ${l.marketLabel} · ${l.nodeLabel}, ${name} held ${pct0(l.share ?? 0)} of attributed K-brand slot-days ${laneShareSpanText(l)}, ` +
    `across ${listingsPhrase(l)} (${l.durable} durable)${topListingClause(l)}.`;
  return { text, limit, notes };
}

/** The change cell: green / red / grey on the slot band, amber when not comparable, neutral when not collected. */
export function laneChangeTone(l: LaneRead): Tone {
  if (l.change.why) return l.change.caution ? "caution" : "neutral";
  return l.change.direction ?? "neutral";
}

// ─── R2.2 Breadth and concentration ─────────────────────────────────────────

/** A direction-matrix dot: green / red / grey. Only a direction is drawn; any other slot is blank. */
export function slotTone(c: SlotClass): Tone {
  return c === "up" || c === "down" || c === "flat" ? c : "neutral";
}

/** A contribution bar: green / red, grey under the pp flat band. */
export function contributionTone(m: Movement | null): Tone {
  return m ?? "neutral";
}

function windowWords(b: { period: string }): string {
  return `the ${BREADTH_WINDOW} months to ${monthLabel(b.period)}`;
}

/** The section's limit: what the count and the bars are, once. */
export function breadthLimit(): string {
  return "Directions and pp of Korea-reported shipments by destination, not sell-through; Rest of world is one residual (World minus every named destination); Hong Kong, the Netherlands, Poland, the UAE and Singapore forward goods elsewhere; a count is not a size.";
}

/**
 * The count, in the words the Exports sentence and the Overview's Exports
 * line share: "rose in 10 of 12 destinations compared". "Compared" is the
 * honest denominator — a bloc left out by rule (a small base, a definition
 * change) is not in it.
 */
export function breadthCountPhrase(b: BreadthMonth): string {
  return `rose in ${b.up} of ${b.of} destinations compared`;
}

/**
 * The section's sentence: how many destinations rose, and the named
 * destination contributing most when the rule allows one — only for a month with
 * a complete reading (`hasBreadthReading`); null otherwise. "Named": Rest of
 * world, a residual, is never it, and is counted among the destinations, so
 * the sentence says so rather than call its pick the largest. The count is
 * always the 3-month YoY; the contributor clause is over the window of `c` —
 * the toggle's 3 or 12 months — and says which when it is not the count's.
 * `marks` letter each figure of that clause that holds an entry
 * (contributionMarks), in markText's form.
 */
export function breadthText(b: BreadthMonth, c?: Contributions | null, marks?: ContributionMarks | null): SignalText | null {
  if (!hasBreadthReading(b)) return null;
  const limit = breadthLimit();
  let text = `In ${windowWords(b)} against a year earlier, exports ${breadthCountPhrase(b)}`;
  const more: string[] = [];
  if (b.down) more.push(`fell in ${b.down}`);
  if (b.flat) more.push(`moved less than ±1% in ${b.flat}`);
  text += more.length ? `, ${andList(more)}.` : ".";
  if (contributionsDrawn(c ?? null) && c!.largest && c!.world.pct != null) {
    const rw = residualBeside(c);
    const over = c!.len === BREADTH_WINDOW ? "The named destination contributing most was" : `Over the ${c!.len} months to ${monthLabel(c!.period)}, the named destination contributing most was`;
    text += ` ${over} ${theName(c!.largest.label)}, ${formatPp(c!.largest.pp)}${markText(marks?.largest)} of World's ${formatPct(c!.world.pct)}${markText(marks?.world)}${rw ? `; Rest of world, every country outside the named destinations taken together, added ${formatPp(rw.pp)}${markText(marks?.residual)}` : ""}.`;
  }
  return { text, limit };
}

/**
 * Rest of world beside the named destination. The residual is never the
 * named destination contributing most — it is several dozen countries, not a
 * destination — but when it added at least as much as the named one, as
 * printed (to 0.1pp), the sentence gives its pp too, so the named one never
 * reads as "most of the growth" (live, Aug 2026: United States and Rest of
 * world both +10.3pp).
 */
export function residualBeside(c?: Contributions | null): { pp: number } | null {
  if (!c?.largest) return null;
  const r = c.slots.find((s) => s.key === RESIDUAL);
  if (r?.pp == null) return null;
  const tenths = (x: number) => Math.round(x * 10);
  return tenths(r.pp) >= tenths(c.largest.pp) ? { pp: r.pp } : null;
}

/** Under the contribution bars: the identity the bars keep — World's change lettered as in the sentence (`world`, contributionMarks). */
export function contributionsFooter(c: Contributions, world?: readonly string[]): string | null {
  if (c.state !== "ok" || c.world.pct == null) return null;
  return `World ${formatPct(c.world.pct)}${markText(world)} = the sum of the bars`;
}

/**
 * A matrix dot's tooltip and readout: "United States Aug 2026: 3-month YoY
 * +20.0% ($1.21bn vs $1.01bn)" — directions only. `letters`: the entries its
 * windows hold, after the destination's name as on its contribution bar
 * ("Rest of world[c] Aug 2026: …").
 */
export function slotTooltip(s: BreadthMonth["slots"][number], period: string, letters?: readonly string[]): string | null {
  if (s.pct == null || (s.cls !== "up" && s.cls !== "down" && s.cls !== "flat")) return null;
  const sums = s.value != null && s.prior != null ? ` (${formatUsd(s.value)} vs ${formatUsd(s.prior)})` : "";
  return `${s.label}${markText(letters)} ${monthLabel(period)}: 3-month YoY ${formatPct(s.pct)}${sums}`;
}

// ─── R2.3 Who holds the K-beauty shelf ──────────────────────────────────────

// Framing points 1, 2 and 5 (amazonTerms): the change caveat in the board's one wording, ending on what it does not show.
export const SHELF_CONCENTRATION_LIMIT =
  `Share of attributed K-brand slot-days on one Amazon Best Sellers top-100 list, read once a day — not a share of sales; ${FLOOR_REASONS}. ${SLOT_CHANGE_CAVEAT} The top owner may be private.`;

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
  if (l.counts.brands == null || (!l.top && !l.topUnnamed)) return { text: `${where}: no K-brand charted in the 7 days to ${l.latest ? dayMonthLabel(l.latest) : "the newest read"}.`, limit };
  // Every K count is a floor (amazonTerms), whether or not a slot was untitled — marked ≥ as the visible cells are; a zero prints bare.
  const ge = (x: number) => (x > 0 ? `≥${median1(x)}` : median1(x));
  const counts = `${where}, ${ge(l.counts.brands)} K-brands from ${ge(l.counts.owners ?? 0)} owners charted on the median read day of the 7 days to ${dayMonthLabel(l.window.to)}`;
  // Fewer than 4 days read: no owner named (shelfConcentration's TOP OWNER), so the sentence stops at the counts.
  if (!l.top) return { text: `${counts}.`, limit };
  let text =
    `${counts}; ` +
    (l.tiedWith.length
      ? `${andList([l.top.name, ...l.tiedWith.map((o) => o.name)])} tied for the most K-brand slots, ${atLeast(l.top.meanSlots, 1)} of ${atLeast(l.top.meanK, 1)} a day each (${pct0(l.top.share ?? 0)} each).`
      : `${l.top.name} held the most K-brand slots, ${atLeast(l.top.meanSlots, 1)} of ${atLeast(l.top.meanK, 1)} a day (${pct0(l.top.share ?? 0)}).`);
  // Listings first seen 30+ days earlier are a floor like every count here ("≥12 of ≥18"), and all of them are the whole ("All ≥4"), never "4 of ≥4".
  if (l.incumbency.state === "ok") {
    const charted = partOfFloor(l.incumbency.charted, l.incumbency.of, { floorPart: true });
    text += ` ${charted.charAt(0).toUpperCase()}${charted.slice(1)} K-brand listings on the latest read were first seen ${INCUMBENCY_DAYS} or more days earlier.`;
  }
  return { text, limit };
}

// ─── R2.4 Volume and unit value ─────────────────────────────────────────────

export const UNIT_VALUE_LIMIT =
  "Dollars per net kilogram, FOB at the Korean border — it moves with the product mix inside one customs line (sunscreen and fillers share 3304.99), with transfer prices to companies' own subsidiaries and with the dollar, so it is not a shelf price; compare within a category, never across.";

export const UNIT_VALUE_LEGEND = "○ kilograms ● dollars per kilogram · value = kilograms × dollars per kilogram";
export const UNIT_VALUE_3M_NOTE = "3-month unit values swing widely; the 12-month reading is the steadier.";

/** A row's value cell: green / red / grey within ±1%; the rows drawn always carry a value change. */
export function unitTone(r: UnitValueRow): { value: Tone } {
  const value: Tone = r.v != null ? (Math.abs(r.v) <= 0.01 ? "flat" : r.v > 0 ? "up" : "down") : "neutral";
  return { value };
}

/** The identity in words, for a row's tooltip: "+40.0% = kg +28.0% × $/kg +9.4%"; `letters` after the name, as on the row. */
export function unitIdentityText(r: UnitValueRow, letters?: readonly string[]): string {
  const name = `${r.label}${markText(letters)}`;
  if (r.v == null || r.k == null || r.p == null) return name;
  return `${name}: ${formatPct(r.v)} = kg ${formatPct(r.k)} × $/kg ${formatPct(r.p)} (${formatTonnes(r.kg.cur)} against ${formatTonnes(r.kg.prior)})`;
}

/**
 * World's identity, in one sentence — only when World has a split. The
 * destinations drawn are exactly those with one; which are left out, and why,
 * is stated in the Reference. `marks`: the entries World's two windows hold,
 * lettered after its name — every figure in the sentence is World's.
 */
export function unitValueText(u: UnitValueSplit, bucketLabel: string, marks?: readonly string[]): SignalText | null {
  const w = u.rows[0];
  if (u.state !== "ok" || !w || w.v == null || w.k == null || w.p == null) return null;
  const span = `${u.len} months to ${monthLabel(u.period)}`;
  return {
    text: `World ${bucketLabel}${markText(marks)}, ${span} against a year earlier: value ${formatPct(w.v)} = kilograms ${formatPct(w.k)} × dollars per kilogram ${formatPct(w.p)}.`,
    limit: UNIT_VALUE_LIMIT,
  };
}

// ─── R2.5 Concentration as filed ────────────────────────────────────────────

/**
 * The block's one Limit: the 10% rule and what the shares are. It replaces
 * the 10% footnote and the separate limit, which repeated the rule back to
 * back.
 */
export const CONCENTRATION_LIMIT =
  "As filed for one period pair. The notes must disclose a customer at 10% of revenue or more (K-IFRS 1108, IFRS 8 ¶34), so 'no customer at 10% or more' means none that large, not none; customers are mostly unnamed, bases differ (consolidated or parent), and region lines are each company's own taxonomy.";

/** The lines that are recorded, as sentences; null when neither is. */
export function concentrationText(r: ConcentrationRows): SignalText | null {
  const parts = [r.customers?.text, r.region?.text].filter((x): x is string => !!x);
  return parts.length ? { text: parts.map((x) => `${x}.`).join(" "), limit: CONCENTRATION_LIMIT } : null;
}

/** Concentration as filed is never a caution and never a movement. */
export function concentrationTone(): Tone {
  return "neutral";
}
