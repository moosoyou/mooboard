import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ABOUT_THE_DATA, DERIVED_SIGNALS, MARKET_WIDE_TURNOVER_RULE, SHELF_FLOORS_LIMIT, TRACK_RECORD_LEAVES_OUT, TRACK_RECORD_READINGS } from "../aboutData";
import { FLOOR_REASONS, LISTING_DEFINITION, RANK_POINTS_LINE, RANK_SHORT, SLOT_CHANGE_CAVEAT, SLOT_DEFINITION, SNAPSHOT_RECORD_LINE, TRACK_RECORD_LIMIT, snapshotLine } from "../amazonTerms";
import { trackCacheControl } from "../cachePolicy";
import { BREAK_SCOPE } from "../historyText";
import { TRACK_WINDOW_DAYS } from "../trackRecord";
import { GLANCE_COLUMNS, NO_LANE } from "../trackRecordText";

/**
 * Shelf · Track record in the Reference and across the board (T12, T18): the
 * lines the spec's §7 adds, each from its constants; the halves rule stated
 * once; the framing sentences not restated; "track record" naming this view's
 * figures alone; and the two vocabularies of steadiness kept apart.
 */
const ROOT = path.resolve(__dirname, "../../..");
const all = ABOUT_THE_DATA.flatMap((x) => [x.name, x.feeds, x.measures, ...(x.readings ?? []), x.cadence, ...x.limits, ...x.leavesOut]);
const amazon = ABOUT_THE_DATA.find((x) => x.id === "amazon")!;

