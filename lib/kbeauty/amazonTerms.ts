/**
 * What an Amazon-derived figure on the K-beauty board is, worded once (the
 * framing the owner approved on 21 Oct 2026). Every surface that prints a rank,
 * a slot, a K-brand count or a ratings count takes its caveat from here, so the
 * Reference, the limit lines and the tooltips cannot drift apart:
 *
 *  1. Rank, not sales: Amazon's own relative ranking within one category on one
 *     marketplace, recalculated about hourly from its sales with recent sales
 *     weighted more (no published formula); the board reads each list once a
 *     day, so a listing can enter and leave between reads. Slots are listings,
 *     not units, revenue or market share.
 *  2. A change in K-brand slots can come from K listings gaining or from other
 *     listings slowing; it does not show that K-brands sold more.
 *  3. One read is a snapshot; consistency over many reads is the track record
 *     (Shelf · Track record: the last 30 days of reads). Neither is sales.
 *  4. A window that holds a market-wide turnover is read in two halves
 *     (aboutData.MARKET_WIDE_TURNOVER_RULE).
 *  5. K-brand counts are floors, marked ≥, for three reasons; "K-brand" is a
 *     brand in the universe map, Korean-founded brands owned abroad included
 *     (and Rael, founded in Los Angeles: the map states no founding rule).
 *     Dr.Jart+ (Have & Be Co., Seoul; wholly owned by The Estée Lauder
 *     Companies, which took a minority stake first and bought the rest) is the
 *     plainest case. Erborian, co-founded by Katalin Berenyi and Hojung Lee and
 *     majority-owned by L'Occitane since Jul 2012 (the founders retained the
 *     rest), also counts, but needs a sentence to explain (universe.ts).
 *  6. Ratings counts are Amazon's global per-variation-family counts.
 *
 * Terms, one per concept across the tabs: "listing" (one ASIN on one
 * marketplace — never "SKU"), "K-brand" (never "Korean brand" or "mapped
 * brand"), "read" (never "capture" or "observed day"), "list" (never "node"
 * or "ladder"), "Amazon Best Sellers … top 100", "top listing", "untitled".
 */

/**
 * A Shelf view named in Reference prose, held together: no-break spaces on
 * both sides of "·", so a line never starts with it ("(Shelf" / "· Today)" at
 * 390px), as RankArrows holds its own "·".
 */
export const SHELF_TODAY = "Shelf\u00a0·\u00a0Today";
export const SHELF_HISTORY = "Shelf\u00a0·\u00a0History";
export const SHELF_TRACK_RECORD = "Shelf\u00a0·\u00a0Track record";

/** Point 1, for the Reference: the rank and how the board reads it. */
export const RANK_DEFINITION =
  "A rank is Amazon's own relative ranking of a listing within one category on one marketplace, recalculated about hourly from its sales, with recent sales weighted more; Amazon publishes no formula. Because each list is read once a day (Cadence and lag, above), a listing can enter and leave the top 100 between reads.";

/**
 * Points 1–3, for the Reference: what a slot is, snapshot against track record (the view that reads it, Shelf · Track
 * record, named by what it prints — how often a listing held a slot, and how high, as `SNAPSHOT_RECORD_LINE` says it),
 * and what a change in slots can come from.
 */
export const SLOT_DEFINITION =
  `A slot is a listing, not units, revenue or market share. One read is a snapshot; how consistently a listing holds a slot over many reads (in ${SHELF_TRACK_RECORD}, how often it held one over the last 30 days of reads, and how high) is its track record. Neither is sales, and a change in K-brand slots can come from K listings gaining or from other listings slowing: it does not show that K-brands sold more.`;

/**
 * Point 1's clause on how a rank is made, worded once: `RANK_SHORT`, `MOVE_CAVEAT` and History's owner card
 * (historyText.ownerRead) build their sentences on it, so the board never says it two ways.
 */
export const RANK_RECALC = "recalculated about hourly from sales, recent ones weighted more";

