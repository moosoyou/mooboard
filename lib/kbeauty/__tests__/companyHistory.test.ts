import { describe, expect, it } from "vitest";
import { COMPANY_HISTORIES, historyRecord } from "../companyHistory";
import type { Comparator, CompanyHistoryRecord, HistorySeries, WorldOnlyComparator } from "../companyHistory/types";
import { COMPANY_DRIVERS } from "../companyDrivers";
import { COMPANY_DRIVERS_ARCHIVE } from "../companyDriversArchive";
import { eventDate, eventHeadline } from "../companyHistoryView";
import { BANNED_WORDS, HISTORY_COMPANIES, LINK_NOTE, addQuarters, mappingNoteFor, quarterEnd, quarterStart, ruleWindow } from "../companyHistoryFold";

/**
 * Data integrity of the declared ten-year histories (TEST_PLAN 7): every
 * point sourced and tagged, no series mixing bases, every event and window on
 * real series, derived quarters equal to the differences of the cumulatives
 * they come from, the printed totals they must add up to, every skeptic
 * correction present as an override, and the tie-out to Release 1's latest
 * lines (or the known basis gap, pinned).
 */

const ALL_SERIES = COMPANY_HISTORIES.flatMap((r) => r.series.map((s) => ({ r, s })));
const byId = (r: CompanyHistoryRecord, id: string) => r.series.find((s) => s.id === id)!;
const pts = (s: HistorySeries) => new Map(s.points.map((p) => [p.q as string, p]));
const val = (r: CompanyHistoryRecord, id: string, q: string) => pts(byId(r, id)).get(q)!.krwMn!;
const sumQ = (r: CompanyHistoryRecord, id: string, qs: string[]) => qs.reduce((t, q) => t + val(r, id, q), 0);
const H1 = (y: number) => [`${y}-Q1`, `${y}-Q2`];

const AP = historyRecord("amorepacific")!;
const LG = historyRecord("lg-hnh")!;
const CX = historyRecord("cosmax")!;
const KM = historyRecord("kolmar-korea")!;

