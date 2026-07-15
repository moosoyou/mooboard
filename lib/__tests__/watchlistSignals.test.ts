import { describe, expect, it } from "vitest";
import {
  classifyWatchlistSignals,
  EARNINGS_AHEAD_DAYS,
  EARNINGS_RESULT_DAYS,
  SHARP_MOVE_HIGH_PCT,
  SHARP_MOVE_MEDIUM_PCT,
  type EarningsAheadSignal,
  type EarningsResultSignal,
  type SharpMoveSignal,
  type WatchlistSignal,
} from "../watchlistSignals";
import type { EarningsEvent, Quote } from "../types";

const TODAY = "2026-07-14";

function earnings(overrides: Partial<EarningsEvent> = {}): EarningsEvent {
  return {
    symbol: "NVDA",
    date: "2026-07-17",
    hour: "bmo",
    epsEstimate: 1.24,
    epsActual: null,
    revenueEstimate: null,
    revenueActual: null,
    ...overrides,
  };
}

function quote(overrides: Partial<Quote> = {}): Quote {
  return {
    symbol: "TSLA",
    price: 107.2,
    change: 7.2,
    changePct: 7.2,
    high: 108,
    low: 99,
    open: 101,
    prevClose: 100,
    t: 1_783_713_600,
    ...overrides,
  };
}

function classify(input: {
  symbols?: string[];
  earnings?: EarningsEvent[];
  quotes?: Quote[];
  today?: string;
}): WatchlistSignal[] {
  return classifyWatchlistSignals({
    symbols: input.symbols ?? ["NVDA", "TSLA", "AAPL"],
    earnings: input.earnings ?? [],
    quotes: input.quotes ?? [],
    today: input.today ?? TODAY,
  });
}

describe("earnings_ahead", () => {
  it("flags a report inside the window with tiered severity", () => {
    const out = classify({
      earnings: [
        earnings({ symbol: "NVDA", date: "2026-07-14" }), // 0d → high
        earnings({ symbol: "TSLA", date: "2026-07-15" }), // 1d → high
        earnings({ symbol: "AAPL", date: "2026-07-17" }), // 3d → medium
      ],
    }) as EarningsAheadSignal[];
    expect(out.map((s) => [s.symbol, s.severity, s.daysUntil])).toEqual([
      ["NVDA", "high", 0],
      ["TSLA", "high", 1],
      ["AAPL", "medium", 3],
    ]);
    expect(out.every((s) => s.kind === "earnings_ahead")).toBe(true);
  });

  it("marks days 4..7 low and excludes day 8", () => {
    const inWindow = classify({
      earnings: [earnings({ date: "2026-07-21" })], // 7d — last day in
    }) as EarningsAheadSignal[];
    expect(inWindow).toHaveLength(1);
    expect(inWindow[0].severity).toBe("low");
    expect(inWindow[0].daysUntil).toBe(EARNINGS_AHEAD_DAYS);

    expect(classify({ earnings: [earnings({ date: "2026-07-22" })] })).toEqual([]);
  });

  it("yesterday with no actual = 'numbers pending' (high), older no-actual rows are stale", () => {
    const [pending] = classify({
      earnings: [earnings({ date: "2026-07-13", hour: "amc" })], // -1d, AMC print not in feed yet
    }) as EarningsAheadSignal[];
    expect(pending.kind).toBe("earnings_ahead");
    expect(pending.daysUntil).toBe(-1);
    expect(pending.severity).toBe("high");

    expect(classify({ earnings: [earnings({ date: "2026-07-12" })] })).toEqual([]); // -2d → stale
  });

  it("treats a NaN actual as not-yet-reported rather than a fabricated result", () => {
    const [s] = classify({
      earnings: [earnings({ date: TODAY, epsActual: NaN })],
    }) as EarningsAheadSignal[];
    expect(s.kind).toBe("earnings_ahead");
    expect(s.daysUntil).toBe(0);
  });

  it("carries timing + estimate through (null estimate stays null)", () => {
    const [s] = classify({
      earnings: [earnings({ date: "2026-07-16", hour: "amc", epsEstimate: null })],
    }) as EarningsAheadSignal[];
    expect(s.hour).toBe("amc");
    expect(s.epsEstimate).toBeNull();
  });
});

