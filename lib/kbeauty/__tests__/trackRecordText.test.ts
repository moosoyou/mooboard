import { describe, expect, it } from "vitest";
import { FLOOR_REASONS, K_BRAND_SHORT, RANK_POINTS_LINE, RANK_SHORT, SLOT_CHANGE_CAVEAT, SNAPSHOT_RECORD_LINE } from "../amazonTerms";
import { NO_TURNOVER } from "../history";
import { K_BRAND_ROWS, type TrackLane, type TrackRecordPayload } from "../trackRecord";
import * as T from "../trackRecordText";
import { salePayload } from "./trackFixtures";

/**
 * Shelf · Track record's copy (trackRecordText.ts): the exact lines of the
 * spec's §3, the floors (T9), the copy lint (T12) and the payload shape guard
 * (T14), over real folds of hand-built reads (trackFixtures.ts).
 */
const lane = (p: TrackRecordPayload, m: string) => p.lanes.find((l) => l.market === m)!;

/** Every string the module can print for a payload: its constants, and every template over every lane and row. */
function everyLine(p: TrackRecordPayload): string[] {
  const out: string[] = [];
  for (const v of Object.values(T)) {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) for (const c of v) out.push(...Object.values(c as object).filter((x): x is string => typeof x === "string"));
    else if (v && typeof v === "object") out.push(...Object.values(v).filter((x): x is string => typeof x === "string"));
  }
  out.push(T.glanceHeading(p.nodeLabel), T.trackHeader(p.readTime), T.glanceTurnover(p.lanes) ?? "");
  const kh = T.glanceKHeaders(p.splits);
  out.push(kh.group ?? "", ...kh.heads);
  const table = T.glanceTable(p.lanes, p.splits);
  out.push(table.group ?? "", ...table.heads, ...table.rows.flatMap((r) => r.k));
  for (const l of p.lanes) {
    const g = T.glanceRow(l, p.splits, p.newestRead);
    out.push(g.name, g.to ?? "", ...g.cells, ...g.k);
    out.push(T.laneHeading(l.market, p.nodeLabel), T.laneTurnover(l) ?? "", T.laneSentence(l), T.snapshotHeading(l), T.snapshotSub(l) ?? "", T.recordHeading(l), T.partsHeading(l) ?? "");
    for (const t of T.tiles(l)) out.push(t.value, t.label);
    for (const r of [...l.latest, ...l.record]) out.push(T.titleOf(r), T.latestMeta(r), T.recordMeta(r), T.classLabel(r));
    for (const r of l.spikers) out.push(...Object.values(T.spikerLine(r)));
    for (const r of l.recordTop10Out) out.push(...Object.values(T.outLine(r)));
    out.push(...T.kColumns(l).map((c) => c.head), ...T.brandColumns(l).map((c) => c.head), T.brandTableHeading(l.k.brands.length));
    for (const row of T.kRows(l)) out.push(row.label, ...row.cells);
    for (const b of l.k.brands) out.push(...T.brandCells(l, b), T.brandClassLabel(b, l.window.reads));
  }
  return out.filter(Boolean);
}