describe("declared histories: shape", () => {
  it("are the four companies of the client-safe list, in declared order, each a Release 1 company", () => {
    expect(COMPANY_HISTORIES.map((r) => r.companyId)).toEqual(HISTORY_COMPANIES.map((c) => c.companyId));
    expect(COMPANY_HISTORIES.map((r) => r.companyId)).toEqual(["amorepacific", "lg-hnh", "cosmax", "kolmar-korea"]);
    for (const r of COMPANY_HISTORIES) {
      const d = COMPANY_DRIVERS.find((x) => x.companyId === r.companyId);
      expect(d, r.companyId).toBeDefined();
      expect(r.ticker).toBe(d!.ticker);
      expect(r.views.map((v) => v.basis)).toContain(r.defaultBasis);
    }
  });

  it("gives every point a source and a how, keys in order, a value unless not disclosed", () => {
    const seen = new Set<string>();
    for (const { r, s } of ALL_SERIES) {
      expect(seen.has(s.id), s.id).toBe(false);
      seen.add(s.id);
      expect(s.companyId).toBe(r.companyId);
      expect(s.points.length, s.id).toBeGreaterThan(0);
      const keys = s.points.map((p) => p.q);
      expect(new Set(keys).size, `${s.id} duplicate keys`).toBe(keys.length);
      expect([...keys].sort(), `${s.id} keys sorted`).toEqual(keys);
      for (const p of s.points) {
        expect(p.q, s.id).toMatch(/^\d{4}-(Q[1-4]|H1)$/);
        expect(p.source.length, `${s.id} ${p.q}`).toBeGreaterThan(10);
        expect(["printed", "derived", "restated", "not_disclosed"]).toContain(p.how);
        expect(p.krwMn == null, `${s.id} ${p.q}: null iff not disclosed`).toBe(p.how === "not_disclosed");
        if (p.q.endsWith("H1")) expect(p.flag, `${s.id} ${p.q}`).toBe("half");
        if (p.how === "derived" && !/^(Sum of|Customers in Korea)/.test(p.source)) expect(p.derivation ?? p.source, `${s.id} ${p.q}`).toBeTruthy();
      }
      // throughQuarter is the last disclosed quarter.
      const last = s.points.filter((p) => p.krwMn != null && /Q/.test(p.q)).slice(-1)[0];
      expect(s.throughQuarter, s.id).toBe(last.q);
    }
  });

  it("never mixes bases inside a series, and a line's runs are one basis each, oldest first", () => {
    for (const r of COMPANY_HISTORIES) {
      for (const v of r.views) {
        expect(r.series.some((s) => s.id === v.total), `${r.companyId} ${v.basis} total`).toBe(true);
        for (const l of v.lines) {
          const ss = l.series.map((id) => byId(r, id));
          expect(ss.every(Boolean), `${r.companyId} ${l.id}`).toBe(true);
          // Every run but an earlier pre-IFRS 15 one is on the view's own basis.
          expect(ss[ss.length - 1].basis, `${r.companyId} ${l.id}`).toBe(v.basis);
          for (const s of ss.slice(0, -1)) expect(s.basis).toBe("pre_ifrs15");
          for (const s of ss) expect(s.lineId).toBe(l.id);
        }
      }
      // Every non-total series sits in exactly one view line.
      for (const s of r.series.filter((x) => x.lineId !== "total")) {
        const homes = r.views.flatMap((v) => v.lines.filter((l) => l.series.includes(s.id)));
        expect(homes.length, s.id).toBe(1);
      }
    }
  });

  it("puts every event and window on series that exist, with well-formed dates", () => {
    for (const r of COMPANY_HISTORIES) {
      const ids = new Set(r.series.map((s) => s.id));
      const evIds = r.events.map((e) => e.id);
      expect(new Set(evIds).size, r.companyId).toBe(evIds.length);
      for (const e of r.events) {
        expect(e.lines.length, e.id).toBeGreaterThan(0);
        for (const l of e.lines) expect(ids.has(l), `${e.id} → ${l}`).toBe(true);
        expect(e.date.from <= e.date.to, e.id).toBe(true);
        expect(e.marker, e.id).toMatch(/^[A-Z]$/);
        expect(e.source.length, e.id).toBeGreaterThan(10);
        const { from, to } = e.date;
        if (e.precision === "day") expect(from, e.id).toBe(to);
        if (e.precision === "month") {
          expect(from.slice(0, 7), e.id).toBe(to.slice(0, 7));
          expect(from.slice(8), e.id).toBe("01");
          const [y, m] = from.slice(0, 7).split("-").map(Number);
          expect(to, e.id).toBe(`${from.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`);
        }
        if (e.precision === "quarter") {
          const q = `${from.slice(0, 4)}-Q${Math.ceil(Number(from.slice(5, 7)) / 3)}`;
          expect(from, e.id).toBe(quarterStart(q));
          expect(to, e.id).toBe(quarterEnd(q));
        }
        if (e.precision === "half") {
          expect([`${from.slice(0, 4)}-01-01`, `${from.slice(0, 4)}-07-01`], e.id).toContain(from);
          expect(to, e.id).toBe(from.slice(5, 7) === "01" ? `${from.slice(0, 4)}-06-30` : `${from.slice(0, 4)}-12-31`);
        }
        if (e.precision === "year") {
          expect(from, e.id).toBe(`${from.slice(0, 4)}-01-01`);
          expect(to, e.id).toBe(`${from.slice(0, 4)}-12-31`);
        }
        if (e.effect === "withhold") expect(e.withholds, `${e.id} declares its window`).toBeDefined();
      }
      for (const w of r.windows) {
        for (const l of w.lines) expect(ids.has(l), `${w.id} → ${l}`).toBe(true);
        expect(w.from <= w.to).toBe(true);
      }
    }
  });

  it("never declares a window looser than the rule (the rule floor)", () => {
    for (const r of COMPANY_HISTORIES) {
      for (const e of r.events.filter((x) => x.effect === "withhold")) {
        const rule = ruleWindow(e.date, 4);
        expect(e.withholds!.from <= rule.from, `${e.id}: declared from ${e.withholds!.from} vs rule ${rule.from}`).toBe(true);
        expect(e.withholds!.to >= rule.to, `${e.id}: declared to ${e.withholds!.to} vs rule ${rule.to}`).toBe(true);
      }
    }
  });

  it("types a 'none' link so it cannot carry regions, and an ODM line so it can only be World", () => {
    // @ts-expect-error — a 'none' link with regions does not type-check.
    const bad: Comparator = { link: "none", regions: ["CN"] };
    // @ts-expect-error — an ODM comparator against one region does not type-check.
    const odm: WorldOnlyComparator = { link: "shipment", mapping: "composite", regions: ["CN"] };
    expect(bad && odm).toBeTruthy();
    for (const { s } of ALL_SERIES) {
      if (s.comparator.link === "none") expect((s.comparator as { regions?: unknown }).regions, s.id).toBeUndefined();
      else expect(s.comparator.regions.length, s.id).toBeGreaterThan(0);
    }
    for (const r of [CX, KM]) {
      for (const s of r.series) if (s.comparator.link !== "none") expect([...s.comparator.regions], s.id).toEqual(["WORLD"]);
    }
  });

  it("writes no banned stem at the start of a word in any declared label, note or text", () => {
    const stem = new RegExp(`\\b(${BANNED_WORDS.join("|")})`, "i");
    const texts: [string, string][] = [];
    for (const r of COMPANY_HISTORIES) {
      texts.push([`${r.companyId} header`, r.header], ...r.notes.map((n, i) => [`${r.companyId} note ${i}`, n] as [string, string]));
      if (r.limit) texts.push([`${r.companyId} limit`, r.limit]);
      for (const s of r.series) if (s.limit) texts.push([`${s.id} limit`, s.limit]);
      for (const v of r.views) texts.push([`${v.basis} chip`, v.chip], [`${v.basis} note`, v.note]);
      for (const s of r.series) {
        texts.push([`${s.id} note`, s.note], [`${s.id} label`, s.label]);
        if (s.notCompared) texts.push([`${s.id} notCompared`, s.notCompared]);
        if (s.listedOnly) texts.push([`${s.id} listedOnly`, s.listedOnly]);
        if (s.comparator.link !== "none" && s.comparator.outside) texts.push([`${s.id} outside`, s.comparator.outside]);
        for (const p of s.points) if (p.note) texts.push([`${s.id} ${p.q} note`, p.note]);
      }
      for (const e of r.events) texts.push([`${e.id} label`, e.label], [`${e.id} text`, e.text], ...(e.size ? [[`${e.id} size`, e.size] as [string, string]] : []));
      for (const w of r.windows) texts.push([`${w.id} why`, w.why]);
    }
    for (const [where, t] of texts) expect(t, where).not.toMatch(stem);
  });
});