/** Point 1 in one sentence, for a limit line (the Overview's Shelf tile) and the lede of Shelf · Track record: recent sales weighted more, as `RANK_DEFINITION` says it. */
export const RANK_SHORT =
  `A rank is Amazon's own relative ranking in one category on one marketplace, ${RANK_RECALC}, and read here once a day; slots are listings, not units, revenue or market share.`;

/** Points 1–2 for a rank MOVE between two daily reads (Movement, the Overview's Brands tile): `RANK_RECALC`, as `RANK_SHORT` says it. */
export const MOVE_CAVEAT =
  `A rank is Amazon's own relative ranking, ${RANK_RECALC}, and read here once a day: a climb can come from the listing gaining or from others slowing, and is not a measure of units, revenue or market share.`;

/**
 * Point 3 for Shelf · Track record's lede, after `RANK_SHORT`: what the
 * snapshot and the track record each are, and that neither is sales. Its last
 * sentence is the view's whole claim; "holds a slot" is the board's one phrase
 * for being in a top 100.
 */
export const SNAPSHOT_RECORD_LINE =
  "The snapshot is the latest read; the track record is the last 30 days of reads — how often each listing held a slot in the top 100, and how high. Both are readings of rank; neither is sales.";

/**
 * Point 3's limit for the track record, for the Reference (Derived signals) and the comparison page: what keeping a slot
 * says, and that it gives no amount.
 */
export const TRACK_RECORD_LIMIT = "In the track record, a listing that keeps its slot has held Amazon's rank against the others on that store, read once a day; the rank gives no amount.";

/** What a share of rank points is not (Shelf · Track record's brand table, and the Reference). */
export const RANK_POINTS_LINE = "Rank points summarise ranks; a share of them is not a share of units, revenue or the market.";

/** Point 2 for a listing's move, after `snapshotLine` has said what a rank and a read are (Shelf · Today's coloured ▲/▼, new and re-entries). */
export const MOVE_SHORT = "A climb or an entry can come from the listing gaining or from others slowing, and is not a measure of units, revenue or market share.";

/**
 * Point 2 in one sentence, worded as the framing words it ("gaining"): every
 * line that reads a change in slots — the Overview's Shelf limit, On Amazon,
 * Who holds, the exports-and-shelf rows, Korea's share and its Reference
 * limit, and in Shelf · History the strips' legend (prior 7 · last 7), the
 * turnover card, the scorecard's header (Did it move) and each owner card's
 * Cannot say (its Watch line) — ends on "it does not show that K-brands sold
 * more".
 */
export const SLOT_CHANGE_CAVEAT = "A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.";

/** Point 5's three reasons, as a clause, wherever a line spells all three out: "untitled slots, brands outside the board's map and titles the matcher misses are not counted". */
export const FLOOR_REASONS = "untitled slots, brands outside the board's map and titles the matcher misses are not counted";

/**
 * Point 5, for the Reference: what a K-brand is, and why every count of them is
 * a floor. Only what the map holds — no inclusion rule: the map holds Rael
 * (universe.ts: "US-DOMICILED, NOT A KOREAN ISSUER … Founded 2017 in Los
 * Angeles"), which neither Korean founding nor Korean listed exposure would
 * admit, and Living Earth LLC (JIYU), a Missouri LLC whose structure is
 * unresolved. Rael is named rather than "a few founded outside Korea": it is
 * the one the map records as founded abroad.
 */
export const K_BRAND_SHORT =
  "A K-brand is a brand in the board's universe map; it includes Korean-founded brands now owned abroad (Dr.Jart+, owned by The Estée Lauder Companies) and Rael, founded in Los Angeles.";

/**
 * The definition's first sentence (`K_BRAND_SHORT`) is also the legend under
 * Shelf · History's strips, so the two cannot drift: the legend, written by
 * hand, had kept "Korean-founded brands now owned abroad included" after the
 * Reference added Rael (to 2026-10-22).
 */
