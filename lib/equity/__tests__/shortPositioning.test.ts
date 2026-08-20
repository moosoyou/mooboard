import { describe, expect, it } from "vitest";
import {
  crowdingOf,
  parseShortRead,
  rankConcentration,
  signalOf,
  type ShortRead,
} from "../shortPositioning";

/** Real `defaultKeyStatistics` shapes, probed 2026-08-20. Yahoo returns dates as
 *  epoch SECONDS and numbers wrapped as { raw, fmt }. */
const dks = (o: Record<string, number>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { raw: v, fmt: String(v) }]));

const SETTLEMENT = Math.floor(Date.parse("2026-07-31T00:00:00Z") / 1000);
const PRIOR = Math.floor(Date.parse("2026-06-30T00:00:00Z") / 1000);

// GME: genuinely crowded and slow to exit.
const GME = dks({
  shortPercentOfFloat: 0.1313, shortRatio: 16.16, sharesShort: 53_740_000,
  sharesShortPriorMonth: 55_860_000, dateShortInterest: SETTLEMENT,
  sharesShortPreviousMonthDate: PRIOR, floatShares: 408_810_000,
});
// TSLA: heavily covered, but never crowded and trivially easy to exit.
const TSLA = dks({
  shortPercentOfFloat: 0.0194, shortRatio: 1.61, sharesShort: 68_500_000,
  sharesShortPriorMonth: 79_110_000, dateShortInterest: SETTLEMENT,
  sharesShortPreviousMonthDate: PRIOR, floatShares: 2_820_000_000,
});
const TODAY = "2026-08-20";

describe("parseShortRead", () => {
  it("reads every leg, converting Yahoo's epoch-seconds dates", () => {
    const r = parseShortRead("GME", GME);
    expect(r).toMatchObject({
      symbol: "GME", covered: true, percentOfFloat: 0.1313, daysToCover: 16.16,
      sharesShort: 53_740_000, settlement: "2026-07-31", priorSettlement: "2026-06-30",
    });
  });

  it("marks a non-US listing as NOT COVERED, which is not the same as low", () => {
    for (const s of ["005930.KS", "0700.HK", "NVO.CO"]) {
      expect(parseShortRead(s, null).covered, s).toBe(false);
    }
    expect(parseShortRead("AAPL", null).covered).toBe(true);
  });

  it("leaves every absent field null rather than zero-filling", () => {
    const r = parseShortRead("AAPL", {});
    expect(r.percentOfFloat).toBeNull();
    expect(r.daysToCover).toBeNull();
    expect(r.settlement).toBeNull();
  });
});

describe("signalOf", () => {
  it("carries staleness as part of the reading, not as a diagnostic", () => {
    // Short interest settles twice a month and publishes ~8 business days later.
    expect(signalOf(parseShortRead("GME", GME), TODAY).staleDays).toBe(20);
  });

  it("classifies crowding off percent of float", () => {
    expect(crowdingOf(0.24)).toBe("extreme");
    expect(crowdingOf(0.1313)).toBe("high");
    expect(crowdingOf(0.06)).toBe("moderate");
    expect(crowdingOf(0.0194)).toBe("low");
    expect(crowdingOf(null)).toBeNull();
  });

  it("reads the direction of travel between settlements", () => {
    expect(signalOf(parseShortRead("TSLA", TSLA), TODAY).direction).toBe("cover");
    expect(signalOf(parseShortRead("TSLA", TSLA), TODAY).changePct).toBeCloseTo(-0.134, 2);
    const build = parseShortRead("X", dks({ sharesShort: 120, sharesShortPriorMonth: 100 }));
    expect(signalOf(build, TODAY).direction).toBe("build");
  });

  it("does not call report-to-report noise a move", () => {
    // AAPL went 140.53M -> 141.61M, under 1%. That is not shorts piling in.
    const aapl = parseShortRead("AAPL", dks({ sharesShort: 141_610_000, sharesShortPriorMonth: 140_530_000 }));
    expect(signalOf(aapl, TODAY).direction).toBe("flat");
  });

  /**
   * THE LOAD-BEARING DISTINCTION. Crowding alone is not a squeeze — if the name
   * trades enough volume the shorts can simply leave. Both legs are required,
   * which is exactly what separates GME (13% float, 16 days to cover) from a
   * crowded megacap that clears its short interest in an afternoon.
   */
  it("requires crowding AND slow exit before calling a squeeze setup", () => {
    expect(signalOf(parseShortRead("GME", GME), TODAY).squeeze).toBe(true);
    expect(signalOf(parseShortRead("TSLA", TSLA), TODAY).squeeze).toBe(false);

    const crowdedButLiquid = parseShortRead("X", dks({ shortPercentOfFloat: 0.15, shortRatio: 1.2 }));
    expect(signalOf(crowdedButLiquid, TODAY).squeeze).toBe(false);

    const slowButEmpty = parseShortRead("Y", dks({ shortPercentOfFloat: 0.01, shortRatio: 20 }));
    expect(signalOf(slowButEmpty, TODAY).squeeze).toBe(false);
  });
});

describe("rankConcentration", () => {
  const reads: ShortRead[] = [
    parseShortRead("GME", GME),
    parseShortRead("TSLA", TSLA),
    parseShortRead("005930.KS", null),
    parseShortRead("NODATA", {}),
  ];

  it("ranks the crowded to the top", () => {
    const r = rankConcentration(reads, TODAY);
    expect(r.rows.map((x) => x.read.symbol)).toEqual(["GME", "TSLA"]);
    expect(r.crowded).toBe(1);
    expect(r.squeezes).toBe(1);
  });

  /**
   * Three kinds of absence, and they must never collapse. "Not a US listing",
   * "we could not read it", and "genuinely uncrowded" are different answers, and
   * merging them lets a failed fetch render as an all-clear on positioning risk.
   */
  it("keeps not-covered, no-data and genuinely-low apart", () => {
    const r = rankConcentration(reads, TODAY);
    expect(r.uncovered).toEqual(["005930.KS"]);
    expect(r.noData).toEqual(["NODATA"]);
    expect(r.rows.find((x) => x.read.symbol === "TSLA")?.signal.crowding).toBe("low");
  });

  it("reports a shared settlement date, and null when the reads disagree", () => {
    expect(rankConcentration(reads, TODAY).settlement).toBe("2026-07-31");
    const mixed = [
      parseShortRead("GME", GME),
      parseShortRead("OLD", dks({ shortPercentOfFloat: 0.3, dateShortInterest: PRIOR })),
    ];
    expect(rankConcentration(mixed, TODAY).settlement).toBeNull();
  });

  it("returns an honest empty report for an empty watchlist", () => {
    expect(rankConcentration([], TODAY)).toMatchObject({
      rows: [], crowded: 0, squeezes: 0, builds: 0, uncovered: [], noData: [], settlement: null,
    });
  });
});
