import { describe, expect, it } from "vitest";
import { FLOOR_REASONS, K_BRAND_SHORT, RANK_POINTS_LINE, RANK_SHORT, SLOT_CHANGE_CAVEAT, SNAPSHOT_RECORD_LINE } from "../amazonTerms";
import { NO_TURNOVER } from "../history";
import type { TrackLane, TrackRecordPayload } from "../trackRecord";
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
  for (const l of p.lanes) {
    const g = T.glanceRow(l, p.splits, p.newestRead);
    out.push(g.name, g.to ?? "", ...g.cells, ...g.k);
    out.push(T.laneHeading(l.market, p.nodeLabel), T.laneTurnover(l) ?? "", T.laneSentence(l), T.snapshotHeading(l), T.snapshotSub(l) ?? "", T.recordHeading(l), T.partsHeading(l) ?? "");
    for (const t of T.tiles(l)) out.push(t.value, t.label);
    for (const r of [...l.latest, ...l.record]) out.push(T.titleOf(r), T.latestMeta(r), T.recordMeta(r), T.classLabel(r));
    for (const r of l.spikers) out.push(...Object.values(T.spikerLine(r)));
    for (const r of l.recordTop10Out) out.push(...Object.values(T.outLine(r)));
    out.push(...T.kColumns(l).map((c) => c.head));
    for (const row of T.kRows(l)) out.push(row.label, ...row.cells);
    for (const b of l.k.brands) out.push(...T.brandCells(l, b));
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
    expect(T.LEGEND.spiker).toBe("in the latest top 20, and either occasional or first held a slot within the list's last 7 reads");
    expect(T.LEGEND.kBrand.startsWith(K_BRAND_SHORT)).toBe(true);
    expect(T.LEGEND.kBrand).toContain("Blue marks an owner you can buy; dashed, IPO pending; private owners are grey; no owner is shown where the parent is not established.");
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

  it("prints the five counts, the two lists' headings and their rows", () => {
    const es = lane(p, "ES");
    expect(T.tiles(es)).toEqual([
      { value: "8 / 10", label: "of the latest top 10 are also in the track-record top 10" },
      { value: "8 / 10", label: "of the latest top 10 are stayers" },
      { value: "1", label: "spikers in the latest top 20" },
      { value: "1", label: "of the latest 100 are occasional" },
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
    expect([T.SPIKERS_EMPTY, T.OUT_EMPTY, T.K_EMPTY, T.NO_LANE]).toEqual([
      "No listing in the latest top 20 is a spiker.",
      "Every listing in the track-record top 10 is in the latest top 10.",
      "No K-brand listing held a slot in this list's 30 days.",
      "No list has a lane with 14 reads in its last 30 days and no break in them yet.",
    ]);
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
    expect(T.K_CARD_NOTE).toBe(`Every read counts in the 30 days column. ${T.FLOORS_NOTE}`);
    expect(T.BRAND_TABLE_SUB).toBe(`Rank points: 101 − its rank on each read, 0 when absent. ${RANK_POINTS_LINE} Class: reads with any of the brand's listings in the top 100. Shares are floors (≥).`);
  });

  it("3 Nov: the K card shows the half from 8 Oct beside the 30 days; the glance leaves the half before it empty", () => {
    const q = salePayload("2026-11-03");
    const us = lane(q, "US");
    expect(T.kColumns(us).map((c) => c.head)).toEqual(["from 8 Oct · 27 reads", "30 days · 30 reads"]);
    expect(T.partsHeading(us)).toBe("Read in two halves at the market-wide turnover of 8 Oct");
    const g = T.glanceRow(us, q.splits, q.newestRead);
    expect(g.k[0]).toBe("");
    expect(g.k[1]).toMatch(/^≥/);
    expect(g.k[2]).toMatch(/^≥/);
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
    expect(T.partsHeading(none)).toBeNull();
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
    expect([thin.marketEvents, thin.lists, thin.splits, thin.held]).toEqual([[], [], [], []]);
    expect(thin.lanes.map((l) => l.market)).toEqual(["US"]);
    expect(T.TRACK_UNAVAILABLE).toBe("The track record could not be loaded.");
  });
});
