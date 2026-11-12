/**
 * Silicon2 "Top 10 Brands by Year" — the coverage universe anchor.
 *
 * Source: Silicon2 (실리콘투, 257720.KQ) investor-relations slide, "Top 10 Brands
 * by Year", covering FY2022 → 3Q2026 (latest column transcribed from the 3Q26
 * Results deck dated 2026-11-11, p.6). Silicon2 is a listed K-beauty export
 * distributor (StyleKorean), so this is a ranking by ITS distribution scale —
 * NOT an Amazon rank and not a global market share. The two are different
 * lenses and must never be presented as the same measure:
 *   · Silicon2 rank  = brand's weight in one large exporter's book, annual.
 *   · Amazon BSR     = one marketplace's unit velocity, daily.
 * A brand can lead here and be absent from an Amazon Top 100, and vice versa.
 *
 * WHY THIS IS THE ANCHOR. It bounds the universe to 21 brands that a listed
 * exporter says actually matter, with five years of movement — history no
 * scraped daily ladder can reconstruct retroactively.
 *
 * ONLY RANKS ARE STORED. Movement (▲▼–) and new-entry flags are DERIVED from
 * consecutive years rather than transcribed from the slide's arrow glyphs, so
 * the arrows cannot silently disagree with the ranks they describe.
 */

export const SILICON2_SOURCE = {
  company: "Silicon2",
  ticker: "257720.KQ",
  title: "Top 10 Brands by Year",
  note: "Ranking by Silicon2 distribution scale — not Amazon rank, not market share",
} as const;

/** Period labels, oldest → newest. */
/** Each new deck REPLACES its "current" column (the 2Q26 deck shows
 *  2022 · 2023 · 2024 · 2025 · 2Q2026 — no 1Q2026 column). Earlier quarterly
 *  columns are kept here anyway, because the movement between them is the
 *  information, and history is append-only. */
export const SILICON2_PERIODS = ["2022", "2023", "2024", "2025", "1Q2026", "2Q2026", "3Q2026"] as const;
export type Silicon2Period = (typeof SILICON2_PERIODS)[number];

/**
 * The first quarterly column, and the full year before it. The columns before
 * it are years, so a move into it sets a quarter's rank against a year's:
 * derived like any other move, and said so where the table and its source
 * note are read.
 */
export const SILICON2_FIRST_QUARTER = SILICON2_PERIODS.find((p) => p.includes("Q"))!;
export const SILICON2_LAST_YEAR = SILICON2_PERIODS[SILICON2_PERIODS.indexOf(SILICON2_FIRST_QUARTER) - 1];

/** rank (1-10) → brand, per period. Brand strings match `universe.ts` canonical
 *  names so the bridge can resolve each to its parent company. */
export const SILICON2_TOP10: Record<Silicon2Period, string[]> = {
  "2022": [
    "COSRX",
    "SOME BY MI",
    "Pyunkang Yul",
    "Beauty of Joseon",
    "heimish",
    "BENTON",
    "Etude",
    "rom&nd",
    "Innisfree",
    "MIGUHARA",
  ],
  "2023": [
    "Beauty of Joseon",
    "COSRX",
    "Pyunkang Yul",
    "heimish",
    "SOME BY MI",
    "Anua",
    "rom&nd",
    "TOCOBO",
    "Round Lab",
    "SKIN1004",
  ],
  "2024": [
    "Beauty of Joseon",
    "Anua",
    "COSRX",
    "Round Lab",
    "TOCOBO",
    "TIRTIR",
    "SKIN1004",
    "Pyunkang Yul",
    "heimish",
    "numbuzin",
  ],
  "2025": [
    "Beauty of Joseon",
    "medicube",
    "Anua",
    "Dr.Althea",
    "Biodance",
    "SKIN1004",
    "Round Lab",
    "TOCOBO",
    "COSRX",
    "d'Alba",
  ],
  "1Q2026": [
    "medicube",
    "Beauty of Joseon",
    "Dr.Althea",
    "Biodance",
    "Anua",
    "celimax",
    "Round Lab",
    "COSRX",
    "TOCOBO",
    "SKIN1004",
  ],
  // 2Q26 Results deck (2026-08-13), p.6. Ranks only, as always. The slide's own
  // arrows agree with the derived 1Q→2Q movement for nine of ten rows; the
  // exception is Round Lab, printed ▲ while sitting at #7 in both columns. That
  // is exactly why glyphs are derived here and never transcribed.
  "2Q2026": [
    "medicube",
    "Beauty of Joseon",
    "Dr.Althea",
    "Biodance",
    "Anua",
    "COSRX",
    "Round Lab",
    "SKIN1004",
    "celimax",
    "TOCOBO",
  ],
  // 3Q26 Results deck (2026-11-11), p.6 ("브랜드 순위 TOP 10"). This slide prints
  // no arrows, so there is no glyph cross-check; instead the deck reprints the
  // 2023 · 2024 · 2025 · 2Q2026 columns, and all four match the columns above
  // rank for rank (tested). No brand is shaded as a new top-10 entry.
  "3Q2026": [
    "medicube",
    "Dr.Althea",
    "Beauty of Joseon",
    "Anua",
    "Biodance",
    "celimax",
    "COSRX",
    "SKIN1004",
    "Round Lab",
    "TOCOBO",
  ],
};

