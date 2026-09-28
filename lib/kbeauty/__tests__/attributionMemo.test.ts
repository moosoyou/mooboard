import { describe, expect, it } from "vitest";
import { aliasesFrom, attributeTitle, brandAttributor, normalizeAlias, type BrandAlias } from "../attribution";
import { buildHistory, type OwnerRef } from "../history";
import { LADDERS_5MK, LADDERS_PRIOR } from "../fixtures/ladders5mk";
import { KBEAUTY_COMPANIES } from "../universe";

/**
 * The history route used to re-match every titled slot on every banked day
 * against the whole alias table, re-normalizing each alias as it went — ~25 s
 * uncached in production. It now memoizes per title and normalizes each alias
 * once. Both are speed-only changes, and these tests hold them to that: on the
 * committed REAL ladders, the fast path must say exactly what the slow one did.
 */
const ALIASES = aliasesFrom(KBEAUTY_COMPANIES);
/** The same table with the precomputed needles stripped — the old code path. */
const BARE: BrandAlias[] = ALIASES.map(({ alias, brand }) => ({ alias, brand }));

const TITLES = [
  ...new Set(
    [LADDERS_PRIOR, LADDERS_5MK].flatMap((side) =>
      Object.values(side).flatMap((cap) => cap.slots.map((s) => s.title).filter((t): t is string => !!t)),
    ),
  ),
];

describe("precomputed alias needles", () => {
  it("are exactly what normalizeAlias would have produced", () => {
    for (const a of ALIASES) expect(a.needle, `${a.brand}: "${a.alias}"`).toBe(normalizeAlias(a.alias));
  });

  it("match every fixture title exactly as the unnormalized table does — brand, basis and matched alias", () => {
    // Guard against a vacuous pass: the fixture must actually exercise the matcher.
    expect(TITLES.length).toBeGreaterThan(200);
    let hits = 0;
    for (const t of TITLES) {
      const want = attributeTitle(t, BARE);
      expect(attributeTitle(t, ALIASES), t).toEqual(want);
      if (want) hits++;
    }
    expect(hits).toBeGreaterThan(20);
  });
});

describe("brandAttributor — attribution memoized by title", () => {
  it("answers every fixture title as the unmemoized path does, first time and repeated", () => {
    const attr = brandAttributor(ALIASES);
    for (let pass = 0; pass < 2; pass++) {
      for (const t of TITLES) expect(attr(t), t).toBe(attributeTitle(t, BARE)?.brand ?? null);
    }
  });

  it("remembers a miss as a miss, not as 'not yet asked'", () => {
    // Count passes over the alias table: every pass reads its first entry's
    // alias once. A memo that stored null as "unknown" would still answer null
    // — so the return value alone cannot show the miss was remembered.
    let scans = 0;
    const [first, ...rest] = ALIASES;
    const counted: BrandAlias[] = [
      {
        get alias() {
          scans++;
          return first.alias;
        },
        brand: first.brand,
        needle: first.needle,
      },
      ...rest,
    ];
    const attr = brandAttributor(counted);
    const miss = "Amazon Basics Cotton Swabs 500 Count";
    expect(attr(miss)).toBeNull();
    expect(scans).toBe(1);
    expect(attr(miss)).toBeNull();
    expect(scans).toBe(1);
  });

  it("keeps one memo per table, so a different map is never answered from another's", () => {
    const a = brandAttributor([{ alias: "medicube", brand: "medicube" }]);
    const b = brandAttributor([{ alias: "medicube", brand: "Somebody Else" }]);
    expect(a("medicube Zero Pore Pad 2.0")).toBe("medicube");
    expect(b("medicube Zero Pore Pad 2.0")).toBe("Somebody Else");
  });

  it("leaves the folded shelf history byte-identical", () => {
    // The two fixture days as a two-day window, folded both ways. Ownership is
    // a stand-in keyed on the brand, so any difference can only come from
    // attribution.
    const captures: Record<string, Record<string, (typeof LADDERS_5MK)[string]>> = {};
    for (const side of [LADDERS_PRIOR, LADDERS_5MK])
      for (const [m, cap] of Object.entries(side)) (captures[m] ??= {})[cap.date] = cap;
    const resolve = (brand: string): OwnerRef => ({ id: brand, name: brand, listed: false, expression: "none_private" });
    const fold = (attribute: (t: string) => string | null) =>
      JSON.stringify(buildHistory({ node: "beauty", captures, runs: [], attribute, resolve }));

    const slow = fold((t) => attributeTitle(t, BARE)?.brand ?? null);
    const fast = fold(brandAttributor(ALIASES));
    expect(JSON.parse(slow).attributedSlotDays).toBeGreaterThan(0);
    expect(fast).toBe(slow);
  });
});