describe("declared histories: words that stay true", () => {
  const texts = (r: CompanyHistoryRecord): string[] => [
    r.header,
    r.limit ?? "",
    ...r.notes,
    ...r.views.flatMap((v) => [v.chip, v.note]),
    ...r.series.flatMap((s) => [s.label, s.note, s.limit ?? "", s.listedOnly ?? "", s.notCompared ?? "", ...s.points.map((p) => p.note ?? "")]),
    ...r.events.flatMap((e) => [e.label, e.text, e.size ?? ""]),
    ...r.windows.map((w) => w.why),
  ];

  it("say nothing about the state of the customs backfill — the fold reads that live, and a note would go stale", () => {
    // Amorepacific's DART Other said its comparator "waits on Russia & Central Asia … from backfill day 3" after day 3 ran.
    for (const r of [...COMPANY_HISTORIES, ...COMPANY_DRIVERS.map((d) => ({ header: d.basis, notes: d.lines.map((l) => l.note) }))]) {
      const all = "series" in r ? texts(r as CompanyHistoryRecord) : [r.header, ...r.notes];
      for (const t of all) expect(t, t.slice(0, 80)).not.toMatch(/backfill|backfill day|waits on/i);
    }
  });

  it("claim no basis for Kolmar's geographic split, which the filings never state (CO-7)", () => {
    // The header and chip say the basis is never stated; "customers located in China", "Korea-located customers" and
    // "a customer-domicile line" said otherwise beside them. Only the two sentences that SAY it is not stated name it.
    const allowed = [KM.header, byId(KM, "kolmar-korea.parent.abroad").limit ?? ""];
    expect(KM.header).toMatch(/never stated/);
    for (const t of [...texts(KM), ...(KM.notShown ?? []), ...KM.sources.map((x) => x.what)].filter((x) => !allowed.includes(x))) {
      expect(t, t.slice(0, 80)).not.toMatch(/located|domicile|ship-to|customer location/i);
    }
  });

  it("Kolmar: the link and mapping notes its block shows make no location or exporting claim either (CO-7)", () => {
    // The proxy link's definition sat directly under the Korea parent's revenue saying "most of it goes to Korean brand
    // owners who do the exporting": the claim the record's own limit had dropped, since the filing names neither where
    // the customers are nor that they export. The block prints LINK_NOTE[link] and mappingNoteFor(comparator).
    const shown = KM.series
      .filter((s) => s.compared && s.comparator.link !== "none")
      .flatMap((s) => [LINK_NOTE[s.comparator.link], mappingNoteFor(s.comparator) ?? ""]);
    expect(shown).toContain(LINK_NOTE.proxy);
    for (const t of shown) expect(t, t.slice(0, 80)).not.toMatch(/korean brand owners|do the exporting|export onward|located|domicile|ship-to/i);
    expect(LINK_NOTE.proxy).toBe(
      "Where the line's sales finally go is not disclosed — an ODM sells mostly to brand owners, who do any exporting — so it is set against Korea's total cosmetics exports as a stand-in.",
    );
  });

  it("Cosmax: no text its block shows says the brand owners do the exporting — only that they do any", () => {
    // The revenue line's note said "sales to Korean brand owners (who do the exporting)" directly beside the proxy
    // definition, which makes no exporting claim ("who do any exporting"): the filing says neither that they export
    // nor where to.
    const shown = [
      ...texts(CX),
      ...CX.series
        .filter((s) => s.compared && s.comparator.link !== "none")
        .flatMap((s) => [LINK_NOTE[s.comparator.link], mappingNoteFor(s.comparator) ?? ""]),
    ];
    for (const t of shown) expect(t, t.slice(0, 80)).not.toMatch(/do the exporting|export onward|who export\b/i);
    expect(byId(CX, "cosmax.parent.revenue").note).toBe(
      "Cosmax Inc.'s separate revenue: sales to Korean brand owners (who do any exporting) plus its own direct exports. Equals the IR deck's Korea row from 2021.",
    );
  });

  it("Kolmar: the limit's 92% is the parent's H1 2026, the period it holds for, not Kolmar's revenue or every quarter", () => {
    // The consolidated Kolmar is mostly not the parent (₩773bn of ₩1.59tn in H1 2026), and 3Q18 (88.7%), 3Q25 (91.2%)
    // and 1Q26 (91.9%) were under 92% Korea; nor does the filing say the Korea line's customers export.
    expect(KM.limit).toBe(
      "In H1 2026 more than 92% of the parent's revenue was in its Korea line, sold to brand owners, who do any exporting; its link to customs data is indirect by construction.",
    );
    const krw = (id: string) => new Map([...pts(byId(KM, id))].map(([q, p]) => [q, p.krwMn!]));
    const rev = krw("kolmar-korea.parent.revenue");
    const abroad = krw("kolmar-korea.parent.abroad");
    const h1 = (m: Map<string, number>) => m.get("2026-Q1")! + m.get("2026-Q2")!;
    expect(1 - h1(abroad) / h1(rev)).toBeGreaterThan(0.92);
    const under = [...rev.keys()].filter((q) => abroad.has(q) && 1 - abroad.get(q)! / rev.get(q)! < 0.92);
    expect(under).toEqual(["2018-Q3", "2025-Q3", "2026-Q1"]);
  });

  it("Kolmar: the toothpaste transfer is dated by its filing — board resolution 2026-10-01, planned closing 2026-11-02", () => {
    // DART 20261001000180, item 5 이사회 의결일 2026.10.01; item 2 가. 양도일자 2026.11.02, which item 6 calls the
    // expected closing date. 2026-03-11 is in no filing the record cites.
    const e = KM.events.find((x) => x.id === "kolmar-toothpaste-out")!;
    expect(e.text).toBe(
      "The board approved (2026-10-01) transferring the toothpaste business to the affiliate Kolmar Orals, with 2026-11-02 as the planned closing date: the reverse of the 2020 change.",
    );
    expect(e.source).toContain("20261001000180");
    // The break lists print the event's date beside its label: the label says that date is the planned closing.
    expect(e.date).toEqual({ from: "2026-11-02", to: "2026-11-02" });
    expect(e.label).toBe("Toothpaste transfer to Kolmar Orals (closing planned; board-approved 2026-10-01)");
    expect(`${eventDate(e)} · ${eventHeadline(e)}`).toBe("2 Nov 2026 · Toothpaste transfer to Kolmar Orals (closing planned; board-approved 1 Oct 2026)");
    for (const t of texts(KM)) expect(t, t.slice(0, 80)).not.toMatch(/2026-03-11|11 Mar 2026/);
  });

  it("word a planned event's label so it stays true once its date has passed", () => {
    for (const r of COMPANY_HISTORIES) for (const e of r.events.filter((x) => x.kind === "future")) expect(e.label, e.id).not.toMatch(/^Planned:/);
  });

  it("say where each Cosmax revenue quarter comes from as the points are tagged: fourth quarters are never printed", () => {
    const rev = byId(CX, "cosmax.parent.revenue");
    for (const p of rev.points) expect(p.how, p.q).toBe(p.q.endsWith("Q4") ? "derived" : "printed");
    expect(CX.views[0].note).toBe("Second and third quarters of revenue are as printed (three-month columns); fourth quarters are full year less nine months; the export line is three-month columns and year-to-date differences.");
  });

  it("scope LG H&H's 'no combined line' to the quarters the 2017–2020 events touch", () => {
    expect(LG.notShown).toContain("No combined China + Other Asia line: no like-for-like quarter in 4Q17–4Q20 survives the 2017–2020 events (Questeam, MILLE, Malaysia Whoo, Avon Guangzhou, Physiogel).");
  });
});