describe("earnings_result", () => {
  it("classifies beat / miss with surprise math", () => {
    const out = classify({
      earnings: [
        earnings({ symbol: "AAPL", date: "2026-07-13", epsEstimate: 2.0, epsActual: 2.1 }),
        earnings({ symbol: "NVDA", date: "2026-07-13", epsEstimate: 2.0, epsActual: 1.5 }),
      ],
    }) as EarningsResultSignal[];
    const aapl = out.find((s) => s.symbol === "AAPL")!;
    const nvda = out.find((s) => s.symbol === "NVDA")!;
    expect(aapl.direction).toBe("beat");
    expect(aapl.surprisePct).toBeCloseTo(5);
    expect(aapl.severity).toBe("medium");
    expect(aapl.daysAgo).toBe(1);
    expect(nvda.direction).toBe("miss");
    expect(nvda.surprisePct).toBeCloseTo(-25);
    expect(nvda.severity).toBe("high"); // |−25%| ≥ 10
  });

  it("negative estimates use |estimate| as the surprise base", () => {
    const [s] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: -1.0, epsActual: -0.8 })],
    }) as EarningsResultSignal[];
    expect(s.direction).toBe("beat"); // lost less than feared
    expect(s.surprisePct).toBeCloseTo(20);
    expect(s.severity).toBe("high");
  });

  it("sub-cent delta reads inline (low severity, no surprise — even off a near-zero estimate)", () => {
    const [inline] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: 2.0, epsActual: 2.004 })],
    }) as EarningsResultSignal[];
    expect(inline.direction).toBe("inline");
    expect(inline.severity).toBe("low");
    expect(inline.surprisePct).toBeNull();

    // Near-zero estimate: the ratio would be +40% but the event is inline —
    // no self-contradictory "In line +40% · high" row.
    const [pennyInline] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: 0.01, epsActual: 0.014 })],
    }) as EarningsResultSignal[];
    expect(pennyInline.direction).toBe("inline");
    expect(pennyInline.severity).toBe("low");
    expect(pennyInline.surprisePct).toBeNull();
  });

  it("zero / missing / NaN estimates yield null surprise and never rank high", () => {
    const [zeroEst] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: 0, epsActual: 0.5 })],
    }) as EarningsResultSignal[];
    expect(zeroEst.surprisePct).toBeNull();
    expect(zeroEst.direction).toBe("beat");
    expect(zeroEst.severity).toBe("medium");

    const [noEst] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: null, epsActual: 1.0 })],
    }) as EarningsResultSignal[];
    expect(noEst.direction).toBe("reported");
    expect(noEst.surprisePct).toBeNull();

    const [nanEst] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: NaN, epsActual: 1.0 })],
    }) as EarningsResultSignal[];
    expect(nanEst.direction).toBe("reported");
    expect(nanEst.surprisePct).toBeNull();
  });

  it("high severity needs a material absolute delta, not just a big ratio", () => {
    const [smallAbs] = classify({
      earnings: [earnings({ date: TODAY, epsEstimate: 0.05, epsActual: 0.056 })], // +12% but 0.6¢
    }) as EarningsResultSignal[];
    expect(smallAbs.direction).toBe("beat");
    expect(smallAbs.severity).toBe("medium");
  });

  it("dedupes repeated calendar rows for the same event", () => {
    const row = earnings({ date: "2026-07-13", epsEstimate: 1, epsActual: 1.3 });
    const out = classify({ earnings: [row, { ...row }] });
    expect(out).toHaveLength(1);
  });

  it("bounds the freshness window and rejects future-dated actuals", () => {
    const edge = classify({
      earnings: [earnings({ date: "2026-07-11", epsActual: 2.1 })], // 3d ago — in
    }) as EarningsResultSignal[];
    expect(edge).toHaveLength(1);
    expect(edge[0].daysAgo).toBe(EARNINGS_RESULT_DAYS);

    expect(
      classify({ earnings: [earnings({ date: "2026-07-10", epsActual: 2.1 })] }), // 4d — out
    ).toEqual([]);
    expect(
      classify({ earnings: [earnings({ date: "2026-07-15", epsActual: 2.1 })] }), // future actual — bad data
    ).toEqual([]);
  });
});

