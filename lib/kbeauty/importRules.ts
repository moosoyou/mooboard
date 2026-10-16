import type { ImportReporter } from "./importSource";
import type { Period } from "./tradePeriods";

/**
 * The import-share view's like-for-like rules, as plain constants — kept apart
 * from the fold (importShare.ts) and its code lists so the Reference drawer can
 * state them without pulling Japan Customs' country list into the board's
 * bundle. The fold and the Reference both read them from here.
 */

/**
 * Each market's first like-for-like month: Japan's series as the files stand,
 * and the EU-27 from the first month after the Brexit transition — not the
 * UK's exit on 31 Jan 2020: its trade with the EU was still collected through
 * Intrastat (by consignment, not origin) until the transition ended on 31 Dec
 * 2020. From Jan 2021 goods from Great Britain are
 * extra-EU imports recorded by origin (Northern Ireland's stay intra-EU).
 *
 * The US from the first month the Census Bureau's API carries (Jan 2010), with
 * no break declared: HS 3304's five six-digit lines are the same in every HS
 * edition since, and neither change in the duty-free de minimis limit shows
 * a step in this series. Such parcels were not in Census trade data (NBER
 * w32607): those of $200 or less until 10 Mar 2016, when TFTEA s. 901 raised
 * the limit to $800 (CBP Dec. 16-13), so parcels of $200–$800 left the data
 * then; and those of $800 or less until the exemption ended (2 May 2025 for
 * China and Hong Kong, 29 Aug 2025 for every other country). No Census
 * statement found says where they are recorded since, so the view states the
 * dates and HS 3304's checks only.
 *
 * 10 Mar 2016, checked on the captured answers: HS 3304's total ran $327mn,
 * $363mn, $335mn, $347mn and $372mn a month in Jan–May 2016 (−0.9% on a year
 * earlier in Mar, +26.4% in Feb, +12.0% in Apr, +17.6% in May); Korea's
 * $21.9mn, $22.4mn, $24.9mn, $24.9mn and $26.0mn (+21.4% on a year earlier in
 * Mar, +40.4% in Apr, +33.6% in May) — no step down. The low-value estimate
 * (9999.95, below; the API's answer of 2026-10-13) was flat: all countries'
 * $1.28–1.54bn a month through 2015–2016 ($1.44bn in Mar 2016, $1.54bn in
 * Mar 2015), Korea's $22–29mn but for Jul 2015's $41mn.
 *
 * 2025, checked on the 2026-10-12 answers: China's HS 3304 imports ran
 * −45% on a year earlier in May 2025; Korea's −18%, +22%, −6% and −5% in
 * Sep–Dec 2025, the total −12%, −1%, −11% and −13%. So the change between
 * the 12 months to Aug 2025 (ending at the 29 Aug 2025 cutoff; China's last
 * four after its own) and to Aug 2026 (wholly after it) is stated, with the
 * dates named in the view's Threshold line and the Reference.
 *
 * And in weight (row C's US windows straddle 29 Aug 2025), checked on the
 * HS10 answers of 2026-10-16: Korea's kilograms ran +42%, +4%, +22% and +23%
 * on a year earlier in May–Aug 2025 and +13%, +49%, +22% and +17% in Sep–Dec
 * 2025; all countries' −6%, +3%, +4% and +11%, then +4%, +12%, +2% and +10% —
 * no step at 2 May or 29 Aug 2025. 10 Mar 2016 is before the US weight
 * (US_KG_FROM), so the Threshold line's "no step" is the value's there.
 *
 * What is inside the series: the Census Bureau fully compiles imports on
 * shipments over $2,000 ($250 for certain quota items); smaller ones it
 * "rolls up" into the product detail where it can — those are in HS 3304 —
 * and the rest it estimates by country only, under 9999.95.0000 ("estimated
 * imports of low valued transactions"), outside every product
 * (census.gov/foreign-trade/guide/sec2.html, read 2026-10-12). That line, in
 * the API's answers of 2026-10-12 and -13, is no clear witness to either
 * date. China's: $413–443mn a month in Jan–Apr 2025, $657mn in May, $752mn
 * in Jun, $0.8–1.1bn from Jul 2025 — a step at its own cutoff. Every other
 * country's together: $1.56–1.84bn a month in Jan–Aug 2025 (3–14% above a
 * year earlier), $1.82–2.35bn from Sep 2025 (12–21% above in Sep–Dec 2025) —
 * a modest change, not a clear step. Korea's: $37–59mn a month from Jan 2024
 * to Nov 2025 (flat at $50–56mn in Sep–Nov 2025), $69–98mn from Dec 2025 to
 * Aug 2026 — three months after the cutoff. All countries': $2.0–2.2bn a
 * month in Jan–Apr 2025, $2.6–3.4bn from Jul 2025, the rise before 29 Aug
 * mostly China's.
 */
export const IMPORT_FIRST_MONTH = { JP: "2015-01", EU27: "2021-01", US: "2010-01" } as const satisfies Record<string, Period>;

/** Declared breaks in the HS classification: no change in share is computed across one, and no line is drawn across one. */
export const IMPORT_BREAKS: readonly Period[] = ["2028-01"];

