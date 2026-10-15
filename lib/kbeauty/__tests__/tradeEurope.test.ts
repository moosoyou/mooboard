import { describe, expect, it } from "vitest";
import { buildTradePayload, compare, europeSeries, windowSum, type CellSeries } from "../trade";
import { EUROPE_TOP_N, contributionPp, cumulativeLines, europeTable, sumSeries, ytdTable } from "../tradeEurope";
import { periodRange } from "../tradePeriods";
import { EXTRA_PARTNERS, NAMED_PARTNERS, READ_PARTNERS, REGIONS, WORLD } from "../tradeRegions";
import { syntheticRuns, syntheticTradeCells } from "../fixtures/tradeSynthetic";

const THROUGH = "2026-09";
const NOW = new Date("2026-10-16T00:00:00Z");
const cells = syntheticTradeCells({ through: THROUGH, months: 36 });
const payload = buildTradePayload({ cells, runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
const eu27 = payload.bases.all.series.EU27.total!;
const s = (value: (number | null)[]): CellSeries => ({ value, kg: value.map(() => 0) });

describe("the extra partners", () => {
  it("are read, but sit in no region, so Rest of world and the board month do not depend on them", () => {
    const extras = EXTRA_PARTNERS.map((m) => m.iso2);
    expect(READ_PARTNERS).toEqual([...NAMED_PARTNERS, ...extras]);
    for (const r of REGIONS) for (const m of r.members) expect(extras).not.toContain(m.iso2);
    // Dropping every extra cell leaves the board month and every region's series as they were.
    const without = buildTradePayload({ cells: cells.filter((c) => !extras.includes(c.partner)), runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
    expect(without.status.latestBanked).toBe(payload.status.latestBanked);
    expect(without.bases.all.series.EU27).toEqual(payload.bases.all.series.EU27);
    expect(without.bases.all.series.WORLD).toEqual(payload.bases.all.series.WORLD);
  });
});

describe("the Europe cube", () => {
  it("adds up to the EU-27 every month, member by member", () => {
    const members = payload.europe.countries.filter((c) => c.eu).map((c) => europeSeries(payload.europe, "all", c.iso2));
    expect(members).toHaveLength(27);
    expect(sumSeries(members).value).toEqual(eu27.value);
  });

  it("shares one set of series between All cosmetics and the MFDS basis, which count the same lines", () => {
    expect(payload.europe.basisSet).toEqual({ all: "all", hs3304: "hs3304", mfds: "all" });
    expect(Object.keys(payload.europe.values).sort()).toEqual(["all", "hs3304"]);
  });

  it("marks only the Netherlands and Poland as hubs, and lists the UK, Switzerland, Norway and Türkiye outside the EU", () => {
    expect(payload.europe.countries.filter((c) => c.hub).map((c) => c.iso2)).toEqual(["NL", "PL"]);
    expect(payload.europe.countries.filter((c) => !c.eu).map((c) => c.iso2)).toEqual(["GB", "CH", "NO", "TR"]);
  });
});

describe("europeTable", () => {
  const t = europeTable(payload.europe, "all", eu27, payload.periods)!;

  it("lists the top 12 by YTD value, sums the rest into Other EU, and closes on the EU-27", () => {
    const countries = t.eu.filter((r) => r.kind === "country");
    expect(countries).toHaveLength(EUROPE_TOP_N);
    for (let i = 1; i < countries.length; i++) expect(countries[i - 1].ytd.value!).toBeGreaterThanOrEqual(countries[i].ytd.value!);
    const other = t.eu.find((r) => r.kind === "other")!;
    expect(other.members).toHaveLength(27 - EUROPE_TOP_N);
    expect(other.label).toBe(`Other EU (${27 - EUROPE_TOP_N})`);
    const total = t.eu.at(-1)!;
    expect(total.kind).toBe("eu");
    expect(countries.reduce((a, r) => a + r.ytd.value!, 0) + other.ytd.value!).toBe(total.ytd.value);
  });

  it("YTD runs January to the newest month; shares sum to 1 and contributions to the EU-27's YoY", () => {
    expect(t.ytdLen).toBe(9);
    expect(payload.periods[t.end]).toBe(THROUGH);
    const parts = t.eu.filter((r) => r.kind !== "eu");
    expect(parts.reduce((a, r) => a + r.share!, 0)).toBeCloseTo(1, 10);
    const total = t.eu.at(-1)!;
    expect(parts.reduce((a, r) => a + r.contribution!, 0)).toBeCloseTo(total.ytd.pct! * 100, 8);
  });

  it("splits the EU-27 into the hubs and the rest, which add back up to it", () => {
    const [hubs, rest] = t.split;
    expect(hubs.label).toBe("Netherlands + Poland");
    expect(hubs.ytd.value! + rest.ytd.value!).toBe(t.eu.at(-1)!.ytd.value);
  });

  it("gives the markets outside the EU no EU share or contribution", () => {
    expect(t.outside.map((r) => r.key).sort()).toEqual(["CH", "GB", "NO", "TR"]);
    for (const r of t.outside) {
      expect(r.ytd.value).not.toBeNull();
      expect(r.share).toBeNull();
      expect(r.contribution).toBeNull();
    }
  });

  it("shows no Other EU figure for a window in which one of its members was not read", () => {
    const small = t.eu.find((r) => r.kind === "other")!.members!;
    const iso = payload.europe.countries.find((c) => c.name === small[0])!.iso2;
    const holed = cells.filter((c) => !(c.partner === iso && c.period === "2026-03"));
    const p2 = buildTradePayload({ cells: holed, runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
    const t2 = europeTable(p2.europe, "all", p2.bases.all.series.EU27.total!, p2.periods)!;
    expect(t2.eu.find((r) => r.kind === "other")?.ytd.value ?? null).toBeNull();
    // The month itself is still complete.
    expect(t2.eu.find((r) => r.kind === "other")?.month.value).not.toBeNull();
  });
});

describe("ytdTable", () => {
  // The fixture leaves Malaysia unread one month (SYNTHETIC_UNREAD); `full`
  // fills it with its month before, and Rest of world, the residual, absorbs
  // the difference — so every row is complete.
  const gap = periodRange("2026-01", THROUGH).find((p) => !cells.some((c) => c.partner === "MY" && c.period === p))!;
  const full = [...cells, ...cells.filter((c) => c.partner === "MY" && c.period === periodRange("2026-01", gap).at(-2)).map((c) => ({ ...c, period: gap }))];
  const fp = buildTradePayload({ cells: full, runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
  const t = ytdTable(fp.bases.all, fp.periods, fp.destinations)!;

  it("covers every destination once, Rest of world last, the others largest first", () => {
    expect(t.rows.map((r) => r.key).sort()).toEqual(fp.destinations.filter((d) => d.key !== "WORLD").map((d) => d.key).sort());
    expect(t.rows.at(-1)!.key).toBe("ROW");
    const named = t.rows.slice(0, -1);
    for (let i = 1; i < named.length; i++) expect(named[i - 1].ytd.value!).toBeGreaterThanOrEqual(named[i].ytd.value!);
  });

  it("adds up to World: values, shares and contributions to World's YTD growth", () => {
    expect(t.rows.reduce((a, r) => a + r.ytd.value!, 0)).toBe(t.world.ytd.value);
    expect(t.rows.reduce((a, r) => a + r.share!, 0)).toBeCloseTo(1, 10);
    expect(t.rows.reduce((a, r) => a + r.contribution!, 0)).toBeCloseTo(t.world.ytd.pct! * 100, 8);
  });

  it("is the same window the headline's YTD reads", () => {
    const w = fp.bases.all.series.WORLD.total!;
    expect(t.window.len).toBe(9);
    expect(t.world.ytd.value).toBe(windowSum(w, t.window.end, 9).value);
  });

  it("leaves a destination with an unread member month blank — and Rest of world with it — never a partial sum", () => {
    const holed = ytdTable(payload.bases.all, payload.periods, payload.destinations)!;
    for (const k of ["ASEAN", "ROW"]) {
      const r = holed.rows.find((x) => x.key === k)!;
      expect(r.ytd.value).toBeNull();
      expect(r.share).toBeNull();
      expect(r.contribution).toBeNull();
    }
    expect(holed.rows.at(-1)!.key).toBe("ROW");
  });
});

describe("small pieces", () => {
  it("sumSeries shows a month only when every part has it", () => {
    expect(sumSeries([s([1, 2, null]), s([10, null, 30])]).value).toEqual([11, null, null]);
  });

  it("contributionPp withholds across a definition change and without a prior", () => {
    const periods = periodRange("2025-01", "2026-12");
    const a = s(periods.map(() => 2_000_000));
    const parent = compare(a, periods, 23, 12, 12);
    expect(contributionPp(compare(a, periods, 23, 12, 12), parent)).toBe(0);
    expect(contributionPp({ ...parent, broken: true }, parent)).toBeNull();
    expect(contributionPp({ ...parent, prior: null }, parent)).toBeNull();
  });

  it("cumulativeLines runs a year's total and stops it at its first gap", () => {
    expect(cumulativeLines([{ values: [1, 2, 3, null, 5] }])[0].values).toEqual([1, 3, 6, null, null]);
  });

  it("the payload's World stays World", () => {
    expect(payload.destinations[0].key).toBe(WORLD);
  });
});