describe("sharp_move", () => {
  it("applies the medium/high thresholds symmetrically", () => {
    expect(classify({ quotes: [quote({ changePct: 4.9 })] })).toEqual([]);
    const med = classify({
      quotes: [quote({ changePct: SHARP_MOVE_MEDIUM_PCT })],
    }) as SharpMoveSignal[];
    expect(med[0].severity).toBe("medium");
    const high = classify({
      quotes: [quote({ changePct: -SHARP_MOVE_HIGH_PCT })],
    }) as SharpMoveSignal[];
    expect(high[0].severity).toBe("high");
    expect(high[0].changePct).toBe(-SHARP_MOVE_HIGH_PCT);
  });

  it("skips quotes without a real prior close (fresh listings) or price", () => {
    expect(classify({ quotes: [quote({ prevClose: 0, changePct: 12 })] })).toEqual([]);
    expect(classify({ quotes: [quote({ price: 0, changePct: 12 })] })).toEqual([]);
    expect(classify({ quotes: [quote({ changePct: NaN })] })).toEqual([]);
  });

  it("computes the gap and nulls it when open is missing", () => {
    const [withGap] = classify({
      quotes: [quote({ open: 104, prevClose: 100 })],
    }) as SharpMoveSignal[];
    expect(withGap.gapPct).toBeCloseTo(4);

    const [noOpen] = classify({
      quotes: [quote({ open: 0 })],
    }) as SharpMoveSignal[];
    expect(noOpen.gapPct).toBeNull();
  });
});

describe("scoping + ordering", () => {
  it("filters to watched symbols, case- and whitespace-insensitively", () => {
    const out = classify({
      symbols: [" nvda ", "TSLA"],
      earnings: [earnings({ symbol: "NVDA" }), earnings({ symbol: "MSFT" })],
      quotes: [quote({ symbol: "TSLA" }), quote({ symbol: "AMD", changePct: 9 })],
    });
    expect(out.map((s) => s.symbol).sort()).toEqual(["NVDA", "TSLA"]);
  });

  it("returns [] on empty scope or malformed today", () => {
    expect(classify({ symbols: [], quotes: [quote()] })).toEqual([]);
    expect(classify({ quotes: [quote()], today: "not-a-date" })).toEqual([]);
  });

  it("keeps multiple signals for one symbol (earnings pop = result + move)", () => {
    const out = classify({
      earnings: [earnings({ symbol: "TSLA", date: "2026-07-13", epsEstimate: 1, epsActual: 1.3 })],
      quotes: [quote({ symbol: "TSLA", changePct: 9 })],
    });
    expect(out).toHaveLength(2);
    expect(new Set(out.map((s) => s.kind))).toEqual(new Set(["earnings_result", "sharp_move"]));
  });

  it("orders severity → happened-over-upcoming → proximity, deterministically", () => {
    const out = classify({
      symbols: ["A", "B", "C", "D", "E"],
      earnings: [
        earnings({ symbol: "A", date: "2026-07-20" }), // ahead low
        earnings({ symbol: "B", date: "2026-07-14" }), // ahead high (today)
        earnings({ symbol: "C", date: "2026-07-13", epsEstimate: 2, epsActual: 2.6 }), // result high (+30%)
      ],
      quotes: [
        quote({ symbol: "D", changePct: 9 }), // move high
        quote({ symbol: "E", changePct: 6 }), // move medium
      ],
    });
    expect(out.map((s) => `${s.symbol}:${s.kind}:${s.severity}`)).toEqual([
      "C:earnings_result:high", // high + happened beats…
      "D:sharp_move:high", //      …move, which beats…
      "B:earnings_ahead:high", //  …upcoming at equal severity
      "E:sharp_move:medium",
      "A:earnings_ahead:low",
    ]);
  });
});
