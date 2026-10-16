import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildTradePayload, compare, countrySeries, lastShown, windowSum, type CellSeries } from "../trade";
import { YTD_ADDED_MOST, contributionPp, countryTable, cumulativeLines, sumSeries, ytdAddedMost, ytdTable, type YtdRow, type YtdTable } from "../tradeCountries";
import { periodRange } from "../tradePeriods";
import { COUNTRY_CUBE_PARTNERS, COUNTRY_MARKETS, COUNTRY_TABLE_PARTNERS, EXTRA_PARTNERS, NAMED_PARTNERS, READ_PARTNERS, REGIONS, WORLD, extraPartnersText } from "../tradeRegions";
import { syntheticRuns, syntheticTradeCells } from "../fixtures/tradeSynthetic";
import { ABOUT_THE_DATA } from "../aboutData";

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
    expect(without.bases.all.series.ROW).toEqual(payload.bases.all.series.ROW);
    expect(without.bases.all.series.WORLD).toEqual(payload.bases.all.series.WORLD);
  });

  it("no longer hold Australia: a destination of its own after the UK, held fixed over all history, still read and still in the Oceania group", () => {
    expect(REGIONS.map((r) => r.key)).toEqual(["US", "CN", "JP", "HK", "TW", "ASEAN", "EU27", "UK", "AU", "ME", "RUCA"]);
    const au = REGIONS.find((r) => r.key === "AU")!;
    expect(au.members).toEqual([{ iso2: "AU", name: "Australia" }]);
    expect(au.members.every((m) => !m.since && !m.until)).toBe(true);
    expect(EXTRA_PARTNERS.map((m) => m.iso2)).not.toContain("AU");
    expect(READ_PARTNERS.filter((p) => p === "AU")).toHaveLength(1);
    expect(COUNTRY_MARKETS.find((m) => m.key === "apac")!.groups.find((g) => g.key === "OC")!.members).toEqual(["AU", "NZ"]);
    // Rest of world leaves Australia out in every month: dropping its cells leaves Rest of world unread, never larger.
    const noAu = buildTradePayload({ cells: cells.filter((c) => c.partner !== "AU"), runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
    expect(noAu.status.latestBanked).toBeNull();
  });
});

describe("the extras, named where the board says which countries inside Rest of world are plotted", () => {
  it("lists every extra partner, in declared order, from EXTRA_PARTNERS — Australia no longer among them", () => {
    expect(extraPartnersText()).toBe("Switzerland, Norway, Türkiye, New Zealand, India and Mongolia are");
    const names = EXTRA_PARTNERS.map((m) => m.name);
    expect(extraPartnersText()).toBe(`${names.slice(0, -1).join(", ")} and ${names.at(-1)} are`);
  });

  it("the market map's note names them, and no longer says no country in Rest of world is plotted", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ExportsMarketMap.tsx"), "utf8");
    expect(src).toContain("{INSIDE_ROW}");
    expect(src).toContain("Of the countries inside Rest of world, only ${extras} read one by one, so no other is plotted.");
    // The Reference's market-map line names the same countries, from the same list, in the same words.
    const customs = ABOUT_THE_DATA.find((x) => x.id === "customs")!;
    expect(customs.leavesOut.find((l) => l.startsWith("The market map leaves off"))).toMatch(
      /; of the countries inside Rest of world, only Switzerland, Norway, Türkiye, New Zealand, India and Mongolia are read one by one, so no other is on it\.$/,
    );
    // By country's notes use the same verb.
    for (const m of COUNTRY_MARKETS) expect(m.note ?? "").not.toMatch(/country by country/);
    expect(src).not.toMatch(/counted only in its total, so they are not plotted one by one/);
    // The market map plots the cube: every extra partner is in it.
    for (const m of EXTRA_PARTNERS) expect(COUNTRY_CUBE_PARTNERS).toContain(m.iso2);
  });
});

describe("the extras, named where the board says which countries inside Rest of world are read", () => {
  it("lists every extra partner, in declared order, from EXTRA_PARTNERS", () => {
    // Today: "Switzerland, Norway, Türkiye, New Zealand, India and Mongolia are" (Australia is a destination of its own).
    expect(extraPartnersText()).toMatch(/^Switzerland, Norway, Türkiye, .+ and Mongolia are$/);
    const names = EXTRA_PARTNERS.map((m) => m.name);
    expect(extraPartnersText()).toBe(`${names.slice(0, -1).join(", ")} and ${names.at(-1)} are`);
  });

  it("the By country notes say the extras are read one by one but are not destinations, so wherever destinations are shown they are inside Rest of world", () => {
    const notes = COUNTRY_MARKETS.map((m) => m.note ?? "").join(" ");
    for (const m of EXTRA_PARTNERS) expect(notes).toContain(m.name);
    expect(notes).not.toMatch(/for this table only/);
    // Not "for By country and the market map only": the Overview's lines drawn from By country read them too.
    expect(notes).not.toMatch(/for By country and the market map only/);
    for (const m of COUNTRY_MARKETS) expect(m.note).toMatch(/are read one by one but are not destinations: wherever destinations are shown, they are inside Rest of world\./);
    // "Every destination view" is not a term the board defines.
    expect(notes).not.toMatch(/every destination view/);
    expect(APAC.note).toContain("Australia is a destination of its own.");
  });
});