describe("T18 — the Reference", () => {
  it("names the view where the Amazon entry and Derived signals say what they feed", () => {
    expect(amazon.feeds.startsWith("Shelf — Today, Movement, Track record and History;")).toBe(true);
    expect(DERIVED_SIGNALS.feeds).toContain("Shelf · Track record;");
  });

  it("states the two readings, the limit and the two left-out lines, in the spec's words", () => {
    expect(TRACK_RECORD_READINGS).toEqual([
      "Track record: per list and market, the latest read set beside the 30 calendar days of reads ending on it (a day not read is a gap, never an absence; each lane names the reads its 30 days rest on). " +
        "Presence is the share of those reads on which a listing held a slot in the top 100; top-10 days, the reads on which it ranked 1–10; median rank, over the reads it was present (the mean of the two middle ranks when their number is even). " +
        'Rank points: each read gives a listing 101 − its rank, and 0 when absent; the track record orders listings by their average over the reads, then by presence, then by best rank, and "track record #n" is a listing\'s position in that order. ' +
        // What each K-brand share is a share OF: every listing in the lane, K-brand or not (round 2) — the brand table says it too.
        `A K-brand's share of rank points is its listings' rank points as a share of all listings' rank points in that market's list over the same reads, K-brand or not. ${RANK_POINTS_LINE} ` +
        "Stayer: present on 80% or more of the reads; regular, 40% to under 80%; occasional, under 40%; a K-brand's class counts the reads with any of its listings in the top 100. " +
        // The newness test counts a lane's reads (one market on one list), never the list's across its markets.
        "Spiker: in the latest top 20 and either occasional or first held a slot within the lane's last 7 reads (that test only where the lane has at least 21 reads banked). " +
        "The share of top-10 slots held by K-brands is K-brand top-10 slot-days as a share of all top-10 slot-days over the reads counted, untitled ones included. " +
        "Listings are counted as the Amazon entry defines them; an ASIN repeated on one read counts once, at its best rank.",
      // "Consistently", as SLOT_DEFINITION says it; one market's list (a lane), not a list across its markets.
      "Three measures of how consistently listings hold a slot, kept apart by name: stayer, regular and occasional (Track record) count the last 30 days of reads of one market's list, every listing alike; " +
        // Each clause names how it treats a day credited to another owner: History counts it as absent, Companies leaves it out.
        // "Up to" 180 days: the bank began on 26 Jul, so History's window holds fewer days of reads for now.
        "durable (≥ 75% and on the latest read) and transient (≤ 25%) count a company's credited listings, over a window of up to 180 days of reads in History, where days credited to another owner count as absent, and over the last 30 days in Companies, where they are left out. " +
        "A listing can be durable in History and not a stayer in the Track record.",
    ]);
    for (const r of TRACK_RECORD_READINGS) expect(DERIVED_SIGNALS.readings).toContain(r);
    expect(TRACK_RECORD_LIMIT).toBe("In the track record, a listing that keeps its slot has held Amazon's rank against the others on that store, read once a day; the rank gives no amount.");
    expect(DERIVED_SIGNALS.limits).toContain(TRACK_RECORD_LIMIT);
    expect(TRACK_RECORD_LEAVES_OUT).toEqual([
      // No second, undated wording of why Japan is read least: that is the Amazon entry's one dated limit.
      "Track record: a lane (one market on one list) is not shown when its 30 days hold fewer than 14 reads, when its latest read is 3 or more days behind the board's newest read, or when its 30 days include a reshuffle or a gap across which more than 25% of the list changed in one or two markets alone, or in Japan (the reads cannot vouch for continuity, as in History and Companies); a list with no lane shown is not offered.",
      "Track record: a K-brand figure is shown for one half only where that half has at least 4 reads, and halves are set beside the figure for all 30 days only where the columns set side by side differ in mean untitled slots a read (in the top 10 for the share of top-10 slots, in the top 100 otherwise) by less than 2.5; otherwise that row shows the figure for all 30 days alone, which counts every read. " +
        "A market's list split at other dates than the rest of the glance shows its halves in its own K-brand card only.",
    ]);
    for (const l of TRACK_RECORD_LEAVES_OUT) expect(DERIVED_SIGNALS.leavesOut).toContain(l);
    expect(TRACK_RECORD_LEAVES_OUT.join(" ")).not.toMatch(/automated-access|most days/);
    // The break that holds a lane is scoped in the Amazon entry's own words, one phrase in the Reference's two lines and the
    // view's empty sentence: a turnover shared by enough Western markets is a market-wide turnover, labelled, not a break.
    expect(BREAK_SCOPE).toBe("in one or two markets alone, or in Japan");
    expect(amazon.leavesOut.some((l) => l.includes(`turned over since a market's read before, ${BREAK_SCOPE} (a reshuffled list, or days not read in between)`))).toBe(true);
    expect(TRACK_RECORD_LEAVES_OUT[0]).toContain(`of the list changed ${BREAK_SCOPE} (`);
    expect(NO_LANE).toContain(`of the list changed ${BREAK_SCOPE}.`);
  });

  it("names the Track record's window in the framing constants as the fold sets it (amazonTerms writes it by hand: no import cycle)", () => {
    // If TRACK_WINDOW_DAYS changed, the lede, Today's snapshot line and the Reference's slot definition would still say 30.
    for (const s of [SNAPSHOT_RECORD_LINE, SLOT_DEFINITION, snapshotLine("07:00 KST")]) expect(s).toContain(`last ${TRACK_WINDOW_DAYS} days of reads`);
  });

  it("says how long the Track record's answer is cached, as trackCacheControl sets it, and that the view prints its dates", () => {
    expect(amazon.cadence).toContain(
      "Shelf\u00a0·\u00a0Track record's answer is cached for up to 6 hours at a time (at least 15 minutes), so a new morning's reads show from about 07:30 KST, and a copy up to a day older may be shown while it refreshes; the view prints the dates its figures rest on.",
    );
    // 07:30 KST is 22:30 UTC; 15 minutes and 6 hours are its floor and cap; a day of stale-while-revalidate.
    expect(trackCacheControl(Date.parse("2026-10-22T22:29:00Z"))).toBe("public, s-maxage=900, stale-while-revalidate=86400");
    expect(trackCacheControl(Date.parse("2026-10-22T22:31:00Z"))).toBe("public, s-maxage=21600, stale-while-revalidate=86400");
    expect(trackCacheControl(Date.parse("2026-10-22T18:00:00Z"))).toBe("public, s-maxage=16200, stale-while-revalidate=86400");
  });

  it("builds every figure in those lines from its constant — no threshold written by hand", () => {
    const src = fs.readFileSync(path.join(ROOT, "lib/kbeauty/aboutData.ts"), "utf8");
    const block = src.slice(src.indexOf("export const TRACK_RECORD_READINGS"), src.indexOf("/**\n * Release 2's \"Derived signals\" entry"));
    const literal = block.replace(/\$\{[^}]*\}/g, "{}");
    expect(literal).not.toMatch(/\b(?:14|3|25|4|2\.5|80|40|7|21|30|75|180|101)\b/);
    const rule = MARKET_WIDE_TURNOVER_RULE[1];
    const at = src.indexOf("The Track record does so");
    expect(src.slice(at, src.indexOf("under the lane's label", at))).toContain("${TRACK_WINDOW_DAYS} days");
    expect(rule).toContain(
      "The Track record does so for its K-brand figures (in two halves at one turnover, and one more part for each further turnover), and every read still counts in its K-brand figure for all 30 days; its classes, spikers, overlap and order are not split: they are read across the turnover, under the lane's label.",
    );
  });

  it("states the halves rule once — inside MARKET_WIDE_TURNOVER_RULE — and restates no framing sentence", () => {
    expect(all.filter((t) => t.includes("read in two halves"))).toEqual([MARKET_WIDE_TURNOVER_RULE[1]]);
    expect(all.filter((t) => t.includes("The Track record does so"))).toEqual([MARKET_WIDE_TURNOVER_RULE[1]]);
    expect(MARKET_WIDE_TURNOVER_RULE[1].split("market-wide").length - 1).toBe(0);
    for (const added of [...TRACK_RECORD_READINGS, ...TRACK_RECORD_LEAVES_OUT, TRACK_RECORD_LIMIT, SHELF_FLOORS_LIMIT])
      for (const c of [FLOOR_REASONS, SLOT_CHANGE_CAVEAT, RANK_SHORT, LISTING_DEFINITION]) expect(added).not.toContain(c);
    // RANK_POINTS_LINE: under the brand table, and once in the Reference.
    expect(all.filter((t) => t.includes(RANK_POINTS_LINE))).toHaveLength(1);
  });

  it("says which shelf figures are floors: K-brand and owner counts and the Track record's K-brand shares, never its listing counts", () => {
    // The one floor line in Derived signals, which the Track record's "How this is counted →" opens.
    expect(DERIVED_SIGNALS.limits.filter((t) => t.includes("floors, marked ≥"))).toEqual([SHELF_FLOORS_LIMIT]);
    // Untitled slots are left out of the K-brand count only: the share of top-10 slots counts them in its denominator (the readings).
    expect(SHELF_FLOORS_LIMIT).toContain("are never counted as K-brands;");
    // The listings and slots that are floors are K-brand ones: "K-brands and their owners, listings and slots" could be read
    // as every count of listings, which the line's second sentence then takes back.
    expect(SHELF_FLOORS_LIMIT.startsWith("Shelf counts of K-brands, of their owners and of K-brand listings and slots are always floors, marked ≥,")).toBe(true);
    expect(TRACK_RECORD_READINGS[0]).toContain("all top-10 slot-days over the reads counted, untitled ones included");
    // Every count of listings the glance prints after Reads is named as exact, in the glance's own words.
    for (const c of GLANCE_COLUMNS.slice(2)) expect(SHELF_FLOORS_LIMIT).toContain(c.head.toLowerCase());
    expect(SHELF_FLOORS_LIMIT).toContain("count every listing, untitled included, and are not floors.");
  });

  it("points the slot definition and Today's snapshot line at the Track record, in its own figures", () => {
    // Named by what the view prints (its lede: how often each listing held a slot, and how high), not "presence" or "top-10
    // days", which the view never prints and only the Reference's reading names.
    expect(SLOT_DEFINITION).toContain("how consistently a listing holds a slot over many reads (in Shelf\u00a0·\u00a0Track record, how often it held one over the last 30 days of reads, and how high) is its track record");
    expect(snapshotLine("07:00 KST")).toContain("(how often each listing held a slot over the last 30 days of reads, and how high) is in Shelf\u00a0·\u00a0Track record.");
    expect(SNAPSHOT_RECORD_LINE).toContain("how often each listing held a slot in the top 100, and how high");
    for (const s of [SLOT_DEFINITION, snapshotLine("07:00 KST")]) expect(s).not.toMatch(/presence|top-10 days/);
    // "Held a slot" is the one phrase, in the Listing definition the readings point to as well.
    for (const s of [SLOT_DEFINITION, SNAPSHOT_RECORD_LINE, snapshotLine("07:00 KST"), LISTING_DEFINITION]) expect(s).not.toMatch(/\bplaces?\b/);
    expect(LISTING_DEFINITION).toContain("a product that held a slot before under another ASIN");
  });
});

