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
 */
export const IMPORT_FIRST_MONTH = { JP: "2015-01", EU27: "2021-01" } as const satisfies Record<string, Period>;

/** Declared breaks in the HS classification: no change in share is computed across one, and no line is drawn across one. */
export const IMPORT_BREAKS: readonly Period[] = ["2028-01"];

/**
 * What HS 3304 is not — the view's line under its header and the Reference's
 * measures print this one sentence, so "make-up and skin-care" is never read
 * as all cosmetics.
 */
export const IMPORT_SCOPE_EXCLUDES =
  "Not counted: perfume (3303), hair care (3305), oral care (3306), bath, shaving, deodorant and other 3307 preparations, and soap and skin washes such as foam cleansers (3401).";