/**
 * `baseline` is the first period: there is no earlier top ten to compare
 * against, so nothing moved — it is not ten debuts. It used to be reported as
 * "new", which read as a neutral label while "new" was grey and as ten upward
 * entries once "new" took the movement green.
 */
export type RankMove = "baseline" | "new" | "up" | "down" | "flat" | "reentry";

export interface RankedBrand {
  brand: string;
  rank: number;
  period: Silicon2Period;
  prevRank: number | null;
  /** Positive = climbed. Null on a first appearance. */
  delta: number | null;
  move: RankMove;
  /** Not present in the immediately preceding period's top 10. */
  isEntry: boolean;
}

/** Derive movement for one period against the one before it. */
export function rankedBrands(period: Silicon2Period): RankedBrand[] {
  const i = SILICON2_PERIODS.indexOf(period);
  const prior = i > 0 ? SILICON2_TOP10[SILICON2_PERIODS[i - 1]] : null;
  // Everything seen before this period, for telling a re-entry from a debut.
  const everBefore = new Set(
    SILICON2_PERIODS.slice(0, i).flatMap((p) => SILICON2_TOP10[p]),
  );

  return SILICON2_TOP10[period].map((brand, idx) => {
    const rank = idx + 1;
    const prevIdx = prior?.indexOf(brand) ?? -1;
    const prevRank = prevIdx >= 0 ? prevIdx + 1 : null;
    const delta = prevRank == null ? null : prevRank - rank;
    const isEntry = prior != null && prevRank == null;
    const move: RankMove =
      prior == null
        ? "baseline"
        : prevRank == null
        ? everBefore.has(brand)
          ? "reentry"
          : "new"
        : delta! === 0
          ? "flat"
          : delta! > 0
            ? "up"
            : "down";
    return { brand, rank, period, prevRank, delta, move, isEntry };
  });
}

/** Every period, derived. */
export function allPeriods(): { period: Silicon2Period; brands: RankedBrand[] }[] {
  return SILICON2_PERIODS.map((period) => ({ period, brands: rankedBrands(period) }));
}

/** Distinct brands across the whole table — this IS the coverage universe. */
export function silicon2Universe(): string[] {
  return [...new Set(SILICON2_PERIODS.flatMap((p) => SILICON2_TOP10[p]))].sort();
}

/** Per-brand trajectory across all periods (null = outside the top 10). */
export function brandTrajectory(brand: string): (number | null)[] {
  return SILICON2_PERIODS.map((p) => {
    const i = SILICON2_TOP10[p].indexOf(brand);
    return i >= 0 ? i + 1 : null;
  });
}

/** How many top-10 slots a set of brands holds in each period — the company
 *  roll-up that Silicon2's own slide does not show. */
export function slotsByPeriod(brands: string[]): Record<Silicon2Period, number[]> {
  const set = new Set(brands);
  return Object.fromEntries(
    SILICON2_PERIODS.map((p) => [
      p,
      SILICON2_TOP10[p].map((b, i) => (set.has(b) ? i + 1 : 0)).filter(Boolean),
    ]),
  ) as Record<Silicon2Period, number[]>;
}