export const K_BRAND_DEFINITION =
  `${K_BRAND_SHORT} K-brand counts are always floors, marked ≥: untitled slots are never counted, brands outside the map are not counted, and the matcher can miss a brand the map holds. A name too short or too common to match safely is left unattributed, since a wrong attribution is worse than none.`;

/** A listing, for the Reference: tenure and "first seen" are per ASIN. */
export const LISTING_DEFINITION =
  "A listing is one ASIN on one marketplace: a new size or a renewal is a new listing with its own history, so a listing first seen this week can be a product that held a slot before under another ASIN.";

/**
 * Point 6, for the Reference. Not "nearly the same on every store": on the
 * board's own reads of 21 Oct, 8 of the 41 ASINs held on two or more stores
 * differed by more than 15% (medicube's Jelly Cream B0DGPSZVW3: UK 18,059, US
 * 40,980; Beauty of Joseon's Relief Sun B09JVNZVH3: DE 16,565, UK 13,063).
 */
export const RATINGS_DEFINITION =
  `Star ratings and ratings counts beside a listing (${SHELF_TODAY}) are Amazon's global figures for its variation family, as each store shows them. They are often close from store to store, but not always: a store can group the variations differently, and a count can jump when Amazon regroups them. They are never a market's sales.`;

/** Point 6, for the tooltip on a listing's rating. */
export const RATINGS_TITLE = "Amazon's star rating and global ratings count for this listing's variation family, as this store shows them; they can differ by store — never this market's sales";

/**
 * Point 3, for a view of one read (Shelf · Today, the Overview's Shelf tile): `time` is the read time, "07:00 KST".
 * It points at the view that sets a read beside its track record, Shelf · Track record, in the words that view prints
 * (its lede, `SNAPSHOT_RECORD_LINE`: how often each listing held a slot, and how high) — not "presence" or "top-10
 * days", which only the Reference's reading of it names. The view's name is `SHELF_TRACK_RECORD`, held on both sides of
 * "·" as the slot definition holds it, so a phone never breaks it as "Shelf ·" / "Track record.".
 */
export function snapshotLine(time: string): string {
  return `One read a day at ${time}: a snapshot of a ranking Amazon recalculates about hourly. The track record (how often each listing held a slot over the last 30 days of reads, and how high) is in ${SHELF_TRACK_RECORD}.`;
}

/**
 * A K count as the board prints it: a floor, "≥12" — or "≥12.5" with
 * `digits`. A zero prints bare: no attributed slot was read, and "≥0" says
 * nothing a reader can use.
 *
 * Decimals are rounded DOWN: a floor rounded half-up claims more than the data
 * holds (toFixed printed 35.2857 as "≥35.3"). The 1e-9 keeps a value that is
 * exactly on a step, which binary floating point can store a hair below it
 * (1.15 * 100 = 114.99999999999999), from dropping a step.
 *
 * A value above zero that `digits` would round down to 0 prints to its first
 * non-zero decimal, still rounded down (`floorDigits`): "≥0.05", never "≥0.0"
 * beside a slot that was read (d'Alba Global, France · Beauty: 1 slot-day over
 * 20 reads).
 */
export function atLeast(n: number, digits?: number): string {
  if (digits == null) return n > 0 ? `≥${n}` : String(n);
  const d = floorDigits(n, digits);
  const t = floorTo(n, d).toFixed(d);
  return n > 0 ? `≥${t}` : t;
}

/** `n` rounded down to `digits` decimals, for a figure printed as a floor. */
export function floorTo(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.floor(n * f + 1e-9) / f;
}

/**
 * The decimals `atLeast(n, digits)` prints: `digits` — or, for a value above
 * zero that `digits` would round down to 0, as many as reach its first non-zero
 * decimal (0.05 → 2, 0.004 → 3). Zero keeps `digits` ("0.0").
 */