describe("§3 — the exact lines", () => {
  const p = salePayload();

  it("ledes with the rank, then the snapshot against the track record — the imported sentences, verbatim", () => {
    expect(T.TRACK_LEDE).toBe(`${RANK_SHORT} ${SNAPSHOT_RECORD_LINE}`);
    expect(T.TRACK_LEDE).toBe(
      "A rank is Amazon's own relative ranking in one category on one marketplace, recalculated about hourly from sales, recent ones weighted more, and read here once a day; slots are listings, not units, revenue or market share. The snapshot is the latest read; the track record is the last 30 days of reads — how often each listing held a slot in the top 100, and how high. Both are readings of rank; neither is sales.",
    );
    expect(T.trackHeader("07:20 KST")).toBe("30 days of reads at 07:20 KST · snapshot against track record");
  });

  it("legends the classes from their thresholds, the spiker by its two tests, and a K-brand row by the Reference's own first sentence", () => {
    expect(T.LEGEND.stayer).toBe("Stayer · in the top 100 on 80% or more of the reads");
    expect(T.LEGEND.regular).toBe("Regular · 40% to under 80%");
    expect(T.LEGEND.occasional).toBe("Occasional · under 40%");
    // The class word every glyph is named by (rows, brands) is the word the legend shows, class by class: one cannot be
    // reworded without the other.
    expect((["STAYER", "REGULAR", "OCCASIONAL"] as const).map((c) => T.classWord(c))).toEqual(["Stayer", "Regular", "Occasional"]);
    expect([T.LEGEND.stayer, T.LEGEND.regular, T.LEGEND.occasional]).toEqual(
      (["STAYER", "REGULAR", "OCCASIONAL"] as const).map((c) => expect.stringMatching(new RegExp(`^${T.classWord(c)} · `))),
    );
    // The glance's column says the same word.
    expect(T.GLANCE_COLUMNS.map((c) => c.head)).toContain(T.classWord("OCCASIONAL"));
    // The newness test counts one market's reads of the list (a lane's), never the list's across its markets.
    expect(T.LEGEND.spiker).toBe("in the latest top 20, and either occasional or first held a slot within that market's last 7 reads of the list");
    // "Brand · owner:", then the definition as a whole sentence (no dash before a capital).
    expect(T.LEGEND.brandOwner).toBe("Brand · owner:");
    // Word for word, as every other legend constant: the K-brand definition's first sentence, then the owner marks.
    expect(T.LEGEND.kBrand).toBe(`${K_BRAND_SHORT} Blue marks an owner you can buy; dashed, IPO pending; private owners are grey; no owner is shown where the parent is not established.`);
  });

  it("heads the glance, labels it once, and dates a lane whose latest read is older than the newest shown", () => {
    expect(T.glanceHeading("Beauty")).toBe("Beauty: each market's latest read against its 30 days");
    const west = p.lanes.filter((l) => l.market !== "JP");
    expect(T.glanceTurnover(west)).toBe("The track records span the market-wide turnover of 8 Oct.");
    // Japan is never labelled: shown beside them, the label names the markets it covers.
    expect(T.glanceTurnover(p.lanes)).toBe("The track records in the US, the UK, France and Spain span the market-wide turnover of 8 Oct.");
    const mixed = [
      { market: "US", turnover: { dates: ["2026-10-08"], after: null } },
      { market: "ES", turnover: { dates: ["2026-10-08"], after: null } },
      { market: "UK", turnover: { dates: [], after: "2026-10-08" } },
    ];
    expect(T.glanceTurnover(mixed)).toBe("The track records in the US and Spain span the market-wide turnover of 8 Oct; the one in the UK includes days within 5 weeks after the 8 Oct turnover.");
    expect(T.glanceTurnover([{ market: "JP", turnover: NO_TURNOVER }])).toBeNull();
    expect(T.glanceRow(lane(p, "UK"), p.splits, p.newestRead).to).toBe("to 20 Oct");
    expect(T.glanceRow(lane(p, "US"), p.splits, p.newestRead).to).toBeNull();
    expect(T.glanceRow(lane(p, "FR"), p.splits, p.newestRead)).toEqual({ market: "FR", name: "France", to: null, cells: ["30", "9", "9", "0", "0", "18"], k: ["≥20.0%", "≥30.0%", "≥24.6%"] });
  });

  it("gives the glance's K columns as dates, then the 30 days — or one column naming itself with no split", () => {
    expect(T.glanceKHeaders(["2026-10-08"])).toEqual({ group: "K-brands' share of top-10 slots", heads: ["before 8 Oct", "from 8 Oct", "30 days"] });
    expect(T.glanceKHeaders(["2026-11-27", "2026-12-01"]).heads).toEqual(["before 27 Nov", "27–30 Nov", "from 1 Dec", "30 days"]);
    expect(T.glanceKHeaders([])).toEqual({ group: null, heads: ["K-brands' share of top-10 slots · 30 days"] });
    expect(T.FLOORS_NOTE).toBe(`K-brand figures are floors (≥): ${FLOOR_REASONS}. ${SLOT_CHANGE_CAVEAT}`);
    // 21 Oct: every Western lane prints both halves, so the glance draws both, then the 30 days.
    const t = T.glanceTable(p.lanes, p.splits);
    expect(t.heads).toEqual(["before 8 Oct", "from 8 Oct", "30 days"]);
    expect(t.rows.find((r) => r.market === "FR")!.k).toEqual(["≥20.0%", "≥30.0%", "≥24.6%"]);
  });

  it("draws a glance part column only where some lane prints a value in it: no date heads a column of blanks", () => {
    // 9 Oct: the half from 8 Oct has 1 or 2 reads in every lane (under 4), so no lane prints it — the glance draws the half
    // before 8 Oct beside the 30 days, with no blank column under "from 8 Oct"; the K card heads its one half by what it shows.
    const oct9 = salePayload("2026-10-09");
    expect(oct9.splits).toEqual(["2026-10-08"]);
    const t = T.glanceTable(oct9.lanes, oct9.splits);
    expect(t).toMatchObject({ group: "K-brands' share of top-10 slots", heads: ["before 8 Oct", "30 days"] });
    expect(t.rows.find((r) => r.market === "US")!.k).toEqual(["≥20.0%", "≥20.6%"]);
    expect(t.rows.find((r) => r.market === "JP")!.k).toEqual(["", "≥10.0%"]);
    expect(T.partsHeading(lane(oct9, "US"))).toBe("Before the market-wide turnover of 8 Oct, beside all 30 days");
    // The lane still says its 30 days span the turnover.
    expect(T.laneTurnover(lane(oct9, "US"))).toBe("The track record spans the market-wide turnover of 8 Oct.");
    // With no part printed anywhere, one column that names itself.
    const gated = { ...oct9, lanes: oct9.lanes.map((l) => ({ ...l, k: { ...l.k, showParts: { share: false, mean: false } } })) };
    expect(T.glanceTable(gated.lanes, gated.splits)).toMatchObject({ group: null, heads: ["K-brands' share of top-10 slots · 30 days"] });
    for (const r of T.glanceTable(gated.lanes, gated.splits).rows) expect(r.k).toHaveLength(1);
  });

  it("labels each lane once, under its heading: spans, or days within 5 weeks after", () => {
    expect(T.laneHeading("ES", "Beauty")).toBe("Spain · Beauty");
    expect(T.laneTurnover(lane(p, "ES"))).toBe("The track record spans the market-wide turnover of 8 Oct.");
    expect(T.laneTurnover(lane(salePayload("2026-11-21"), "US"))).toBe("The track record includes days within 5 weeks after the market-wide turnover of 8 Oct.");
    expect(T.laneTurnover(lane(p, "JP"))).toBeNull();
    // 6 Nov: the window opens on the turnover's own read — the board's label for a reading with no day before it.
    expect(T.laneTurnover(lane(salePayload("2026-11-06"), "US"))).toBe("The track record starts on the market-wide turnover of 8 Oct, with no day before it.");
  });

  it("says the lane sentence with its number's verb", () => {
    const at = (top10Overlap: number, latest10Stayers: number, spikersTop20: number) =>
      T.laneSentence({ latestRead: "2026-10-21", counts: { top10Overlap, latest10Stayers, spikersTop20, occasional: 0, latestDistinct: 100, distinctTop10: 20 } });
    expect(at(7, 10, 0)).toBe("Latest read 21 Oct: 7 of its top 10 are in the track-record top 10, and 10 are stayers; no listing in the top 20 is a spiker.");
    expect(at(1, 1, 1)).toBe("Latest read 21 Oct: 1 of its top 10 is in the track-record top 10, and 1 is a stayer; 1 of the top 20 is a spiker.");
    expect(at(9, 9, 3)).toBe("Latest read 21 Oct: 9 of its top 10 are in the track-record top 10, and 9 are stayers; 3 of the top 20 are spikers.");
  });

  it("gives every tile the verb of its count, as the lane sentence does", () => {
    const at = (top10Overlap: number, latest10Stayers: number, spikersTop20: number, occasional: number) =>
      T.tiles({ counts: { top10Overlap, latest10Stayers, spikersTop20, occasional, latestDistinct: 100, distinctTop10: 20 } }).map((t) => t.label);
    expect(at(1, 1, 1, 1).slice(0, 4)).toEqual([
      "of the latest top 10 is also in the track-record top 10",
      "of the latest top 10 is a stayer",
      "spiker in the latest top 20",
      "of the latest 100 is occasional",
    ]);
    expect(at(0, 0, 0, 0).slice(0, 4)).toEqual([
      "of the latest top 10 are also in the track-record top 10",
      "of the latest top 10 are stayers",
      "spikers in the latest top 20",
      "of the latest 100 are occasional",
    ]);
  });

  it("prints the five counts, the two lists' headings and their rows", () => {
    const es = lane(p, "ES");
    expect(T.tiles(es)).toEqual([
      { value: "8 / 10", label: "of the latest top 10 are also in the track-record top 10" },
      { value: "8 / 10", label: "of the latest top 10 are stayers" },
      // A count of 1 takes the singular, as the lane sentence beside the tiles does.
      { value: "1", label: "spiker in the latest top 20" },
      { value: "1", label: "of the latest 100 is occasional" },
      { value: "19", label: "different listings reached the top 10 in the 30 days" },
    ]);
    expect(T.snapshotHeading(es)).toBe("Snapshot · latest read 21 Oct");
    expect(T.snapshotSub(es)).toBeNull();
    expect(T.snapshotSub({ latestRead: "2026-10-21", priorRead: "2026-10-15" })).toBe("previous read 15 Oct");
    expect(T.recordHeading(es)).toBe("Track record · 30 reads in the 30 days to 21 Oct");
    expect(T.RECORD_SUB).toBe("In order of rank points: 101 − its rank on each read, 0 when absent, averaged over the reads.");
    const spiker = es.latest.find((r) => r.asin === "SPKES")!;
    expect(T.latestMeta(spiker)).toBe(`track record #${spiker.recordRank} · on 3 of 30 reads`);
    expect(T.spikerLine(spiker)).toEqual({ lead: "#6", tail: "— on 3 of 30 reads · first held a slot within the last 7 reads" });
    const untitled = es.latest.find((r) => r.title == null)!;
    expect(T.titleOf(untitled)).toBe("Untitled listing · UNTES");
    expect(untitled.brand).toBeNull();
    const out = es.recordTop10Out[0];
    expect(T.outLine(out).lead).toBe(`track record #${out.recordRank}`);
    expect(T.outLine(out).tail).toMatch(/^— (latest #\d+|not in the latest 100) · top 10 on \d+ of 30 reads$/);
    expect(T.recordMeta({ ...out, latestRank: null, medianRank: 4.5 })).toBe(`not in the latest 100 · top 10 on ${out.top10Days} of 30 reads · median #4.5`);
    expect(T.classLabel({ cls: "STAYER", present: 30, reads: 30 })).toBe("Stayer: on 30 of 30 reads");
    expect(T.classLabel({ cls: "REGULAR", present: 18, reads: 30 })).toBe("Regular: on 18 of 30 reads");
    expect(T.classLabel({ cls: "OCCASIONAL", present: 3, reads: 30 })).toBe("Occasional: on 3 of 30 reads");
    // A brand's glyph is named with its counts, as a listing's is.
    expect(T.brandClassLabel({ cls: "REGULAR", present: 18 }, 30)).toBe("Regular: on 18 of 30 reads with any of its listings in the top 100");
    expect(T.brandClassLabel({ cls: "STAYER" }, 30)).toBe("Stayer: by reads with any of its listings in the top 100");
    const mc = es.k.brands.find((b) => b.brand === "medicube")!;
    expect(T.brandClassLabel(mc, es.window.reads)).toBe("Stayer: on 30 of 30 reads with any of its listings in the top 100");
    expect([T.SPIKERS_EMPTY, T.OUT_EMPTY, T.K_EMPTY, T.NO_LANE]).toEqual([
      "No listing in the latest top 20 is a spiker.",
      "Every listing in the track-record top 10 is in the latest top 10.",
      "No K-brand listing held a slot in this market's list over the 30 days.",
      // All three of laneGate's gates (thin, break, stale), not two: stale lanes alone can leave nothing to show. The break
      // in the Reference's words (a missed day is a gap the board allows, so not "no break"), scoped as the Amazon entry
      // scopes it: a market-wide turnover across the same pair is labelled, never a reason to hold a lane.
      "No market's list can be shown yet: each needs 14 reads in its last 30 days and a latest read fewer than 3 days behind the board's newest, with no reshuffle or gap in those 30 days across which more than 25% of the list changed in one or two markets alone, or in Japan.",
    ]);
  });

  it("pins every heading and label the view prints (S1–S3's words among them)", () => {
    // S1 and S2: the glance's columns, and what each counts.
    expect(T.GLANCE_COLUMNS).toEqual([
      { head: "Market" },
      { head: "Reads", sub: "in 30 days" },
      { head: "Top-10 overlap", sub: "of 10, latest and track record" },
      { head: "Stayers", sub: "in the latest top 10" },
      { head: "Spikers", sub: "in the latest top 20" },
      { head: "Occasional", sub: "of the latest 100" },
      { head: "Top-10 listings", sub: "different, in 30 days" },
    ]);
    expect(T.K_GLANCE_GROUP).toBe("K-brands' share of top-10 slots");
    expect(T.GLANCE_CAPTION).toBe("Each market of the list: its latest read against its last 30 days of reads. Select a row to read that market below.");
    // S3: what a snapshot misses.
    expect(T.OUT_HEADING).toBe("In the track-record top 10, not in the latest top 10");
    expect(T.SPIKERS_HEADING).toBe("Spikers in the latest top 20");
    expect(T.NEW_WITHIN).toBe("first held a slot within the last 7 reads");
    // The spiker tag on rows and in the legend, the pickers' names, the K card's table heads (visible and screen-reader
    // only), and what a track-record "#n" is called.
    expect([T.LEGEND.spikerTag, T.LIST_LABEL, T.MARKET_PICKER_LABEL]).toEqual(["Spiker", "List", "Market"]);
    expect(T.TABLE_HEADS).toEqual({ brand: "Brand", owner: "Owner", cls: "Class", figure: "Figure" });
    expect(T.RECORD_RANK).toBe("track record");
    // The K card is one market's list (the lane heading above it names it); the glance covers every market of the list.
    expect(T.K_CARD_HEADING).toBe("K-brands in this market's list");
    expect([T.SHOW_MORE, T.SHOW_LESS]).toEqual(["Show top 20", "Show top 10"]);
    expect([T.TRACK_LOADING, T.TRACK_UNAVAILABLE]).toEqual(["Reading the track record…", "The track record could not be loaded."]);
    // The brand table names how many brands it shows: the top 8, or fewer where fewer held a slot.
    expect(K_BRAND_ROWS).toBe(8);
    expect(T.brandTableHeading(K_BRAND_ROWS)).toBe("The 8 K-brands with the largest share of rank points");
    expect(T.brandTableHeading(3)).toBe("The 3 K-brands with the largest share of rank points");
    expect(T.brandTableHeading(1)).toBe("The K-brand with the largest share of rank points");
    expect(T.BRAND_TABLE_SUB).toBe(
      // What a brand's share is a share OF: all listings' rank points in the lane, K-brand or not — not the K-brands' points.
      "Rank points: 101 − its rank on each read, 0 when absent. Share: the brand's rank points as a share of all listings' rank points in this market's list, K-brand or not, over the reads of each column. Rank points summarise ranks; a share of them is not a share of units, revenue or the market. Class: reads with any of the brand's listings in the top 100. Shares and class counts are floors\u00a0(≥).",
    );
    expect(T.K_CARD_NOTE).toBe(
      "Every read counts in the 30 days column. K-brand figures are floors\u00a0(≥): untitled slots, brands outside the board's map and titles the matcher misses are not counted. A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
    );
  });

  it("reads the K card in two halves at a turnover, in three parts at two, and the 30 days always", () => {
    const us = lane(p, "US");
    expect(T.partsHeading(us)).toBe("Read in two halves at the market-wide turnover of 8 Oct");
    expect(T.kColumns(us).map((c) => c.head)).toEqual(["before 8 Oct · 16 reads", "from 8 Oct · 14 reads", "30 days · 30 reads"]);
    expect(T.kRows(us)).toEqual([
      { label: "Share of top-10 slots held by K-brands", cells: ["≥20.0%", "≥30.0%", "≥24.6%"] },
      { label: "K-brand slots a read (mean)", cells: ["≥2.0", "≥3.0", "≥2.4"] },
    ]);
    const three = lane(salePayload("2026-10-21", { back: "2026-10-15" }), "US");
    expect(T.partsHeading(three)).toBe("Read in three parts at the market-wide turnovers of 8 Oct and 15 Oct");
    expect(T.kColumns(three).map((c) => c.head)).toEqual(["before 8 Oct · 16 reads", "8–14 Oct · 7 reads", "from 15 Oct · 7 reads", "30 days · 30 reads"]);
    // Four, five and six parts (three to five turnovers in one window, every part drawn) are worded, never a numeral.
    const withSplits = (dates: string[]): TrackLane => {
      const last = three.k.parts[three.k.parts.length - 1];
      const extra = dates.map((d) => ({ ...last, splitBefore: null, splitFrom: d }));
      return { ...three, k: { ...three.k, parts: [...three.k.parts, ...extra], brands: [] } };
    };
    expect(T.partsHeading(withSplits(["2026-10-18"]))).toBe("Read in four parts at the market-wide turnovers of 8 Oct, 15 Oct and 18 Oct");
    expect(T.partsHeading(withSplits(["2026-10-18", "2026-10-19"]))).toBe("Read in five parts at the market-wide turnovers of 8 Oct, 15 Oct, 18 Oct and 19 Oct");
    expect(T.partsHeading(withSplits(["2026-10-18", "2026-10-19", "2026-10-20"]))).toBe(
      "Read in six parts at the market-wide turnovers of 8 Oct, 15 Oct, 18 Oct, 19 Oct and 20 Oct",
    );
    expect(T.K_CARD_NOTE).toBe(`Every read counts in the 30 days column. ${T.FLOORS_NOTE}`);
    expect(T.BRAND_TABLE_SUB).toBe(
      `Rank points: 101 − its rank on each read, 0 when absent. Share: the brand's rank points as a share of all listings' rank points in this market's list, K-brand or not, over the reads of each column. ${RANK_POINTS_LINE} Class: reads with any of the brand's listings in the top 100. Shares and class counts are floors (≥).`,
    );
  });

  it("3 Nov: the K card and the glance show the half from 8 Oct beside the 30 days, and head it by what they show", () => {
    const q = salePayload("2026-11-03");
    const us = lane(q, "US");
    expect(T.kColumns(us).map((c) => c.head)).toEqual(["from 8 Oct · 27 reads", "30 days · 30 reads"]);
    // One half drawn: never "two halves" over it.
    expect(T.partsHeading(us)).toBe("From the market-wide turnover of 8 Oct, beside all 30 days");
    const g = T.glanceRow(us, q.splits, q.newestRead);
    expect(g.k[0]).toBe("");
    expect(g.k[1]).toMatch(/^≥/);
    expect(g.k[2]).toMatch(/^≥/);
    // The UK, a day behind, still has 4 reads before 8 Oct, so the glance keeps that column for it; on 4 Nov no lane does,
    // and the glance draws the half from 8 Oct beside the 30 days, with no blank column under "before 8 Oct".
    expect(T.glanceTable(q.lanes, q.splits).heads).toEqual(["before 8 Oct", "from 8 Oct", "30 days"]);
    const n4 = salePayload("2026-11-04");
    const t = T.glanceTable(n4.lanes, n4.splits);
    expect(t.group).toBe("K-brands' share of top-10 slots");
    expect(t.heads).toEqual(["from 8 Oct", "30 days"]);
    const g4 = T.glanceRow(lane(n4, "US"), n4.splits, n4.newestRead);
    expect(t.rows.find((r) => r.market === "US")!.k).toEqual([g4.k[1], g4.k[2]]);
    // Before the turnover only (the mirror case): "Before the market-wide turnover of 8 Oct, beside all 30 days".
    const before: TrackLane = { ...us, k: { ...us.k, parts: us.k.parts.map((p, i) => ({ ...p, shown: i === 0 })) } };
    expect(T.partsHeading(before)).toBe("Before the market-wide turnover of 8 Oct, beside all 30 days");
    const three = lane(salePayload("2026-10-21", { back: "2026-10-15" }), "US");
    const some: TrackLane = { ...three, k: { ...three.k, parts: three.k.parts.map((p, i) => ({ ...p, shown: i > 0 })) } };
    expect(T.partsHeading(some)).toBe("Parts at the market-wide turnovers of 8 Oct and 15 Oct, beside all 30 days");
  });

  it("leaves a lane's glance part cells empty when it is split at other dates than the list's, or its share row fails the bare gate", () => {
    const us = lane(p, "US");
    expect(T.glanceRow(us, ["2026-10-08", "2026-10-15"], p.newestRead).k).toEqual(["", "", "", "≥24.6%"]);
    const gated: TrackLane = { ...us, k: { ...us.k, showParts: { share: false, mean: true } } };
    expect(T.glanceRow(gated, p.splits, p.newestRead).k).toEqual(["", "", "≥24.6%"]);
    expect(T.kRows(gated)[0].cells).toEqual(["", "", "≥24.6%"]);
    expect(T.kRows(gated)[1].cells).toEqual(["≥2.0", "≥3.0", "≥2.4"]);
    const none: TrackLane = { ...us, k: { ...us.k, showParts: { share: false, mean: false }, brands: us.k.brands.map((b) => ({ ...b, parts: b.parts.map(() => null) })) } };
    expect(T.kColumns(none).map((c) => c.head)).toEqual(["30 days · 30 reads"]);
    expect(T.brandColumns(none).map((c) => c.head)).toEqual(["30 days · 30 reads"]);
    expect(T.partsHeading(none)).toBeNull();
  });

  it("draws the brand table's part columns only where the slots row prints them (its bare gate is the top 100's)", () => {
    // Spain · Beauty on 12 Oct: the share row's gate open, the slots row's closed — the parts table keeps its part columns
    // (the share row prints them, the slots row the 30 days alone); the brand table shows the 30 days alone, no blank columns.
    const us = lane(p, "US");
    const shareOnly: TrackLane = { ...us, k: { ...us.k, showParts: { share: true, mean: false }, brands: us.k.brands.map((b) => ({ ...b, parts: b.parts.map(() => null) })) } };
    expect(T.kColumns(shareOnly).map((c) => c.head)).toEqual(["before 8 Oct · 16 reads", "from 8 Oct · 14 reads", "30 days · 30 reads"]);
    expect(T.kRows(shareOnly)).toEqual([
      { label: "Share of top-10 slots held by K-brands", cells: ["≥20.0%", "≥30.0%", "≥24.6%"] },
      { label: "K-brand slots a read (mean)", cells: ["", "", "≥2.4"] },
    ]);
    expect(T.brandColumns(shareOnly).map((c) => c.head)).toEqual(["30 days · 30 reads"]);
    for (const b of shareOnly.k.brands) expect(T.brandCells(shareOnly, b)).toEqual([T.kShare(b.all)]);
    // Both gates open: the brand table's columns are the parts table's.
    expect(T.brandColumns(us)).toEqual(T.kColumns(us));
    for (const b of us.k.brands) expect(T.brandCells(us, b)).toHaveLength(3);
  });
});

describe("T9 — every K figure is a floor", () => {
  it("prints every K cell of the glance, the parts table and the brand table with ≥, a zero bare, an untitled listing never K", () => {
    for (const p of [salePayload(), salePayload("2026-11-03"), salePayload("2026-10-21", { back: "2026-10-15" })]) {
      for (const l of p.lanes) {
        const cells = [...T.glanceRow(l, p.splits, p.newestRead).k, ...T.kRows(l).flatMap((r) => r.cells), ...l.k.brands.flatMap((b) => T.brandCells(l, b))];
        for (const c of cells) expect(c === "" || c === "0" || c === "0%" || c.startsWith("≥"), c).toBe(true);
        expect(l.k.all.top10.bare).toBe(0);
        for (const r of [...l.latest, ...l.record]) if (r.title == null) expect(r.brand).toBeNull();
      }
    }
    expect([T.kShare(0), T.kMeanText(0), T.kShare(0.19734), T.kMeanText(18.66)]).toEqual(["0%", "0", "≥19.7%", "≥18.6"]);
    expect(T.FLOORS_NOTE).toContain(FLOOR_REASONS);
  });
});

describe("T12 — the copy lint", () => {
  const lines = [salePayload(), salePayload("2026-11-21"), salePayload("2026-11-03"), salePayload("2026-10-21", { back: "2026-10-15" })].flatMap(everyLine);
  /** A line with the imported framing sentences removed — exempt by identity with the imported value, never by a word list. */
  const own = (s: string) => [RANK_SHORT, SNAPSHOT_RECORD_LINE, SLOT_CHANGE_CAVEAT, FLOOR_REASONS, RANK_POINTS_LINE, K_BRAND_SHORT].reduce((x, c) => x.split(c).join(" "), s);

  it("has lines to lint", () => {
    expect(lines.length).toBeGreaterThan(500);
  });

  it("exempts only the framing sentences as agreed, word for word — a reworded constant cannot slip past the lint", () => {
    expect([RANK_SHORT, SNAPSHOT_RECORD_LINE, SLOT_CHANGE_CAVEAT, FLOOR_REASONS, RANK_POINTS_LINE, K_BRAND_SHORT]).toEqual([
      "A rank is Amazon's own relative ranking in one category on one marketplace, recalculated about hourly from sales, recent ones weighted more, and read here once a day; slots are listings, not units, revenue or market share.",
      "The snapshot is the latest read; the track record is the last 30 days of reads — how often each listing held a slot in the top 100, and how high. Both are readings of rank; neither is sales.",
      "A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
      "untitled slots, brands outside the board's map and titles the matcher misses are not counted",
      "Rank points summarise ranks; a share of them is not a share of units, revenue or the market.",
      "A K-brand is a brand in the board's universe map; it includes Korean-founded brands now owned abroad (Dr.Jart+, owned by The Estée Lauder Companies) and Rael, founded in Los Angeles.",
    ]);
  });

  it("says nothing of sales outside the imported framing", () => {
    for (const s of lines) expect(own(s), s).not.toMatch(/sales|\bsold\b|\bsell|revenue|\bunits\b|best seller/i);
  });

  it("never says today, 30-day, Rarely there, a place, On a spike or first seen", () => {
    for (const s of [...lines, SNAPSHOT_RECORD_LINE]) {
      expect(s, s).not.toMatch(/\btoday\b|30-day|Rarely there|\bplaces?\b|On a spike|first seen/i);
      expect(s).not.toMatch(/held a place|holds a place/);
    }
  });

  it("prints RANK_POINTS_LINE under the brand table", () => {
    expect(T.BRAND_TABLE_SUB).toContain(RANK_POINTS_LINE);
  });

  it("puts no arrow in any K figure, glance cell or parts cell", () => {
    for (const s of lines) expect(s).not.toContain("→");
  });

  it("keeps History's and Companies' words out: no durable, transient or residency", () => {
    for (const s of lines) expect(s).not.toMatch(/durable|transient|residency/i);
  });

  it("says two halves or three parts, never two parts", () => {
    expect(lines.some((s) => s.includes("two halves"))).toBe(true);
    expect(lines.some((s) => s.includes("three parts"))).toBe(true);
    for (const s of lines) expect(s).not.toMatch(/two parts/);
  });
});

describe("T14 — the shape guard", () => {
  it("reads only a track payload of schema 1, defaulting what an older one may lack; anything else is null, never a throw", () => {
    const p = salePayload();
    expect(T.readTrackPayload(p)).toEqual(p);
    const fullLedger = { node: "beauty", window: { first: "", last: "", dates: [] }, markets: [], calendar: {}, marketEvents: [], backdrop: {}, owners: [], source: "banked" };
    for (const x of [fullLedger, { ...p, schema: 2 }, {}, { error: "history read failed", kind: "failed" }, null, undefined, "track", 7, [], { view: "track" }]) expect(T.readTrackPayload(x)).toBeNull();
    const thin = T.readTrackPayload({ schema: 1, view: "track", node: "beauty", lanes: [{ market: "US" }, lane(p, "US")] })!;
    expect([thin.marketEvents, thin.splits, thin.held]).toEqual([[], [], []]);
    expect(thin.lanes.map((l) => l.market)).toEqual(["US"]);
    expect(T.TRACK_UNAVAILABLE).toBe("The track record could not be loaded.");
  });
});