const EUROPE = COUNTRY_MARKETS.find((m) => m.key === "europe")!;
const APAC = COUNTRY_MARKETS.find((m) => m.key === "apac")!;
const END = lastShown(payload.bases.all.series.WORLD.total!);

describe("the country cube", () => {
  it("adds up to the EU-27 and ASEAN-10 every month, member by member", () => {
    for (const key of ["EU27", "ASEAN"] as const) {
      const r = REGIONS.find((x) => x.key === key)!;
      expect(sumSeries(r.members.map((m) => countrySeries(payload.countries, "all", m.iso2))).value).toEqual(payload.bases.all.series[key].total!.value);
    }
  });

  it("holds every country the board reads, once, the markets' first, and shares one set of series between All cosmetics and the MFDS basis", () => {
    expect(payload.countries.countries.map((c) => c.iso2)).toEqual(COUNTRY_CUBE_PARTNERS);
    expect(COUNTRY_CUBE_PARTNERS.slice(0, COUNTRY_TABLE_PARTNERS.length)).toEqual(COUNTRY_TABLE_PARTNERS);
    expect([...COUNTRY_CUBE_PARTNERS].sort()).toEqual([...READ_PARTNERS].sort());
    expect(payload.countries.basisSet).toEqual({ all: "all", hs3304: "hs3304", mfds: "all" });
    expect(Object.keys(payload.countries.values).sort()).toEqual(["all", "hs3304"]);
  });

  it("every country a market lists is read", () => {
    for (const c of COUNTRY_TABLE_PARTNERS) expect(READ_PARTNERS).toContain(c);
  });
});

describe("countryTable — Europe", () => {
  const t = countryTable(EUROPE, payload.countries, "all", payload.periods, END)!;
  const eu = t.groups[0];

  it("lists the EU-27's top 12 by YTD value, sums the rest into one row, and closes on the EU-27", () => {
    const countries = eu.rows.filter((r) => r.kind === "country");
    expect(countries).toHaveLength(12);
    for (let i = 1; i < countries.length; i++) expect(countries[i - 1].ytd.value!).toBeGreaterThanOrEqual(countries[i].ytd.value!);
    const other = eu.rows.find((r) => r.kind === "other")!;
    expect(other.members).toHaveLength(15);
    expect(other.label).toBe("Other EU-27 (15)");
    expect(eu.total!.ytd.value).toBe(compare(payload.bases.all.series.EU27.total!, payload.periods, END, 9, 12).value);
    expect(countries.reduce((a, r) => a + r.ytd.value!, 0) + other.ytd.value!).toBe(eu.total!.ytd.value);
  });

  it("YTD runs January to the newest month; shares sum to 1 and contributions to the market's YoY", () => {
    expect(t.ytdLen).toBe(9);
    expect(payload.periods[t.end]).toBe(THROUGH);
    const parts = t.groups.flatMap((g) => g.rows);
    expect(parts.reduce((a, r) => a + r.share!, 0)).toBeCloseTo(1, 10);
    expect(parts.reduce((a, r) => a + r.contribution!, 0)).toBeCloseTo(t.total.ytd.pct! * 100, 8);
    expect(t.total.share).toBeNull();
  });

  it("splits the EU-27 into the Netherlands + Poland hubs and the rest, which add back up to it", () => {
    const [hubs, rest] = eu.split;
    expect(hubs.label).toBe("Netherlands + Poland");
    expect(rest.label).toBe("EU-27 excluding Netherlands and Poland");
    expect(hubs.ytd.value! + rest.ytd.value!).toBe(eu.total!.ytd.value);
    expect(eu.rows.filter((r) => r.hub).map((r) => r.key).sort()).toEqual(["NL", "PL"]);
  });

  it("lists the UK, Switzerland, Norway and Türkiye outside the EU, with their own total", () => {
    const out = t.groups[1];
    expect(out.rows.map((r) => r.key).sort()).toEqual(["CH", "GB", "NO", "TR"]);
    expect(out.total!.ytd.value).toBe(out.rows.reduce((a, r) => a + r.ytd.value!, 0));
    expect(out.split).toEqual([]);
  });

  it("shows no summed figure for a window in which one of its members was not read — the month itself stays", () => {
    const other = eu.rows.find((r) => r.kind === "other")!.members!;
    const iso = payload.countries.countries.find((c) => c.name === other[0])!.iso2;
    const holed = cells.filter((c) => !(c.partner === iso && c.period === "2026-03"));
    const p2 = buildTradePayload({ cells: holed, runs: syntheticRuns(THROUGH), now: NOW, keyConfigured: true, source: "banked" });
    const t2 = countryTable(EUROPE, p2.countries, "all", p2.periods, lastShown(p2.bases.all.series.WORLD.total!))!;
    const o2 = t2.groups[0].rows.find((r) => r.kind === "other")!;
    expect(o2.ytd.value).toBeNull();
    expect(o2.month.value).not.toBeNull();
    expect(t2.total.ytd.value).toBeNull();
  });
});