export function floorDigits(n: number, digits: number): number {
  let d = digits;
  while (n > 0 && floorTo(n, d) === 0 && d < 15) d++;
  return d;
}

/** The figure `atLeast(n, digits)` prints, as a number: 35.2857 → 35.2, 0.05 → 0.05. */
export function floorValue(n: number, digits: number): number {
  return floorTo(n, floorDigits(n, digits));
}

/**
 * A change in slots between two levels, as the board prints it: the printed
 * floor of `now` minus the printed floor of `then` (`floorValue`), exact on
 * their decimal grid. So a change and its levels agree wherever they sit
 * together — "≥35.2 a day against ≥33.9" reads "+1.3", never "+1.2" — and a
 * rise is never larger than the level it rose to ("≥0.05" beside "+0.05", where
 * the raw change rounded half-up printed "+0.1": d'Alba Global, France ·
 * Beauty). Every slot change the board prints is this figure (the Overview's
 * 30-day change and top owner, Who holds, On Amazon, Korea's share), and its
 * flat band and tone are read from it, so they agree with it too.
 */
export function floorChange(now: number, then: number, digits = 1): number {
  const f = 10 ** Math.max(floorDigits(now, digits), floorDigits(then, digits));
  return (Math.round(floorValue(now, digits) * f) - Math.round(floorValue(then, digits) * f)) / f;
}

/** Said once, in the Reference (About the data › Amazon, after the K-brand definition): how a decimal floor and a change between two are printed. */
export const FLOOR_ROUNDING =
  "A decimal floor is rounded down, to its first non-zero decimal when under 0.1 (≥0.05), and a change in slots is the difference of its two levels as printed, so a change never disagrees with the levels beside it.";

/** A count a view prints with ≥, by the name its floor sentence gives it. */
export type FloorCount = "K-brand" | "owner" | "slot" | "listing" | "brand";

/**
 * A count of days a view prints for an owner or a company: a floor as well —
 * a day on which its only listings sat in untitled slots, or carried titles the
 * matcher missed, is not counted — but printed without ≥ ("84 / 84 days read").
 * A single listing's days on the list are not among them: they are its ASIN's,
 * whatever its title.
 */
export type FloorDays = "days present" | "top-10 days" | "top-10 listing-days";

const joinAnd = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * A view's floor sentence, built here for every view that prints one (Who
 * holds, each owner card's Cannot say, On Amazon's limit) so their scopes
 * cannot drift: it names exactly the counts the view prints with ≥, then the
 * day counts it prints, which are floors too, printed bare:
 * "Every slot, listing and brand count is a floor (≥): untitled slots, … are
 * not counted. Top-10 days are floors for the same reasons, printed without ≥."
 * The marks are held to the word before them by no-break spaces, so neither
 * "(≥):" nor "≥." begins a line.
 */
export function floorSentence(counts: readonly FloorCount[], { days = [], reasons }: { days?: readonly FloorDays[]; reasons?: string } = {}): string {
  const head = `Every ${joinAnd(counts)} count is a floor\u00a0(≥)${reasons ? `: ${reasons}` : ""}.`;
  if (!days.length) return head;
  const d = joinAnd(days);
  return `${head} ${d.charAt(0).toUpperCase()}${d.slice(1)} are floors ${reasons ? "for the same reasons" : "too"}, printed without\u00a0≥.`;
}

/**
 * A part of a floored whole: "4 of ≥7" — or the whole, "all ≥7", when the part
 * is all of it ("4 of ≥4" read as "four of at least four"). `floorPart` marks
 * the part as a floor too ("≥4 of ≥7"), where a view prints every count as one
 * (Who holds); `sep` is " / " in a table cell.
 */
export function partOfFloor(part: number, whole: number, { floorPart = false, sep = " of " }: { floorPart?: boolean; sep?: string } = {}): string {
  if (whole > 0 && part === whole) return `all ${atLeast(whole)}`;
  return `${floorPart ? atLeast(part) : part}${sep}${atLeast(whole)}`;
}