describe("declared histories: arithmetic", () => {
  it("adds every series' quarters up to the printed totals it declares — exactly in whole ₩mn, within each quarter's rounding at one decimal", () => {
    // Anchors carry the precision their points do (Release 3 data audit: Cosmax's full years and Kolmar's FY2022
    // abroad were rounded to whole ₩mn against one-decimal quarters). A one-decimal series' quarters are each
    // rounded once, so n of them can miss a printed total by n × ₩0.05mn and no more.
    let n = 0;
    for (const { s } of ALL_SERIES) {
      const m = pts(s);
      for (const a of s.anchors ?? []) {
        const vals = a.sumOf.map((q) => m.get(q)!.krwMn!);
        const got = vals.reduce((t, v) => t + v, 0);
        const decimal = [...vals, a.krwMn].some((v) => !Number.isInteger(v));
        const tol = decimal ? 0.05 * a.sumOf.length + 1e-9 : 0;
        expect(Math.abs(got - a.krwMn), `${s.id} ${a.label}: ${got} vs ${a.krwMn}`).toBeLessThanOrEqual(tol);
        n++;
      }
    }
    expect(n).toBeGreaterThan(150);
    // The full years as the statement prints them in won.
    const fy = (label: string) => byId(CX, "cosmax.parent.revenue").anchors!.find((a) => a.label === label)!.krwMn;
    expect(fy("FY2017")).toBe(528_204.5); // 528,204,487,117 won
    expect(fy("FY2025")).toBe(1_526_414.6); // 1,526,414,620,755 won
    expect(byId(KM, "kolmar-korea.parent.abroad").anchors!.find((a) => a.label === "FY2022")!.krwMn).toBe(20_813.2);
  });

  it("Kolmar: parent revenue is the printed cosmetics total, rounded once; a first quarter its own report prints is printed", () => {
    const r = pts(byId(KM, "kolmar-korea.parent.revenue"));
    // 1Q19 prints 174,658,225 thousand won: ₩174,658.2mn (Korea 163,045.6 + abroad 11,612.7 rounded apart gave .3).
    expect(r.get("2019-Q1")!.krwMn).toBe(174_658.2);
    expect(r.get("2017-Q3")!.krwMn).toBe(114_127.9);
    for (const [q, v] of [["2019-Q4", 164_900.3], ["2021-Q1", 172_374.2], ["2021-Q2", 170_192.7], ["2022-Q1", 179_448], ["2022-Q4", 163_924.2], ["2023-Q3", 186_091.8], ["2023-Q4", 214_503]] as const)
      expect(r.get(q)!.krwMn, q).toBe(v);
    for (const y of [2019, 2021, 2022, 2023, 2024, 2025, 2026]) expect(r.get(`${y}-Q1`)!.how, `${y}-Q1`).toBe("printed");
    // A later report's comparative column: 1Q18 (the Q1 2019 report), 1Q20 (the Q1 2021 report, restated for toothpaste).
    for (const q of ["2018-Q1", "2020-Q1"]) expect(r.get(q)!.how, q).toBe("restated");
    // Every derived quarter is the difference of two printed thousand-won totals, rounded once.
    let n = 0;
    for (const p of byId(KM, "kolmar-korea.parent.revenue").points) {
      if (p.how !== "derived") continue;
      const m = /cosmetics total ([\d,]+\.\d{3}) − ([\d,]+\.\d{3})/.exec(p.derivation ?? "");
      expect(m, p.q).not.toBeNull();
      const k = (x: string) => Number(x.replace(/[,.]/g, "")); // thousand won
      expect(p.krwMn, p.q).toBe(Math.round((k(m![1]) - k(m![2])) / 100) / 10);
      n++;
    }
    expect(n).toBe(27);
  });

  it("derives each quarter as the difference (or sum) of the figures its derivation names", () => {
    const NUM = /(?<![\d-])\d{1,3}(?:,\d{3})+(?:\.\d+)?/g;
    let n = 0;
    for (const { s } of ALL_SERIES) {
      for (const p of s.points) {
        if (!p.derivation || p.krwMn == null) continue;
        const nums = (p.derivation.match(NUM) ?? []).map((x) => Number(x.replace(/,/g, "")));
        if (nums.length !== 2) continue;
        const want = p.derivation.includes("+") ? nums[0] + nums[1] : nums[0] - nums[1];
        const tol = /rounded/.test(p.derivation) ? 1 : 0.15;
        expect(Math.abs(p.krwMn - want), `${s.id} ${p.q}: ${p.derivation}`).toBeLessThanOrEqual(tol);
        n++;
      }
    }
    expect(n).toBeGreaterThan(300);
  });

  it("LG H&H: the eight regions sum to consolidated revenue every quarter, on both runs", () => {
    const regions = ["korea", "china", "japan", "other_asia", "north_america", "latin_america", "europe", "other"];
    for (const run of ["lghh.pre", "lghh.dart"]) {
      const total = byId(LG, `${run}.total`);
      expect(total.points.length).toBeGreaterThan(10);
      for (const p of total.points) expect(regions.reduce((t, l) => t + val(LG, `${run}.${l}`, p.q), 0), `${run} ${p.q}`).toBe(p.krwMn);
    }
  });

  it("Amorepacific: the parent's four lines sum to its total (₩1mn rounding), the DART total is consolidated revenue", () => {
    const total = byId(AP, "amorepacific.parent.total");
    for (const p of total.points.filter((x) => x.q >= "2016-Q1")) {
      const lines = ["korea", "asia", "north_america", "other"].reduce((t, l) => t + val(AP, `amorepacific.parent.${l}`, p.q), 0);
      expect(Math.abs(lines - p.krwMn!), p.q).toBeLessThanOrEqual(1);
    }
    // The skeptic's anchors.
    expect(["korea", "asia", "north_america", "other"].map((l) => val(AP, `amorepacific.parent.${l}`, "2026-Q2"))).toEqual([565_148, 60_312, 36_933, 19_691]);
    expect(["korea", "asia", "north_america", "other"].map((l) => sumQ(AP, `amorepacific.parent.${l}`, ["2023-Q1", "2023-Q2", "2023-Q3", "2023-Q4"]))).toEqual([2_065_559, 228_158, 116_207, 29_512]);
    expect(val(AP, "amorepacific.dart.total", "2026-Q2")).toBe(1_175_899);
  });
});