/* ── Across the board's source ────────────────────────────────────────── */

const files = (dir: string, ext: RegExp): string[] =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" || e.name === "fixtures" ? [] : files(rel, ext);
    return ext.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : [];
  });
/** A file's string literals, comments stripped first and `${…}` interpolations blanked. */
function literals(rel: string): string[] {
  const code = fs
    .readFileSync(path.join(ROOT, rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split("\n")
    .map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
  return [...code.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g)].map((m) => m[0].replace(/\$\{[^}]*\}/g, "{}"));
}
const SOURCES = [...files("lib/kbeauty", /\.ts$/), ...files("components/kbeauty", /\.tsx$/)];

describe("T12 — one name per concept across the board", () => {
  it("says \"track record\" only in the Track record's own copy and the lines that point to it", () => {
    const where = SOURCES.filter((f) => literals(f).some((s) => /track[- ]record/i.test(s))).sort();
    const allowed = [
      "lib/kbeauty/aboutData.ts", // the Reference lines (§7)
      "lib/kbeauty/amazonTerms.ts", // SLOT_DEFINITION, SNAPSHOT_RECORD_LINE, TRACK_RECORD_LIMIT, snapshotLine, SHELF_TRACK_RECORD
      "lib/kbeauty/boardTabs.ts", // the view's label and title
      "lib/kbeauty/routeState.ts", // its address
      "lib/kbeauty/trackRecordText.ts", // the view's copy
      "lib/kbeauty/useTrackRecord.ts", // its request's error message
      "components/kbeauty/ShelfTrackRecord.tsx", // the view
      "lib/kbeauty/badgeReport.ts", // the badge pilot's private report: "Track record #n" is the view's own rank (never on the board)
    ];
    expect(where.length).toBeGreaterThan(4);
    for (const f of where) expect(allowed, f).toContain(f);
    const amazonLines = all.filter((t) => /track record/i.test(t));
    for (const t of amazonLines)
      expect(
        [amazon.feeds, amazon.cadence, SLOT_DEFINITION, MARKET_WIDE_TURNOVER_RULE[1], DERIVED_SIGNALS.feeds, TRACK_RECORD_LIMIT, SHELF_FLOORS_LIMIT, ...TRACK_RECORD_READINGS, ...TRACK_RECORD_LEAVES_OUT].includes(t),
        t,
      ).toBe(true);
  });

  it("keeps stayer, regular, occasional and presence out of History's and Companies' copy", () => {
    const historyAndCompanies = [
      "lib/kbeauty/historyText.ts",
      "lib/kbeauty/signalsText.ts",
      "lib/kbeauty/companiesView.ts",
      "lib/kbeauty/companyShelf.ts",
      "lib/kbeauty/shelfConcentration.ts",
      "components/kbeauty/ShelfHistoryPanel.tsx",
      "components/kbeauty/ShelfConcentration.tsx",
      "components/kbeauty/CompanyShelf.tsx",
      "components/kbeauty/CompaniesPanel.tsx",
    ];
    for (const f of historyAndCompanies) for (const s of literals(f)) expect(s, f).not.toMatch(/\b(?:stayers?|regulars?|occasional|presence)\b/i);
  });
});