describe("countryTable — Asia-Pacific", () => {
  const t = countryTable(APAC, payload.countries, "all", payload.periods, END)!;

  it("lists every group's members, a total only for groups of more than one, and tags Hong Kong and Singapore as hubs", () => {
    expect(t.groups.map((g) => g.key)).toEqual(["NEA", "ASEAN", "SA", "OC"]);
    expect(t.groups.map((g) => g.rows.length)).toEqual([5, 10, 1, 2]);
    expect(t.groups.map((g) => g.total != null)).toEqual([true, true, false, true]);
    expect(t.groups.flatMap((g) => g.rows).filter((r) => r.hub).map((r) => r.key).sort()).toEqual(["HK", "SG"]);
  });

  it("is blank where the fixture left Malaysia unread, and nowhere else", () => {
    const asean = t.groups[1];
    expect(asean.rows.find((r) => r.key === "MY")!.ytd.value).toBeNull();
    expect(asean.total!.ytd.value).toBeNull();
    expect(t.groups[0].total!.ytd.value).not.toBeNull();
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

describe("ytdAddedMost — the Overview's named destinations that added most", () => {
  const row = (key: string, contribution: number | null): YtdRow => ({ key: key as YtdRow["key"], label: key, ytd: { value: 1, prior: 1, pct: 0 } as YtdRow["ytd"], share: null, sharePp: null, contribution });
  const table = (rows: YtdRow[]): YtdTable => ({ window: { end: 0, len: 9, label: "" } as YtdTable["window"], world: row("WORLD", null), rows });

  it("gives the three largest positive named contributions, largest first, never Rest of world", () => {
    // Live, Jan–Sep 2026: US +7.97, EU-27 +7.58, Rest of world +6.52, UK +3.37.
    const t = table([row("CN", -0.4), row("US", 7.97), row("JP", 1.1), row("EU27", 7.58), row("UK", 3.37), row("ROW", 6.52)]);
    const r = ytdAddedMost(t);
    expect(YTD_ADDED_MOST).toBe(3);
    expect(r.top.map((x) => x.key)).toEqual(["US", "EU27", "UK"]);
    // Rest of world added more than the last one given, so its pp follows them.
    expect(r.residual?.contribution).toBe(6.52);
  });

  it("gives Rest of world beside them only when it would rank among them — as printed, to 0.1pp", () => {
    const at = (rw: number | null) => ytdAddedMost(table([row("US", 7.97), row("EU27", 7.58), row("UK", 3.37), row("ROW", rw)])).residual;
    expect(at(3.35)?.contribution).toBe(3.35); // +3.4pp, equal as printed
    expect(at(3.34)).toBeNull(); // +3.3pp, below
    expect(at(-2)).toBeNull();
    expect(at(null)).toBeNull();
    // Fewer than three named added: Rest of world ranks among them whenever it added.
    expect(ytdAddedMost(table([row("US", 2), row("CN", -1), row("ROW", 0.5)])).residual?.contribution).toBe(0.5);
    expect(ytdAddedMost(table([row("US", 2), row("CN", -1), row("ROW", -0.5)])).residual).toBeNull();
    // No named destination added: nothing at all.
    expect(ytdAddedMost(table([row("US", -2), row("ROW", 5)]))).toEqual({ top: [], residual: null });
  });

  it("on the fixture: the same named three the table's own contributions give", () => {
    const t = ytdTable(payload.bases.all, payload.periods, payload.destinations)!;
    const want = t.rows
      .filter((r) => r.key !== "ROW" && (r.contribution ?? 0) > 0)
      .sort((a, b) => b.contribution! - a.contribution!)
      .slice(0, 3)
      .map((r) => r.key);
    expect(ytdAddedMost(t).top.map((r) => r.key)).toEqual(want);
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