describe("declared histories: corrections present as overrides", () => {
  it("Cosmax: the 2017 export quarters rebuilt from the year-to-date chain, 3Q17 a conflict, 4Q18 from the restated year", () => {
    const e = pts(byId(CX, "cosmax.parent.exports"));
    expect(e.get("2017-Q2")!.krwMn).toBe(34_369.3);
    expect(e.get("2017-Q3")!.krwMn).toBe(42_780.9);
    expect(e.get("2017-Q3")!.flag).toBe("conflict");
    expect(e.get("2017-Q4")!.krwMn).toBe(37_336.6);
    expect(e.get("2018-Q4")!.krwMn).toBe(46_718.4);
    expect(e.get("2018-Q4")!.flag).toBe("derived_restated_fy");
    expect(sumQ(CX, "cosmax.parent.exports", ["2017-Q1", "2017-Q2", "2017-Q3", "2017-Q4"])).toBeCloseTo(155_640.6, 6);
    for (const q of ["2016-Q2", "2016-Q3", "2016-Q4", "2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"]) {
      expect(e.get(q)!.how, q).toBe("not_disclosed");
      expect(e.get(q)!.krwMn, q).toBeNull();
    }
  });

  it("LG H&H: Hangzhou in May 2021, Malaysia Whoo on 2019-01-01, China approximate, Euthymol's global rights on every line", () => {
    const ev = (id: string) => LG.events.find((e) => e.id === id)!;
    expect(ev("lghh-hangzhou").date).toEqual({ from: "2021-05-01", to: "2021-05-31" });
    expect(ev("lghh-malaysia-whoo").date).toEqual({ from: "2019-01-01", to: "2019-01-01" });
    expect(ev("lghh-malaysia-whoo").lines).toContain("lghh.dart.other_asia");
    const china = byId(LG, "lghh.dart.china").comparator;
    expect(china.link === "market" && china.mapping).toBe("approximate");
    expect(ev("lghh-reach-euthymol").lines).toContain("lghh.dart.other_asia");
    expect(ev("lghh-reach-euthymol").text).toMatch(/EUTHYMOL global rights/);
    // LG Pra.L (2025-06): no region split and a global purpose, so every line; Vivawave's scope follows its stated purpose.
    const prael = ev("lghh-prael");
    expect(prael.date).toEqual({ from: "2025-06-01", to: "2025-06-30" });
    expect(prael.precision).toBe("month");
    expect([...prael.lines].sort()).toEqual(LG.series.filter((s) => s.basis === "dart_consolidated" && s.lineId !== "total").map((s) => s.id).sort());
    expect(prael.withholds).toEqual({ from: "2025-Q2", to: "2026-Q2" });
    expect(prael.text).toMatch(/outside the cosmetics basket/);
    expect([...ev("lghh-vivawave").lines].sort()).toEqual(["lghh.dart.japan", "lghh.dart.korea"]);
    // Sizes the FY2019 note 6.5 prints.
    expect(ev("lghh-avon-guangzhou").size).toMatch(/₩47,489mn/);
    expect(ev("lghh-malaysia-whoo").size).toMatch(/₩2,305mn/);
    // No combined China + Other Asia line.
    expect(LG.views[0].lines.map((l) => l.id)).not.toContain("china_other_asia");
    expect(LG.views[0].lines.every((l) => !/\+/.test(l.label))).toBe(true);
    // Local-subsidiary facts are entity-to-region ratios, never a composition ("mostly", "x% of … by entity revenue"):
    // the North America entities exceed 100% of the line in FY2020–FY2022 (retry skeptic).
    const na = byId(LG, "lghh.dart.north_america");
    expect(na.note).not.toMatch(/mostly|by entity revenue/);
    expect(na.note).toMatch(/entity revenue equal to 32\.7%/);
    for (const id of ["lghh-avon-us-sale", "lghh-avon-canada"]) expect(ev(id).size, id).toMatch(/entity revenue equal to/);
    expect(ev("lghh-creme-shop").size).toMatch(/note 5\.2.*₩46,701mn/);
    expect(byId(LG, "lghh.dart.other").note).not.toMatch(/Probably/);
  });

  it("LG H&H, Release 3 review: sizes in the year of the close say so; Asia-Pacific and Asia/Oceania rights reach Korea and Japan; Latin America's share has its period", () => {
    const ev = (id: string) => LG.events.find((e) => e.id === id)!;
    // A close-year figure is from the close (FY2018 note: included 취득일로부터 보고기간종료일까지), never "FY2018" bare.
    expect(ev("lghh-avon-japan").size).toBe("₩49,143mn in FY2018 from the close (2018-07-04); ₩102,756mn in FY2019 (entity revenue)");
    expect(ev("lghh-evermere").size).toMatch(/^₩2,231mn in FY2018 from the close \(2018-10-01\)/);
    for (const id of ["lghh-avon-japan", "lghh-evermere"]) expect(ev(id).size, id).not.toMatch(/mn FY2018/);
    // Physiogel: "아시아퍼시픽 및 북미 지역" with no split, so every Asian line, Korea and Japan included, Other for Oceania.
    const physiogel = ev("lghh-physiogel");
    expect([...physiogel.lines].sort()).toEqual(["china", "japan", "korea", "north_america", "other", "other_asia"].map((l) => `lghh.dart.${l}`));
    expect(physiogel.text).toMatch(/Asia-Pacific \(as filed\) and North America/);
    expect(physiogel.text).toMatch(/Korea and Japan included/);
    expect(physiogel.source).toMatch(/20200515002679/);
    // REACH 2016, "아시아 및 오세아니아": Korea is in Asia, on both runs.
    for (const l of ["lghh.pre.korea", "lghh.dart.korea"]) expect(ev("lghh-reach-2016").lines, l).toContain(l);
    expect(ev("lghh-reach-2016").text).toMatch(/Korea included/);
    // 0.04% holds for H1 2026 only (FY2025 0.17%, FY2024 0.24%): the period is printed.
    expect(byId(LG, "lghh.dart.latin_america").notCompared).toMatch(/0\.04% of H1 2026 revenue; 0\.2% in FY2025/);
    const la = (q: string) => pts(byId(LG, "lghh.dart.latin_america")).get(q)!.krwMn!;
    const tot = (q: string) => pts(byId(LG, "lghh.dart.total")).get(q)!.krwMn!;
    expect(((la("2026-Q1") + la("2026-Q2")) / (tot("2026-Q1") + tot("2026-Q2"))) * 100).toBeCloseTo(0.04, 2);
    expect(Number(((sumQ(LG, "lghh.dart.latin_america", ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"]) / sumQ(LG, "lghh.dart.total", ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"])) * 100).toFixed(1))).toBe(0.2);
  });

  it("Kolmar: the pharma division sold at the revised ₩301.1bn, not the first-resolved ₩336.3bn", () => {
    const e = KM.events.find((x) => x.id === "kolmar-pharma-sale")!;
    expect(e.text).toMatch(/₩301\.1bn, revised from ₩336\.3bn on 2020-11-03/);
    expect(e.text).not.toMatch(/\(₩336\.3bn;/);
    expect(e.source).toMatch(/20210318001508/);
  });

  it("the ODM export lines carry their own limit; the company-wide one stays on the revenue lines", () => {
    for (const [r, id] of [[CX, "cosmax.parent.exports"], [KM, "kolmar-korea.parent.abroad"]] as const) {
      const s = byId(r, id);
      expect(s.limit, id).toBeTruthy();
      expect(s.limit, id).not.toMatch(/brand owners/);
      expect(s.limit, id).toMatch(/World/);
    }
    expect(byId(CX, "cosmax.parent.revenue").limit).toBeUndefined();
    expect(CX.limit).toMatch(/brand owners/);
  });

  it("Kolmar: the foreign total held at 2019Q4 and 2021Q1–Q2; the H&G deal on 2026-02-28 at ₩22.4bn, a note, not a parent break", () => {
    const a = pts(byId(KM, "kolmar-korea.parent.abroad"));
    for (const q of ["2019-Q4", "2021-Q1", "2021-Q2"]) expect(a.get(q)!.flag, q).toBe("suspect");
    // The skeptic's 2019Q4 correction covers China as well as the foreign total (the US line is not shown).
    const china = pts(byId(KM, "kolmar-korea.parent.china")).get("2019-Q4")!;
    expect(china.flag).toBe("suspect");
    expect(china.krwMn).toBe(3_853.3);
    expect(china.note).toMatch(/may carry part of the −₩3\.5bn re-classification.*filings do not say/i);
    const hg = KM.events.find((e) => e.id === "kolmar-hg")!;
    expect(hg.date.from).toBe("2026-02-28");
    expect(hg.text).toMatch(/₩22\.4bn/);
    expect(hg.effect).toBe("note");
    expect(KM.events.filter((e) => e.effect === "withhold").map((e) => e.id).sort()).toEqual(["kolmar-toothpaste-in", "kolmar-toothpaste-out"]);
    // The parent China line is listed, never compared.
    expect(byId(KM, "kolmar-korea.parent.china").compared).toBe(false);
    expect(byId(KM, "kolmar-korea.parent.china").notCompared).toMatch(/46–96%/);
  });

  it("Amorepacific: Estra merged into the parent and Cosvision consolidated on 2021-09-01, declared on every parent and DART line", () => {
    const e = AP.events.find((x) => x.id === "ap-estra-cosvision")!;
    expect(e.date).toEqual({ from: "2021-09-01", to: "2021-09-01" });
    expect(e.kind).toBe("perimeter_in");
    expect(e.effect).toBe("withhold");
    expect(e.withholds).toEqual({ from: "2021-Q3", to: "2022-Q3" });
    const lines = ["asia", "north_america", "other", "korea"].flatMap((l) => [`amorepacific.parent.${l}`, `amorepacific.dart.${l}`]);
    expect([...e.lines].sort()).toEqual(lines.sort());
    // The sizes, as printed: Estra's 2021 revenue (ex health-functional foods) and net assets; Cosvision's.
    for (const x of ["₩45,127mn", "₩106,395mn", "₩57,655mn", "₩71,552mn", "₩170,630mn"]) expect(e.size, x).toContain(x);
    // ₩57,655mn is Sep–Dec 2021, never "FY2021": the follow-up table's 2021 actual is ₩170,630mn.
    expect(e.size).toMatch(/Cosvision ₩57,655mn from consolidation on 2021-09-01 to year-end \(subsidiary summary\); its full-year 2021 revenue was ₩170,630mn/);
    expect(e.size).not.toMatch(/FY2021 revenue ₩57,655mn/);
    expect(e.source).toMatch(/20220316001284/);
    // The default view no longer implies its perimeter never changed.
    expect(AP.views.find((v) => v.basis === "parent_separate")!.note).toMatch(/Estra was merged into it on 2021-09-01/);
    // The parent's line notes do not claim a customer basis the filing never states.
    for (const l of ["asia", "north_america"]) {
      expect(byId(AP, `amorepacific.parent.${l}`).note, l).not.toMatch(/customers/);
      expect(byId(AP, `amorepacific.parent.${l}`).note, l).toMatch(/basis not stated/);
    }
    // 4Q20 Other: the FY2021 comparative (ties to the total), with the FY2020 print noted.
    expect(pts(byId(AP, "amorepacific.parent.other")).get("2020-Q4")!.note).toMatch(/₩6,132mn/);
  });

  it("Amorepacific: sizes printed, the 1Q22 IR 379.2 never used, 4Q16 held, Goutal not narrowed, the parent chip not 'shipments'", () => {
    const ev = (id: string) => AP.events.find((e) => e.id === id)!;
    expect(ev("ap-tata").size).toMatch(/₩8,942mn.*₩39,227mn/);
    expect(ev("ap-goutal-exit").size).toMatch(/₩12\.3bn.*₩13\.7bn/);
    expect(ev("ap-goutal-exit").withholds).toEqual({ from: "2025-Q1", to: "2026-Q4" });
    expect(ev("ap-goutal-exit").label).toBe("Goutal business terminated (one-off costs booked 4Q25); the quarter its revenue stopped is not disclosed");
    expect(ev("ap-cosrx").size).toMatch(/₩93,952mn/);
    // The 결합기업 figure (₩197,294mn) states no period and behaves like the Jan–Apr stub: never printed (retry
    // skeptic). The size before the close is the disclosed FY2023 associate revenue.
    expect(JSON.stringify(AP)).not.toMatch(/197,294|197294|60,799/);
    expect(ev("ap-cosrx").size).toMatch(/₩486,714mn of revenue in FY2023/);
    expect(JSON.stringify(AP)).not.toMatch(/103,342|103342/); // no Jan–Apr figure derived from the pro-forma
    expect(ev("ap-cosrx").lines).toEqual(expect.arrayContaining(["amorepacific.dart.korea", "amorepacific.ir.korea"]));
    for (const { s } of ALL_SERIES) for (const p of s.points) expect(p.krwMn, `${s.id} ${p.q}`).not.toBe(379_200);
    expect(pts(byId(AP, "amorepacific.dart.other")).get("2016-Q4")!.flag).toBe("suspect");
    expect(pts(byId(AP, "amorepacific.parent.asia")).get("2016-Q4")!.flag).toBe("suspect");
    expect(pts(byId(AP, "amorepacific.parent.other")).get("2016-Q4")!.flag).toBe("suspect");
    expect(pts(byId(AP, "amorepacific.parent.north_america")).get("2019-Q4")!.krwMn).toBe(-1_234);
    expect(AP.defaultBasis).toBe("parent_separate");
    const parent = AP.views.find((v) => v.basis === "parent_separate")!;
    expect(parent.chip).toBe("Parent-company revenue by region · basis not stated in the filing");
    expect(parent.chip).not.toMatch(/shipment/i);
    // Australia is never claimed for Asia — not even now it is a destination of its own.
    const asia = byId(AP, "amorepacific.dart.asia").comparator;
    expect(asia.link !== "none" && asia.outside).toMatch(/not stated/);
    for (const id of ["amorepacific.dart.asia", "amorepacific.parent.asia", "amorepacific.dart.other", "amorepacific.parent.other"]) {
      const c = byId(AP, id).comparator;
      expect(c.link !== "none" && c.regions, id).not.toContain("AU");
    }
    // The IR line that names Australia among its countries compares with it.
    const apac = byId(AP, "amorepacific.ir.other_asia").comparator;
    expect(apac.link !== "none" && [apac.regions, apac.outside]).toEqual([["JP", "ASEAN", "AU"], "India (Rest of world)"]);
    // Other lists Australia (its own destination) and the Rest of world countries outside it, then says Australia's booking is not stated.
    for (const id of ["amorepacific.dart.other", "amorepacific.parent.other"]) {
      const c = byId(AP, id).comparator;
      expect(c.link !== "none" && c.outside, id).toBe(
        "Australia (a destination of its own) and Latin America, Africa and the rest of Oceania (Rest of world); whether Australia or the Middle East is booked here or in Asia is not stated",
      );
    }
    // LG H&H Other Asia: the placement fact first, then where each country sits — the same on the driver and in the 10-year record.
    const other = byId(LG, "lghh.dart.other_asia").comparator;
    const lgDriver = COMPANY_DRIVERS.flatMap((d) => d.lines).find((l) => l.historySeries === "lghh.dart.other_asia")!;
    expect(other.link !== "none" && other.outside).toBe(
      "Hong Kong, India and Oceania, if booked here (placement not disclosed). Hong Kong and Australia are destinations of their own; India and the rest of Oceania are in Rest of world",
    );
    expect(lgDriver.outside).toBe(other.link !== "none" ? other.outside : null);
  });

  it("Amorepacific, retry corrections: intra-group share, Osulloc dated, Goutal in Korea noted, IR cross-border", () => {
    const ev = (id: string) => AP.events.find((e) => e.id === id)!;
    const parent = AP.views.find((v) => v.basis === "parent_separate")!;
    // The parent's foreign lines are mostly intra-group, and the board says so (never "demand").
    expect(parent.note).toMatch(/84% of FY2025 North America/);
    expect(parent.note).toMatch(/not demand/);
    expect(byId(AP, "amorepacific.parent.north_america").note).toMatch(/₩169,189mn in FY2025, equal to 84%.*₩60,916mn in H1 2026 \(86%\)/);
    // Osulloc: a business transfer on 2019-10-01, Korea only; the rule's window is 4Q19–3Q20.
    expect(ev("ap-osulloc").date).toEqual({ from: "2019-10-01", to: "2019-10-01" });
    expect(ev("ap-osulloc").withholds).toEqual({ from: "2019-Q4", to: "2020-Q3" });
    expect(ev("ap-osulloc").lines.every((l) => l.endsWith(".korea"))).toBe(true);
    // Goutal's Korean sales: a note on the Korea lines, never a withholding, never on a compared line.
    const gk = ev("ap-goutal-korea");
    expect(gk.effect).toBe("note");
    expect(gk.text).toMatch(/₩1,497mn/);
    for (const id of gk.lines) expect(byId(AP, id).compared, id).toBe(false);
    // The Goutal exit window stays the spec's (the revenue-stop quarter is not disclosed).
    expect(ev("ap-goutal-exit").withholds).toEqual({ from: "2025-Q1", to: "2026-Q4" });
    // IR Domestic holds cross-border sales into overseas markets.
    expect(AP.views.find((v) => v.basis === "ir")!.note).toMatch(/booked in Domestic as cross-border/);
  });

  it("Amorepacific: the Jincheon green-tea transfer on 2023-08-01 is declared on the three Korea lines; the parent's perimeter changed three times", () => {
    // FY2023 report I.라 lists three parent-level transfers: 2019-10 Osulloc, 2021-09 Estra, 2023-08 Jincheon.
    const e = AP.events.find((x) => x.id === "ap-jincheon")!;
    expect(e).toBeDefined();
    expect(e.date).toEqual({ from: "2023-08-01", to: "2023-08-01" });
    expect(e.precision).toBe("day");
    expect(e.kind).toBe("perimeter_out");
    expect(e.effect).toBe("withhold");
    expect(e.withholds).toEqual({ from: "2023-Q3", to: "2024-Q3" });
    expect([...e.lines].sort()).toEqual(["amorepacific.dart.korea", "amorepacific.ir.korea", "amorepacific.parent.korea"]);
    for (const id of e.lines) expect(byId(AP, id).compared, id).toBe(false);
    // The consideration as printed (5,628,882,828원); the business's revenue is not disclosed and none is derived.
    expect(e.size).toBe("Consideration ₩5,629mn; the business's revenue is not disclosed");
    expect(e.text).toMatch(/Osulloc Farm, a subsidiary of the holding company/);
    expect(e.text).toMatch(/through July 2023/);
    expect(e.source).toMatch(/20240307000683/);
    // The printed perimeter sentence counts all three.
    const parent = AP.views.find((v) => v.basis === "parent_separate")!;
    expect(parent.note).toMatch(/changed three times/);
    expect(parent.note).not.toMatch(/changed twice|comparisons spanning either/);
    for (const x of ["2019-10-01", "2021-09-01", "2023-08-01"]) expect(parent.note, x).toContain(x);
  });
});