/**
 * The notice the Census Bureau's API terms require, word for word, wherever
 * its figures are shown: the US block's source line, the view's Method and
 * the Reference. It is never reworded, and nothing beside it implies the
 * Census Bureau endorses the board.
 */
export const CENSUS_NOTICE = "This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau.";

/**
 * The Amazon stores each import block's Amazon top 100 row reads (importShelf.ts):
 * the market's own stores — the EU-27's three, each on its own line, never
 * summed. Amazon UK stays on the Shelf tab: the UK has no import block.
 */
export const IMPORT_AMAZON_STORES: Readonly<Record<ImportReporter, readonly string[]>> = {
  JP: ["JP"],
  EU27: ["DE", "FR", "ES"],
  US: ["US"],
};

/**
 * Shares that fell (importShare.ts, row B): at most this many origins per
 * span — more only where a printed tie falls at the cut — and only a fall of
 * FELL_MIN_PP or more in the printed shares.
 */
export const FELL_MAX = 3;
export const FELL_MIN_PP = 0.1;

/**
 * Row B's one Reads-as sentence, and the Reference's limit: what a falling
 * share is — an origin's imports growing more slowly, or falling more, than
 * every other origin's together, the same test Korea's own falling share is
 * read by — and what it is not. Never "Korea took share from": a share says
 * nothing about where any buyer switched.
 */
export function fellReadsAs(otherImports: string): string {
  return `A falling share means that origin's imports grew more slowly, or fell more, than ${otherImports}; it does not show where buyers switched.`;
}

/**
 * Value and weight (importShare.ts, row C): weight is the kilograms each
 * importer publishes beside the value, from the same file or call — Japan's
 * Quantity2 (KG) in the e-Stat files, Comext's QUANTITY_IN_100KG, and the
 * Census Bureau's GEN_QY1_MO (KG), which its API serves only at HS10. The US
 * series has weight from Jan 2020: the API answers 0 kg, still reading KG,
 * for every month before (checked on the research's HS10 answer for 2015 and
 * on Korea's own series for 2016–2024, read 2026-10-15 — the other countries'
 * 2016–2019 months were not read), so those months are stored with no weight,
 * never 0. Why the API has none before 2020 is not stated by the Census
 * Bureau in anything read, so the Reference says only that it reports zero.
 */
export const US_KG_FROM: Period = "2020-01";

/** Row C's label: its two measures, never "price" (the row's change in value per kg is a unit value). */
export const WEIGHT_ROW_LABEL = "Value and weight";

/** Row C's dim tail, after its first sentence, and the Method's: what value per kg is, in the fewest words. */
export const UNIT_VALUE_NOT_PRICE = "Value per kg is a unit value, not a price.";

/**
 * The Reference's limit on value per kg — what moves it, and what row C sets
 * beside what. Never displayed, these shares of Korea's value under HS
 * 3304.99 ("other"):
 *  · the US, its residual line 3304.99.50: 74% of customs value in 2025 and
 *    Jan–Aug 2026 (the research's GEN_VAL, read 2026-10-15); on the board's own
 *    CIF answers at HS10 (2026-10-16), 74.2% in 2024, 75.0% in 2025 and 75.2%
 *    in Jan–Aug 2026;
 *  · the EU, its one line 33049900: 87–88% in 2025 and Jan–Jul 2026 (Comext
 *    CN8, the research, read 2026-10-15);
 *  · Japan, whose 3304.99 is two lines (330499010, 330499090): 70.3% in 2025
 *    and 76.9% in Jan–Aug 2026 (69.2% in 2024), the e-Stat files — no single
 *    line holds most of it (38.7% in 2025 for the larger).
 * A change of mix between the US's lines moved Korea's unit value there by
 * 5.5 points in a year; within one line it cannot be seen at all.
 *
 * What row C compares: Korea's change in value per kg beside that of all
 * other origins combined — two changes, one market, the same windows — and
 * its share by weight beside its share by value, which shows only whether its
 * goods carry more or less value per kg than the market's imports as a whole.
 * Never a level, one named origin, or another market.
 */
export const UNIT_VALUE_LIMIT =
  "Value per kg is a unit value, not a price: it moves with the mix of products inside HS 3304 as well as with prices, and most of Korea's value sits under HS 3304.99, 'other' — in one line in the US and the EU (74–88%), in two in Japan (70–77%) — so a change of mix inside them cannot be seen. No level is printed: Korea's change is set only beside that of all other origins combined, in the same market over the same months — never beside one named origin or another market — and its share by weight beside its share by value says only whether its goods carry more or less value per kg than that market's imports as a whole, themselves a mix of different products.";

/**
 * What HS 3304 is not — the view's line under its header and the Reference's
 * measures print this one sentence, so "make-up and skin-care" is never read
 * as all cosmetics.
 */
export const IMPORT_SCOPE_EXCLUDES =
  "Not counted: perfume (3303), hair care (3305), oral care (3306), bath, shaving, deodorant and other 3307 preparations, and soap and skin washes such as foam cleansers (3401).";