describe("tie-out to Release 1's latest lines", () => {
  // Release 1's H1 2026 record: on the board, or archived unchanged once its 3Q26 record replaced it. The registers run
  // through 2Q26, so they tie to the half-year.
  const driver = (id: string) =>
    COMPANY_DRIVERS_ARCHIVE.find((a) => a.record.companyId === id && a.record.current.label === "H1 2026")?.record ?? COMPANY_DRIVERS.find((d) => d.companyId === id)!;

  it("LG H&H: every DART region's 1Q+2Q equals Release 1's H1 2026 and H1 2025 lines exactly", () => {
    const d = driver("lg-hnh");
    for (const line of d.lines) {
      expect(sumQ(LG, `lghh.dart.${line.id}`, H1(2026)), line.id).toBe(line.current);
      expect(sumQ(LG, `lghh.dart.${line.id}`, H1(2025)), line.id).toBe(line.prior);
    }
    expect(sumQ(LG, "lghh.dart.total", H1(2026))).toBe(d.total.current);
  });

  it("Amorepacific: the IR lines equal Release 1's exactly; DART Korea sits ₩40.2bn below IR Korea in H1 2026 (the known gap)", () => {
    const d = driver("amorepacific");
    const map: Record<string, string> = { korea: "korea", americas: "americas", emea: "emea", greater_china: "greater_china", japan_apac: "other_asia" };
    for (const [r1, ir] of Object.entries(map)) {
      const line = d.lines.find((l) => l.id === r1)!;
      expect(sumQ(AP, `amorepacific.ir.${ir}`, H1(2026)), r1).toBe(line.current);
      expect(sumQ(AP, `amorepacific.ir.${ir}`, H1(2025)), r1).toBe(line.prior);
    }
    expect(sumQ(AP, "amorepacific.dart.korea", H1(2026)) - d.lines.find((l) => l.id === "korea")!.current).toBe(-40_198);
    // Consolidated revenue: DART's four lines against Release 1's IR total (₩100mn rounding in the deck).
    expect(Math.abs(sumQ(AP, "amorepacific.dart.total", H1(2026)) - d.total.current)).toBeLessThan(100);
  });

  it("Cosmax and Kolmar: the parent's 1Q+2Q equals Release 1's parent line (Cosmax H1 2026 within ₩0.1mn of rounding)", () => {
    const cx = driver("cosmax").lines.find((l) => l.id === "parent")!;
    expect(Math.abs(sumQ(CX, "cosmax.parent.revenue", H1(2026)) - cx.current)).toBeLessThanOrEqual(0.15);
    expect(sumQ(CX, "cosmax.parent.revenue", H1(2025))).toBeCloseTo(cx.prior, 6);
    const km = driver("kolmar-korea").lines.find((l) => l.id === "parent")!;
    expect(sumQ(KM, "kolmar-korea.parent.revenue", H1(2026))).toBeCloseTo(km.current, 6);
    expect(sumQ(KM, "kolmar-korea.parent.revenue", H1(2025))).toBeCloseTo(km.prior, 6);
  });

  it("each series' last two quarters exist for every line still disclosed", () => {
    for (const { r, s } of ALL_SERIES) {
      if (s.throughQuarter !== r.throughQuarter) continue;
      const m = pts(s);
      expect(m.get(r.throughQuarter)?.krwMn, s.id).not.toBeNull();
      expect(m.get(addQuarters(r.throughQuarter, -1))?.krwMn, s.id).not.toBeNull();
    }
  });
});
