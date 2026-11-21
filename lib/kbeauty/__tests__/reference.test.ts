import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ImportMethod, keepMonthYear } from "@/components/kbeauty/ImportSharePanel";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { KBEAUTY_COMPANIES } from "../universe";
import { buildIndex } from "../bridge";
import {
  byTier,
  companySources,
  focusWrap,
  foldSearch,
  INITIAL_REFERENCE,
  mapGroups,
  mapTotals,
  matchesFilter,
  ownedCompanies,
  ownerChain,
  referenceReducer,
  reviewPast,
  searchMap,
  targetForBrand,
  targetForCompany,
  TIER_ORDER,
  universeIndex,
  type ReferenceAction,
  type ReferenceState,
} from "../reference";
import { ABOUT_THE_DATA, HISTORY_LINK_CLASSES, MARKET_WIDE_TURNOVER_RULE, TURNOVER_8_OCT_FINDING, SHELF_HISTORY_WINDOW_DAYS, SHELF_LANES, US_RELATED_PARTY, auHistorySentence, auWithheldSentence, relatedPartySentence } from "../aboutData";
import { LINK_NOTE } from "../companyHistoryFold";
import { COMPANY_SHELF_NODES, nodeShortLabel } from "../companyShelf";
import { formatPctUnits } from "../tradeFormat";
import { COMPANY_HISTORIES } from "../companyHistory";
import { QUARTER_LIMIT, QUARTER_METHOD_NOTE, SMALL_LINE_KRW_MN_PER_MONTH } from "../companyRules";
import { COMPANIES_METHOD } from "../companyFold";
import { FX_HISTORY_FROM } from "../fx";
import { COMPANY_DRIVERS, driverById } from "../companyDrivers";
import { FX_SYMBOL, MIN_CLOSES_PER_MONTH, SPIKE_GUARD } from "../fx";
import { CUSTOMS_BANK_FROM, EARLIEST_HELD_NOTE, EXPORT_GUARDRAILS, RELEASE_CADENCE, REVISION_LEGEND, REVISION_RULE, REVISION_SCOPE } from "../trade";
import { CYCLE_REREAD_MONTHS } from "../tradeCycle";
import { BASES, LONG_RUN_FROM } from "../tradeCodes";
import { exportsViews } from "../boardTabs";
import { HISTORY_WINDOW_DAYS } from "../shelfStore.supabase";
import { keepTogether } from "../keepTogether";
import { addMonths, monthLabel } from "../tradePeriods";
import { IMPORTS_CACHE_CONTROL, SHELF_CACHE_CONTROL, equityIndexCacheControl } from "../cachePolicy";
import { ABS_TOTAL_BAND, AU_QUARTERS_CHECKED, AU_QUARTERS_OUTSIDE, AU_QUARTERS_OUTSIDE_RATIO, AU_QUARTERS_SHIPPED, AU_TABLE92_CHECKED_THROUGH, AU_THRESHOLD, AU_THRESHOLD_BEFORE, AU_TOTAL_CHECK, AU_WITHHELD_ITEM, CENSUS_NOTICE, FELL_MAX, FELL_MIN_PP, IMPORT_AMAZON_STORES, IMPORT_FIRST_MONTH, IMPORT_SCOPE_EXCLUDES, IMPORT_WITHHELD_MONTHS, NFDH_ATTRIBUTION, UNIT_VALUE_LIMIT, UNIT_VALUE_NOT_PRICE, US_KG_FROM, US_UNIT_VALUE_SHIFT, WEIGHT_ROW_LABEL, fellReadsAs } from "../importRules";
import { IMPORT_MARKETS, buildImportPayload, buildMarketView, firstWholeYear, marketDecl, type ImportObs, type ImportQtrObs } from "../importShare";
import { gainedOnYearBefore } from "../importChart";
import { AMAZON_ROWS_NOTE, AMAZON_ROW_LABEL } from "../importShelf";
import { censusFixtureRows, censusHs10FixtureName, estatFixtureName, importFixtureRows, nfdhFixtureQuarters, readImportFixture } from "../fixtures/importFixture";
import { SHELF_STALE_DAYS, SHELF_WINDOW_DAYS } from "../overview";
import { WINDOW_OK_DAYS } from "../history";
import { KRX_CLOSED_BY_KST_MINUTES } from "../equityIndex";
import { MIN_HISTORY_DAYS } from "../historyNodes";
import { TURNOVER_HORIZON_DAYS } from "../history";
import type { Company } from "../types";

const TODAY = "2026-10-02";
const ROOT = path.resolve(__dirname, "../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
/** Korea's share's Method as the page renders it (ImportMethod), as text: tags out, entities read, whitespace collapsed. */
const methodText = (p: { weighed: boolean; usWeighed: boolean; au: boolean }) =>
  renderToStaticMarkup(createElement(ImportMethod, p))
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const groups = mapGroups(KBEAUTY_COMPANIES, TODAY);
const idx = universeIndex(KBEAUTY_COMPANIES);
const company = (id: string) => KBEAUTY_COMPANIES.find((c) => c.id === id)!;
const run = (actions: ReferenceAction[], from: ReferenceState = INITIAL_REFERENCE) => actions.reduce(referenceReducer, from);

/* ── the map ─────────────────────────────────────────────────────────── */

describe("the map the drawer searches", () => {
  /** Pinned at the November review (2026-11-21); update with the map. MEDITHERAPY and Dr.Melaxin moved out of
   *  the unresolved bucket into two named private companies, so companies and private names grow by two while the
   *  brand count stands. */
  it("is the whole universe: 70 companies and 136 current brands, 34 listed", () => {
    expect(mapTotals(groups)).toEqual({ companies: 70, brands: 136, listed: 34, privateNamed: 35 });
  });

  it("counts each filter chip with the same predicate that filters the list", () => {
    const t = mapTotals(groups);
    expect(groups.filter((g) => matchesFilter(g, "listed"))).toHaveLength(t.listed);
    expect(groups.filter((g) => matchesFilter(g, "private"))).toHaveLength(t.privateNamed);
    expect(searchMap(groups, "", "private")).toHaveLength(t.privateNamed);
  });

  it("keeps the synthetic unresolved bucket out of Private and in Needs verify", () => {
    const bucket = groups.find((g) => g.company.confidence === "unresolved")!;
    expect(bucket).toBeDefined();
    expect(matchesFilter(bucket, "private")).toBe(false);
    expect(matchesFilter(bucket, "unverified")).toBe(true);
  });

  it("returns every company on an empty search — scrolled, never cut", () => {
    expect(searchMap(groups, "", "all")).toHaveLength(70);
    expect(searchMap(groups, "   ", "all")).toHaveLength(70);
  });
});

describe("searching the map", () => {
  const ids = (q: string, f: Parameters<typeof searchMap>[2] = "all") => searchMap(groups, q, f).map((h) => h.company.id);

  it("finds an owner by a brand's English, Korean or Japanese name, and says which brand matched", () => {
    for (const q of ["cosrx", "COSRX", "코스알엑스"]) {
      const hits = searchMap(groups, q, "all");
      expect(hits.map((h) => h.company.id), q).toEqual(["amorepacific"]);
      expect(hits[0].matchedBrands, q).toEqual(["COSRX"]);
    }
    expect(ids("ダルバ")).toEqual(["dalba-global"]);
  });

  it("finds a company by its name, Korean name or ticker", () => {
    expect(ids("goodai")).toContain("goodai-global");
    expect(ids("090430")).toEqual(["amorepacific"]);
    expect(ids(company("amorepacific").nameKo)).toContain("amorepacific");
  });

  it("folds punctuation, spacing and diacritics, so the ways people type a name all meet", () => {
    expect(ids("rom&nd")).toEqual(["ifamily-sc"]);
    expect(ids("romnd")).toEqual(["ifamily-sc"]);
    expect(ids("Mise en scene")).toEqual(["amorepacific"]);
    expect(ids("mise-en-scène")).toEqual(["amorepacific"]);
    expect(foldSearch("Dr. Jart+")).toBe("drjart");
    // The recomposition matters: NFD alone would turn Hangul into jamo.
    expect(foldSearch("코스알엑스")).toBe("코스알엑스");
  });

  it("applies the filter on top of the query, and finds nothing for nonsense", () => {
    expect(ids("cosrx", "private")).toEqual([]);
    expect(ids("cosrx", "listed")).toEqual(["amorepacific"]);
    expect(ids("zzzz-no-such-brand")).toEqual([]);
  });

  it("groups by tier in declared order, biggest portfolios first", () => {
    const tiers = byTier(searchMap(groups, "", "all"));
    expect(tiers.map(([t]) => t)).toEqual(TIER_ORDER.filter((t) => tiers.some(([x]) => x === t)));
    for (const [, list] of tiers)
      for (let i = 1; i < list.length; i++) expect(list[i - 1].brands.length).toBeGreaterThanOrEqual(list[i].brands.length);
  });
});

/* ── a profile ───────────────────────────────────────────────────────── */

describe("a company's profile", () => {
  it("walks the owner chain to the top, nearest parent first", () => {
    expect(ownerChain(company("craver"), KBEAUTY_COMPANIES).map((s) => s.company.id)).toEqual(["goodai-global"]);
    expect(ownerChain(company("amorepacific"), KBEAUTY_COMPANIES).map((s) => s.company.id)).toEqual(["amorepacific-holdings"]);
    // The link carries the economics, not only the name.
    expect(ownerChain(company("craver"), KBEAUTY_COMPANIES)[0].link.lookThroughPct).toBe(44.8);
    expect(ownerChain(company("amorepacific-holdings"), KBEAUTY_COMPANIES)).toEqual([]);
  });

  it("survives a cycle and a dangling parent", () => {
    const a = { id: "a", parent: { companyId: "b", consolidated: true, confidence: "verified" } } as Company;
    const b = { id: "b", parent: { companyId: "a", consolidated: true, confidence: "verified" } } as Company;
    const c = { id: "c", parent: { companyId: "nowhere", consolidated: true, confidence: "verified" } } as Company;
    expect(ownerChain(a, [a, b]).map((s) => s.company.id)).toEqual(["b"]);
    expect(ownerChain(c, [c])).toEqual([]);
  });

  it("lists what a company owns in the map", () => {
    expect(ownedCompanies("goodai-global", KBEAUTY_COMPANIES).map((c) => c.id).sort()).toEqual(["craver", "house-of-hur-korea"]);
  });

  it("names whose document each source is and which facts rest on it, once per document", () => {
    const s = companySources(company("amorepacific"), KBEAUTY_COMPANIES);
    expect(s.length).toBeGreaterThan(0);
    expect(new Set(s.map((x) => x.href)).size).toBe(s.length);
    expect(s[0].label).toBe("dart.fss.or.kr");
    expect(s[0].supports).toContain("company record");
  });

  it("downgrades a record past its review date, as the map does", () => {
    const c = { ...company("amorepacific"), reviewBy: "2026-09-30" };
    expect(reviewPast(c, TODAY)).toBe(true);
    expect(reviewPast({ ...c, reviewBy: "2026-12-31" }, TODAY)).toBe(false);
    expect(reviewPast({ ...c, reviewBy: undefined }, TODAY)).toBe(false);
  });
});

/* ── opening the drawer ──────────────────────────────────────────────── */

describe("the ways the drawer opens", () => {
  it("starts closed, set to the map", () => {
    expect(INITIAL_REFERENCE.open).toBe(false);
    expect(INITIAL_REFERENCE.section).toBe("search");
  });

  it("from the header button: opens on the map when nothing is picked", () => {
    const s = run([{ type: "open" }]);
    expect(s.open).toBe(true);
    expect(s.section).toBe("search");
  });

  it("from a company name: opens that company's profile", () => {
    const s = run([{ type: "open_target", target: targetForCompany("amorepacific", KBEAUTY_COMPANIES) }]);
    expect(s).toMatchObject({ open: true, section: "profile", companyId: "amorepacific", brand: null });
  });

  it("from a brand name: opens the OWNER's profile with the brand highlighted, whatever spelling was clicked", () => {
    for (const name of ["COSRX", "cosrx", "코스알엑스"]) {
      const s = run([{ type: "open_target", target: targetForBrand(name, [TODAY], idx) }]);
      expect(s, name).toMatchObject({ open: true, section: "profile", companyId: "amorepacific", brand: "COSRX" });
    }
    // A private brand opens its private owner, not a read-through ticker.
    expect(targetForBrand("SKIN1004", [TODAY], idx)).toEqual({ section: "profile", companyId: "craver", brand: "SKIN1004" });
  });

  it("from a brand whose ownership era has ended: falls back to the date the row was read on", () => {
    // No brand on the live map has a fully ended era (COSRX and The Creme
    // Shop changed stake, not owner), so the case is built: a brand sold out
    // of the map on 2025-01-01, clicked on a row read in 2024.
    const sold = {
      id: "seller",
      nameKo: "셀러",
      nameEn: "Seller Co",
      listed: false,
      tier: "brand_owner",
      confidence: "verified",
      brands: [{ brand: "Soldbrand", from: "2020-01-01", to: "2025-01-01", confidence: "verified" }],
    } as Company;
    const local = buildIndex([sold]);
    expect(targetForBrand("Soldbrand", [TODAY], local)).toEqual({ section: "search", query: "Soldbrand" });
    expect(targetForBrand("Soldbrand", [TODAY, "2024-06-01"], local)).toEqual({ section: "profile", companyId: "seller", brand: "Soldbrand" });
  });

  it("from a name the map does not carry: opens the search on that name, which then says no match", () => {
    const s = run([{ type: "filter", filter: "listed" }, { type: "open_target", target: targetForBrand("Maybelline", [TODAY], idx) }]);
    expect(s).toMatchObject({ open: true, section: "search", query: "Maybelline", filter: "all" });
    expect(searchMap(groups, s.query, s.filter)).toEqual([]);
    expect(targetForCompany("no-such-co", KBEAUTY_COMPANIES)).toEqual({ section: "search", query: "no-such-co" });
  });

  it("from a row in the search list: shows that profile without closing", () => {
    const s = run([{ type: "open" }, { type: "query", query: "goodai" }, { type: "show_company", companyId: "goodai-global" }]);
    expect(s).toMatchObject({ open: true, section: "profile", companyId: "goodai-global", query: "goodai" });
  });

  it("from 'How this is counted →': About the data, at its entry; a plain section change forgets the entry", () => {
    const s = run([{ type: "open_about", entry: "history" }]);
    expect(s).toMatchObject({ open: true, section: "about", aboutEntry: "history" });
    expect(referenceReducer(s, { type: "section", section: "about" }).aboutEntry).toBeNull();
    expect(INITIAL_REFERENCE.aboutEntry).toBeNull();
  });

  it("from the 10-year card's '+N more in Reference': the profile AT its break list; any other way in forgets the anchor", () => {
    const s = run([{ type: "open_target", target: targetForCompany("lg-hnh", KBEAUTY_COMPANIES, "breaks") }]);
    expect(s).toMatchObject({ open: true, section: "profile", companyId: "lg-hnh", anchor: "breaks" });
    expect(INITIAL_REFERENCE.anchor).toBeNull();
    // A plain name opens the profile at its top; so do a row in the search list and a section button.
    expect(referenceReducer(s, { type: "open_target", target: targetForCompany("lg-hnh", KBEAUTY_COMPANIES) }).anchor).toBeNull();
    expect(referenceReducer(s, { type: "show_company", companyId: "cosmax" }).anchor).toBeNull();
    expect(referenceReducer(s, { type: "section", section: "profile" }).anchor).toBeNull();
    expect(referenceReducer(s, { type: "open_about", entry: "history" }).anchor).toBeNull();
    // A name the map does not carry still searches for it.
    expect(targetForCompany("no-such-co", KBEAUTY_COMPANIES, "breaks")).toEqual({ section: "search", query: "no-such-co" });
  });

  it("forgets the anchor on close: the header's Reference reopens the profile at its top, not at the break list", () => {
    // Live at 1024: '+N more', scroll back to the top, close, reopen from the header — the drawer jumped back to the breaks.
    const at = run([{ type: "open_target", target: targetForCompany("lg-hnh", KBEAUTY_COMPANIES, "breaks") }]);
    const closed = referenceReducer(at, { type: "close" });
    expect(closed).toMatchObject({ open: false, section: "profile", companyId: "lg-hnh", anchor: null });
    expect(referenceReducer(closed, { type: "open" })).toEqual({ ...at, anchor: null });
    // The link itself still lands on the breaks, every time it is used.
    expect(referenceReducer(closed, { type: "open_target", target: targetForCompany("lg-hnh", KBEAUTY_COMPANIES, "breaks") }).anchor).toBe("breaks");
  });

  it("closes without forgetting, so the header button returns the reader to where they were", () => {
    const opened = run([{ type: "open_target", target: targetForCompany("craver", KBEAUTY_COMPANIES) }, { type: "section", section: "about" }]);
    const closed = referenceReducer(opened, { type: "close" });
    expect(closed.open).toBe(false);
    expect(referenceReducer(closed, { type: "open" })).toEqual({ ...opened, open: true });
  });
});

describe("the drawer's focus trap", () => {
  it("wraps Tab at the last element and Shift+Tab at the first", () => {
    expect(focusWrap(4, 5, false)).toBe(0);
    expect(focusWrap(0, 5, true)).toBe(4);
  });

  it("lets the browser move focus anywhere in between", () => {
    expect(focusWrap(2, 5, false)).toBeNull();
    expect(focusWrap(2, 5, true)).toBeNull();
    expect(focusWrap(4, 5, true)).toBeNull();
  });

  it("pulls focus back in from outside the dialog", () => {
    expect(focusWrap(-1, 5, false)).toBe(0);
    expect(focusWrap(-1, 5, true)).toBe(4);
    expect(focusWrap(-1, 0, false)).toBeNull();
  });
});

/**
 * The drawer and the name links have no DOM harness (the suite runs in node),
 * so the accessibility contract and the open paths are guarded in the source.
 */
describe("the drawer's wiring", () => {
  const drawer = read("components/kbeauty/ReferenceDrawer.tsx");
  const links = read("components/kbeauty/ReferenceLinks.tsx");

  it("is a modal dialog: labelled, Escape closes, Tab is trapped, focus returns to the opener", () => {
    expect(drawer).toMatch(/role="dialog"/);
    expect(drawer).toMatch(/aria-modal="true"/);
    expect(drawer).toMatch(/aria-labelledby=\{titleId\}/);
    expect(drawer).toMatch(/e\.key === "Escape"[\s\S]{0,120}dispatch\(\{ type: "close" \}\)/);
    expect(drawer).toMatch(/focusWrap\(i, els\.length, e\.shiftKey\)/);
    expect(drawer).toMatch(/opener\.focus\(\)/);
    expect(drawer).toMatch(/aria-label="Close Reference"/);
  });

  it("is a full-screen sheet on a phone and a side panel from sm up", () => {
    expect(drawer).toMatch(/fixed inset-0/);
    expect(drawer).toMatch(/h-full w-full[^"]*sm:max-w-xl/);
  });

  it("has the three sections", () => {
    expect(drawer).toMatch(/<Profile /);
    expect(drawer).toMatch(/<Search /);
    expect(drawer).toMatch(/<About /);
  });

  it("gives the four 10-year companies a Long-run disclosure on their profile, and opens About at an entry", () => {
    expect(drawer).toMatch(/isHistoryCompany\(c\.id\) && \(\s*<LongRunDisclosure companyId=\{c\.id\}/);
    // "+N more in Reference" lands on the break list it promises, not the top of the profile.
    expect(drawer).toMatch(/anchor=\{state\.anchor === "breaks" \? "breaks" : null\}/);
    expect(drawer).toMatch(/state\.section === "profile" && state\.anchor/);
    expect(drawer).toMatch(/data-reference-body/);
    expect(read("components/kbeauty/CompanyHistoryView.tsx")).toMatch(/api\.openCompany\(f\.companyId, "breaks"\)/);
    expect(drawer).toMatch(/id=\{`about-\$\{s\.id\}`\}/);
    expect(drawer).toMatch(/state\.section === "about" && state\.aboutEntry \? body\.querySelector<HTMLElement>\(`#about-\$\{state\.aboutEntry\}`\)/);
    const lr = read("components/kbeauty/LongRunDisclosure.tsx");
    // The same lazily fetched payload as the card (one query key), and a link back to the card that closes the drawer.
    expect(lr).toMatch(/useCompanyHistory\(companyId\)/);
    expect(lr).toMatch(/<div id=\{PROFILE_ANCHOR_ID\.breaks\} ref=\{breaksRef\}[^>]*>\s*<p className="font-semibold text-text">Declared breaks, in date order<\/p>/);
    expect(lr).toMatch(/if \(anchor === "breaks" && breaksRef\.current\) scrollBodyTo\(breaksRef\.current\)/);
    expect(lr).toMatch(/link\.onClick\(e\);\s*if \(e\.defaultPrevented\) onLeave\(\);/);
  });

  it("opens from a name — or a section's \"How this is counted\" link, or the words \"market-wide turnover\" — with a real button that does not also fire the row's click", () => {
    expect(links.match(/<button\s+type="button"/g)).toHaveLength(4);
    expect(links.match(/e\.stopPropagation\(\);\s*api\.open(Company|Brand|About)\(/g)).toHaveLength(4);
    expect(links).toMatch(/text\.split\(\/\(market-wide turnovers\?\)\/\)[\s\S]*api\.openAbout\("amazon"\)/);
  });

  it("prints every turnover label through TurnoverTerm, so its words open the rule wherever they are read", () => {
    for (const f of ["OverviewPanel.tsx", "CompanyShelf.tsx", "ShelfConcentration.tsx", "ShelfHistoryPanel.tsx", "ShelfPanel.tsx", "RankArrows.tsx"]) {
      const src = read(`components/kbeauty/${f}`);
      expect(src, f).toMatch(/<TurnoverTerm text=\{/);
      // Printed bare as a child (not a prop, not inside a tooltip's template): none.
      expect(src, f).not.toMatch(/(?<![$=])\{(turnover|ownTurnover|t)\}/);
    }
  });

  it("links every Release 2 section to its definitions in About the data", () => {
    for (const f of ["ExportsBreadth.tsx", "ExportsUnitValue.tsx", "ShelfConcentration.tsx", "CompanyShelf.tsx", "CompanyConcentration.tsx"]) {
      expect(read(`components/kbeauty/${f}`), f).toMatch(/<AboutLink entry="signals"/);
    }
  });

  it("is reachable from company and brand names on every shelf view and the lede", () => {
    for (const f of ["ShelfPanel.tsx", "ShelfGallery.tsx", "RankArrows.tsx", "ShelfHistoryPanel.tsx", "Silicon2Billboard.tsx", "UniverseRows.tsx"]) {
      const s = read(`components/kbeauty/${f}`);
      expect(s, f).toMatch(/from "\.\/ReferenceLinks"/);
      expect(s, f).toMatch(/<(CompanyName|BrandName|BrandList)\b/);
    }
  });

  it("keeps tickers on the price chart: a ticker never opens the drawer", () => {
    for (const f of ["ShelfGallery.tsx", "RankArrows.tsx", "Silicon2Billboard.tsx"]) {
      const s = read(`components/kbeauty/${f}`);
      expect(s, f).toMatch(/onSelect\(ticker\)|onSelect\(c\.ticker!\)/);
    }
  });
});

/* ── About the data ──────────────────────────────────────────────────── */

describe("About the data", () => {
  it("has one entry per source, then the readings derived from them, each with what it measures, its cadence and lag, and its limits", () => {
    expect(ABOUT_THE_DATA.map((s) => s.id)).toEqual(["amazon", "customs", "imports", "silicon2", "yahoo", "filings", "revenue", "history", "signals"]);
    for (const s of ABOUT_THE_DATA) {
      expect(s.measures.length, s.id).toBeGreaterThan(40);
      expect(s.cadence.length, s.id).toBeGreaterThan(40);
      expect(s.limits.length, s.id).toBeGreaterThan(0);
    }
  });

  /** Each fact the text states and the code decides, pinned to the code. */
  it("states the shelf's ladders, schedule, cache and window as the code has them", () => {
    const amazon = ABOUT_THE_DATA.find((s) => s.id === "amazon")!;
    expect(SHELF_LANES).toBe(13);
    expect(amazon.measures).toContain("3 lists, read in 13 lanes (a lane is one market on one list)");
    expect(amazon.measures).toContain("Makeup in Japan only");
    // Markets named one way through the entry, as its finding names them: never a bare code as a noun.
    expect(amazon.measures).toContain("Beauty and Facial skin care in the US, the UK, Germany, France, Spain and Japan; Makeup in Japan only.");
    const crons = JSON.parse(read("vercel.json")).crons as { path: string; schedule: string }[];
    // 22:00 UTC = 07:00 KST.
    expect(crons.find((c) => c.path === "/api/cron/kbeauty-shelf")?.schedule).toBe("0 22 * * *");
    expect(amazon.cadence).toContain("07:00 KST");
    expect(SHELF_CACHE_CONTROL).toContain("s-maxage=900");
    expect(amazon.cadence).toContain("15 minutes");
    // A stale copy can be served while it revalidates; the text says how old.
    expect(SHELF_CACHE_CONTROL).toContain("stale-while-revalidate=3600");
    expect(amazon.cadence).toContain("a copy up to an hour older may be shown while it refreshes");
    expect(SHELF_HISTORY_WINDOW_DAYS).toBe(HISTORY_WINDOW_DAYS);
    // The 14-banked-day rule is stated once, among what the board leaves out; the gaps limit points to Cadence for what a gap is, not said twice.
    expect(amazon.leavesOut.join(" ")).toContain(`fewer than ${MIN_HISTORY_DAYS} banked days is not offered in History`);
    expect(amazon.limits.join(" ")).not.toContain(`${MIN_HISTORY_DAYS} banked days`);
    expect(amazon.limits).toContain("Amazon sometimes answers the collector with its automated-access check, or with a short or empty page — most often in Japan, often in France and Germany, and in the UK too, read on 22 of the 30 days to 21 Oct 2026 on Beauty (24 on Facial skin care); the gaps are under Cadence and lag.");
    expect(amazon.cadence).toContain("A day that failed to read is a gap — never filled in.");
    expect([amazon.cadence, ...amazon.limits].join(" ")).not.toMatch(/Those days are gaps/);
    // No market as a bare code in the entry's prose: "US, UK, DE", "JP is never", "in JP".
    const entry = [amazon.measures, amazon.cadence, ...amazon.limits, ...amazon.leavesOut].join(" ");
    expect(entry).not.toMatch(/\b(DE|FR|ES|JP)\b|(?<!the |Amazon )\b(US|UK)\b/);
  });

  it("states the market-wide turnover rule once, among the Limits, in four bullets: what one is; that it adjusts and withholds nothing by itself while the gates still apply, read in two halves; which figures are labelled, and the limit of a label by date; Japan", () => {
    const everywhere = ABOUT_THE_DATA.flatMap((x) => [x.name, x.feeds, x.measures, ...(x.readings ?? []), x.cadence, ...x.limits, ...x.leavesOut]);
    expect(MARKET_WIDE_TURNOVER_RULE).toHaveLength(4);
    for (const b of MARKET_WIDE_TURNOVER_RULE) expect(everywhere.filter((t) => t === b)).toHaveLength(1);
    // Not under "What the board leaves out": the rule leaves nothing out, and its "gates below" are that list.
    const amazon = ABOUT_THE_DATA.find((s) => s.id === "amazon")!;
    const at = amazon.limits.indexOf(MARKET_WIDE_TURNOVER_RULE[0]);
    expect(amazon.limits.slice(at, at + 4)).toEqual([...MARKET_WIDE_TURNOVER_RULE]);
    for (const b of MARKET_WIDE_TURNOVER_RULE) expect(amazon.leavesOut).not.toContain(b);
    expect(amazon.leavesOut[0]).toMatch(/the two windows' mean untitled slots a day differ by less than 2\.5; otherwise the cell is blank/);
    expect(MARKET_WIDE_TURNOVER_RULE.join(" ")).not.toMatch(/2\.5|In the reads to/);
    // The dated finding is a bullet of its own, right after the rule.
    expect(amazon.limits.indexOf(TURNOVER_8_OCT_FINDING)).toBe(at + 4);
    expect([...MARKET_WIDE_TURNOVER_RULE]).toEqual([
      // What one is, in the clause the History card prints too (historyText.TURNOVER_RULE_CLAUSE): one sentence in both places.
      `A market-wide turnover is a read on which at least 3 of the 5 Western markets (the US, the UK, Germany, France and Spain) each lost more than 25% of a list's top 100 since the same previous read (the reads show the turnover, not its cause); each is dated on its own card in Shelf\u00a0·\u00a0History.`,
      // The gates are stated once, in leaves-out item 1: the rule points to them and does not restate one.
      // How a figure that holds one is read, beside the rule it follows from, and the aid that shows the halves (the dashed rule).
      "A turnover is labelled, never excluded: nothing is adjusted for it, it withholds nothing by itself, moves are shown as recorded, including a market whose own pair of reads holds the turnover, and no run is cut; the gates below still apply (a turnover can bring in untitled slots). " +
        "A figure whose days span a turnover is read in two halves, before the turnover and from it: the backdrop strips and the Longevity by listing rows in Shelf\u00a0·\u00a0History mark the day with a dashed rule, and the turnover's card gives each market's K-brand slots on the read before and on the day. " +
        // The halves rule's one statement for Shelf · Track record: its K-brand figures in parts, every read still in the 30 days;
        // its other counts not split, so a listing that entered on the turnover and stayed reads as the label says.
        "The Track record does so for its K-brand figures (in two halves at one turnover, and one more part for each further turnover), and every read still counts in its K-brand figure for all 30 days; its classes, spikers, overlap and order are not split: they are read across the turnover, under the lane's label.",
      // "Covers", not "compares": a level whose own window holds the turnover (On Amazon's 30-day shares) is labelled too.
      // Labelled by what, and which date, said in the bullet itself: it stands apart from the rule's first bullet.
      "A figure in any Western market carries the turnover's label, read that day or not, when the turnover's date falls within the days it covers: from the first day of its earlier window to the last of its later one, or, for a pair of days (the Shelf lede, the Brands tile and What changed's line for it, a market's own pair in Today and Movement), after the first day and by the second. " +
        "When the turnover is a figure's first day, the label says the figure starts on it, with no day before it; for a comparison, that its earlier window opens on it. " +
        "A figure whose days all fall after the latest turnover is labelled too while they include a day within 35 days (5 weeks) of it, whether or not the lists have returned to their earlier levels: a change, a pair of days, or a 7- or 30-day level, never one read's snapshot. How long a turnover's effect lasts is not inferred.",
      // Japan is out by the rule's own scope, with no cause named beside "the reads show the turnover, not its cause".
      "Japan is never counted toward a market-wide turnover or labelled by one (the rule reads the 5 Western markets); a turnover in Japan past 25% is a reshuffle (below).",
    ]);
    expect(MARKET_WIDE_TURNOVER_RULE.join(" ")).not.toMatch(/event calendar|\bevents?\b/);
    // The horizon is the one the labels use, and the reshuffle the JP clause points to is the leaves-out list's.
    expect(TURNOVER_HORIZON_DAYS).toBe(35);
    expect(amazon.leavesOut.join(" ")).toMatch(/in one or two markets alone, or in Japan \(a reshuffled list, or days not read in between\), the list is shown but its movement \(up, down, new, dropped\) is not compared/);
    // One sentence in both places: the card's rule is the Reference's clause.
    expect(TURNOVER_RULE).toBe(`${TURNOVER_RULE_CLAUSE.charAt(0).toUpperCase()}${TURNOVER_RULE_CLAUSE.slice(1)}. The reads show the turnover, not its cause.`);
    expect(MARKET_WIDE_TURNOVER_RULE[0]).toContain(TURNOVER_RULE_CLAUSE);
    // The rule is the only place it is stated: no second wording, and no sale named by its brand.
    const all = everywhere.join(" ");
    expect(all.split("market-wide").length - 1).toBe(MARKET_WIDE_TURNOVER_RULE.join(" ").split("market-wide").length - 1);
    expect(all).not.toMatch(/Prime|sale day|market-wide event/);
    // "Untitled" qualifies slots, never listings.
    expect(all).not.toMatch(/untitled listings/);
  });

  it("names no sale beside a turnover on History's card either: the reads show the turnover, not its cause", () => {
    // The 8 Oct 2026 card said the day "fell in Amazon's October Prime event"; Prime Big Deal Days ran 6–7 Oct 2026.
    expect(`${TURNOVER_RULE} ${TURNOVER_CARD_NOTE}`).not.toMatch(/Prime|\bsale\b|\bevent\b/);
    expect(TURNOVER_RULE).toContain("The reads show the turnover, not its cause.");
    const panel = read("components/kbeauty/ShelfHistoryPanel.tsx");
    expect(panel).not.toMatch(/TURNOVER_CONTEXT|Prime/);
    expect(panel).toContain('{TURNOVER_RULE} <AboutLink entry="amazon" />');
  });

  it("states the exports schedule as the cron has it, and carries the Exports tab's own guardrails", () => {
    const customs = ABOUT_THE_DATA.find((s) => s.id === "customs")!;
    const crons = JSON.parse(read("vercel.json")).crons as { path: string; schedule: string }[];
    // 01:10 UTC on the 15th–28th = 10:10 KST.
    expect(crons.find((c) => c.path === "/api/cron/kbeauty-trade")?.schedule).toBe("10 1 15-28 * *");
    expect(customs.cadence).toContain("15th to the 28th at about 10:10 KST");
    for (const g of EXPORT_GUARDRAILS) expect(customs.limits).toContain(g);
    expect(read("app/api/cron/kbeauty-trade/route.ts")).toMatch(/trailing 13 months/);
  });

  it("states how Korea Customs releases and revises, the R mark's rule, and why MOTIE's figure differs", () => {
    const customs = ABOUT_THE_DATA.find((s) => s.id === "customs")!;
    // The release cadence and the earliest figure held, from the constants the readout uses.
    expect(customs.cadence).toContain(RELEASE_CADENCE);
    expect(customs.cadence).toContain(EARLIEST_HELD_NOTE);
    expect(EARLIEST_HELD_NOTE).toBe(
      "For World's and the named destinations' months before Aug 2026, other than Australia's, the earliest figure the board holds is Korea Customs' mid-Sep 2026 release, not its first; " +
        "for Australia's months before Sep 2026, it is the mid-Oct 2026 release, the first the board read of Australia.",
    );
    expect(CYCLE_REREAD_MONTHS).toBe(13);
    expect(RELEASE_CADENCE).toContain(`re-reads the latest ${CYCLE_REREAD_MONTHS} months at every release`);
    // MOTIE's 1st-of-month figure: a guardrail, so Method and the Reference Limits read the same words.
    const motie = "Korea's trade ministry (MOTIE) publishes preliminary export figures on the 1st of each month; the board reads Korea Customs' figures, released around the 15th, which can differ.";
    expect(EXPORT_GUARDRAILS).toContain(motie);
    expect(customs.limits).toContain(motie);
    expect(read("components/kbeauty/ExportsPanel.tsx")).toMatch(/EXPORT_GUARDRAILS\.map\(/);
    // What is left out: the size bar, where R is set, and the two R marks told apart.
    expect(customs.leavesOut).toContain(REVISION_RULE);
    expect(customs.leavesOut).toContain(REVISION_SCOPE);
    expect(customs.leavesOut).toContain(
      "Exports' amber R marks material customs revisions only; the grey R in Companies › 10-year view (Show the numbers) marks a figure as printed in a later report's comparative column.",
    );
    // The grey R is set where the line says, with the meaning it gives.
    expect(read("components/kbeauty/HistoryTable.tsx")).toMatch(/restated: \{ code: "R", title: "as printed in a later report's comparative column" \}/);
    expect(read("components/kbeauty/CompanyHistoryView.tsx")).toMatch(/>Show the numbers<\/summary>/);
    expect(read("components/kbeauty/CompanyHistoryView.tsx")).toMatch(/>10-year view<\/h2>/);
    expect(read("components/kbeauty/HistoryTable.tsx")).toMatch(/text-text-faint">\{how\.code\}/);
  });

  it("says 'stored' and 'figure', never 'banked' or 'vintage', about customs figures", () => {
    const customs = ABOUT_THE_DATA.find((s) => s.id === "customs")!;
    const revenue = ABOUT_THE_DATA.find((s) => s.id === "revenue")!;
    const words = [customs.feeds, customs.measures, customs.cadence, ...customs.limits, ...customs.leavesOut, revenue.cadence, REVISION_LEGEND, REVISION_RULE, REVISION_SCOPE, ...EXPORT_GUARDRAILS].join(" ");
    expect(words).not.toMatch(/banked|vintage/i);
    for (const f of ["components/kbeauty/ExportsPanel.tsx", "components/kbeauty/ExportsSeriesChart.tsx", "components/kbeauty/ExportsLongRun.tsx"]) {
      const src = read(f);
      for (const old of ["since first banked", "rows banked", "new vintage", "Revised {pctSigned", "is banked yet", "in this bank"]) expect(src, `${f}: ${old}`).not.toContain(old);
    }
  });

  it("never calls the stored customs figures a 'bank' anywhere in the Reference", () => {
    for (const src of ABOUT_THE_DATA) {
      const text = [src.name, src.feeds, src.measures, ...(src.readings ?? []), src.cadence, ...src.limits, ...src.leavesOut].join(" ");
      // The Bank of Korea is a bank.
      expect(text, src.id).not.toMatch(/\bbank\b(?! of Korea)/i);
    }
    const history = ABOUT_THE_DATA.find((s) => s.id === "history")!;
    expect(history.cadence).toContain("a comparison needs both its windows among the months the board stores");
    expect(history.limits).toContain(
      "A quarter whose windows start before the first customs month the board stores is outside the span and not counted — whether or not the customs figures could be read.",
    );
  });

  it("states the long run's start, its fact-only rule and every gap kind it leaves, as the code has them", () => {
    const customs = ABOUT_THE_DATA.find((s) => s.id === "customs")!;
    const all = [customs.feeds, customs.measures, ...customs.limits, ...customs.leavesOut].join(" ");
    expect(LONG_RUN_FROM).toBe("2002-01");
    // The view is named by what it is, never by a year the board may not store: its switch names the year from the payload.
    expect(customs.feeds).toContain("Exports — Monthly and the long run");
    // True before the year is read (boardTabs.exportsViews: "Long run") and after it — from the record line's small read on any Exports view.
    expect(customs.measures).toContain("in US dollars only; its switch names the first year it draws once the board has read it, on any Exports view.");
    expect(exportsViews(null).find((v) => v.id === "history")!.label).toBe("Long run");
    // KCII is spelled out where the Reference first names it.
    expect(customs.measures).toContain("the export basket of the Korea Cosmetic Industry Institute (KCII)");
    expect(customs.measures.indexOf("KCII")).toBe(customs.measures.indexOf("Korea Cosmetic Industry Institute (KCII)") + "Korea Cosmetic Industry Institute (".length);
    // And in the basis note both Exports views print above their charts.
    expect(BASES.all.note).toMatch(/^The 33-line export basket of the Korea Cosmetic Industry Institute \(KCII\)\. /);
    expect(all).not.toMatch(/Since 2002/);
    // What the long run does not draw is an omission: listed once, under what the board leaves out.
    expect(customs.leavesOut.join(" ")).toContain("one unbroken run of complete calendar years");
    expect(customs.limits.join(" ")).not.toContain("one unbroken run of complete calendar years");
    expect(all).toContain("complete calendar years, from Jan 2002 at the earliest");
    expect(all).toContain("never starts before Jan 2002, the month the skin-washing line 3401300000 was created");
    // A split names every basis' bucket that holds one side of it, each once. "ex3402.20" is said in words, and
    // the 2002 split names no breadth gap: the breadth count starts in Nov 2017, so no view could show one.
    expect(all).toContain("got a customs line of its own in Jan 2002 (from part of subheading 3402.20, outside the basket): a change spanning it is not compared for Other cosmetics and Other cosmetics (MFDS).");
    // The Monthly view compares a series holding one side of the sheet-mask split only once the move had settled, as the long run does.
    expect(all).toContain(
      "got a customs line of its own in Oct 2019 (from 3307909000): a change whose window reaches it and whose earlier window starts before Jan 2022, while exporters were still moving to the new line, is not compared for Sheet masks and Other cosmetics, and their breadth count has no month from Oct 2019 to Feb 2023.",
    );
    expect(all).not.toMatch(/\bex3402|no month from Jan 2002/);
    expect(all).toContain("one unbroken run of complete calendar years");
    expect(all).toContain("Sheet masks' and Other cosmetics' shares and growth rates start in 2022, the first complete year after the move");
    expect(all).toContain("The long run marks no revision");
    expect(all).toContain("Months older than the 13 re-read at each monthly release stay as Korea Customs served them when the board last read them (Jan 2002 to Aug 2016, other than Australia's: read 6–9 Oct 2026, as served since Korea Customs' mid-Sep 2026 release; Australia's, Jan 2002 to Aug 2025: read 15 Oct 2026, as served since Korea Customs' mid-Oct 2026 release)");
    // One answer with the cadence's earliest figure held: the history read is that release, not a figure of its own.
    expect(customs.cadence).toContain("the earliest figure the board holds is Korea Customs' mid-Sep 2026 release");
    expect(all).toContain("The long run marks no revision: for every month before Aug 2026 (Australia's, before Sep 2026), the earliest figure the board holds is the first release the board read it from (mid-Sep 2026; Australia's, mid-Oct 2026), not a first print.");
    expect(all).not.toMatch(/a year loaded with the history/);
    expect(all).not.toMatch(/that load\b|when the history was loaded/);
    // Why the board's years before 2020 run above the totals most often cited — in words, no published figure.
    const cited = customs.limits.find((l) => l.startsWith("Before 2020 the yearly cosmetics export totals most often cited"))!;
    expect(cited).toContain("the same figures MFDS published for 2017–2019");
    // Only the All cosmetics and MFDS basis totals hold the soap lines; HS 3304's years run below the cited totals.
    expect(cited).toContain("count fewer customs lines than the board's All cosmetics and MFDS basis totals — chiefly, they leave out bar and other soap (3401.11, 3401.19, 3401.20) — so they run below those totals.");
    // A totals match is all that is on file: "the same lines" is worded as the inference it is.
    expect(cited).toContain("From 2020 MFDS's published totals agree with the board's to within $1mn a year, which suggests they count the same lines (MFDS does not publish its code list).");
    expect(cited).not.toMatch(/totals count the same lines/);
    expect(cited.replace("$1mn", "")).not.toMatch(/%|\$\d|\bbn\b|\bmn\b/);
    // MFDS is spelled out at its first use in the entry, and only there.
    const entry = [customs.measures, ...customs.limits].join(" ");
    expect(entry.indexOf("MFDS")).toBe(entry.indexOf("Ministry of Food and Drug Safety (MFDS)") + "Ministry of Food and Drug Safety (".length);
    expect(entry.match(/Ministry of Food and Drug Safety/g)).toHaveLength(1);
    expect(all).toContain("home beauty devices before Jan 2007");
    expect(all).toContain("Other cosmetics in 2019");
    expect(all).toContain("is not drawn when it cannot be computed on the series' current definition after it settled — a line not yet created");
    // A member not read and a small start year are reasons of their own, not filed under the definition.
    expect(all).toContain("the first complete year after the move) — or when a member was not read, or, for a growth period, when the start year is under $12mn; the view's Method lists each one.");
    expect(all).toContain("years before such a change (until Oct 2019 Other cosmetics also held fabric sheet masks)");
    expect(all).toContain("Dec 2004 under shampoo and Dec 2010 under the functional line");
    // HS 3304 holds no shampoo line, so entry a is not shown there.
    expect(all).toContain("wherever the long run reaches their years on a basis that holds the line, and on the next year's YoY, whose base holds them;");
    // The entry inside Rest of world: lettered, never adjusted, and only while the stored month carries it — in every
    // view that shows a figure holding it (the long run's complete years as a and b; Companies' quarter not yet
    // filed, in both views), on World or Rest of world only in a total or category holding one of its lines.
    expect(all).toContain(
      "Aug 2026 to Canada under 3304991000 and 3304999000 is a single-month entry inside Rest of world (Canada is not a named destination), shown as published. While the stored month carries it, it is lettered c wherever a value or a change on World or Rest of world, in a total or category holding one of those lines, holds that month: in the Monthly view and the long run, on the Overview, and in Companies (Latest period's filed comparison and quarter not yet filed, and the 10-year view's quarter so far), on a line reading World or Rest of world. Its words give Rest of world's own figures under those lines.",
    );
    expect(all).toContain(
      "The stored month carries it while Rest of world's dollars per kilogram under one of those lines that month is at least 2 times its median over the 11 months before, so if Korea Customs restates the month below that, the letter goes by itself.",
    );
    expect(all).not.toMatch(/both Exports views|read-only read/);
    // A share is lettered on the card whose own series holds the entry: Rest of world's, World's own mix in What each
    // market buys, and the long run's category cards holding its lines (tradeLongRun.entryNotes) — never every card of
    // a World that holds it. A named destination's contribution is pp of World's year-earlier total: lettered in the
    // Breadth and Overview sentences (contributionMarks, the Overview's YTD line), said once under Who added it.
    expect(all).toContain(
      "A count of destinations or a direction is not lettered. A share is lettered only on a card whose own series holds the entry (Rest of world's, and World's own mix in What each market buys; in the long run also Skincare's, Functional & sun care's and Skincare (MFDS)'s). A named destination's contribution, in pp of a World total that holds it, carries it in a sentence (Breadth's and the Overview's); each mix view, the year-to-date table and Who added it say once which of their figures read a World total that holds it.",
    );
    expect(all).toContain("Jul–Dec 2016");
    expect(all).toContain("3307902000");
    expect(all).not.toMatch(/Hallyu|THAAD|COVID|pandemic/i);
  });

  it("states the import shares' sources, schedule, cache and omissions as the code has them — and no figure for an omitted market", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    expect(imports.feeds).toBe("Exports — Korea's share");
    const crons = JSON.parse(read("vercel.json")).crons as { path: string; schedule: string }[];
    // 12:00 UTC = 21:00 KST, on the 1st, 8th, 15th and 22nd.
    expect(crons.find((c) => c.path === "/api/cron/kbeauty-imports")?.schedule).toBe("0 12 1,8,15,22 * *");
    expect(imports.cadence).toContain("weekly, on the 1st, 8th, 15th and 22nd at 21:00 KST");
    // A market with no complete year is text only: the omission is listed once, here.
    expect(imports.leavesOut.join(" ")).toContain("a market with no complete calendar year has no chart");
    expect(IMPORTS_CACHE_CONTROL).toContain("s-maxage=21600");
    expect(IMPORTS_CACHE_CONTROL).toContain("stale-while-revalidate=86400");
    expect(imports.cadence).toContain("cached for six hours, and a copy up to a day older may be shown while it refreshes");
    // Why the EU-27 starts in Jan 2021, not at the UK's exit in Feb 2020: until the transition ended its trade was recorded as intra-EU.
    expect(imports.measures).toContain(
      // Australia's from its first month while its quarterly history is not shown (importRules.AU_QUARTERS_SHIPPED; the history's own wording: below).
      "(Japan from Jan 2015, where the stored series starts; the EU-27 from Jan 2021, the first month after the Brexit transition, from which goods from Great Britain are declared at EU customs and recorded by country of origin like any non-member's; the US from Jan 2010, the first month the Census Bureau's API carries; Australia from Jul 2020, where its months start)",
    );
    // The scope is make-up and skin-care — never "beauty", which reads as all cosmetics — and what HS 3304
    // leaves out is ONE sentence, printed under the view's header and in the measures. It names no sheet-mask
    // filing (Korea files them in 3307, EU data in 3304 — the Method's Code line says so); 3401 holds soap and
    // surface-active skin washes, while cleansing creams sit in 3304 and are counted.
    expect(IMPORT_SCOPE_EXCLUDES).toBe(
      "Not counted: perfume (3303), hair care (3305), oral care (3306), bath, shaving, deodorant and other 3307 preparations, and soap and skin washes such as foam cleansers (3401).",
    );
    expect(imports.measures).toContain(`HS 3304 (make-up and skin-care preparations, including sunscreens and nail preparations), by value`);
    expect(imports.measures).toContain(IMPORT_SCOPE_EXCLUDES);
    const panel = read("components/kbeauty/ImportSharePanel.tsx");
    expect(panel).toContain("Korea’s share · Make-up &amp; skin-care (HS 3304)");
    expect(panel).toMatch(/<p className="[^"]*">\{IMPORT_SCOPE_EXCLUDES\}<\/p>/);
    // Each importer's own production is outside its share — Japan's of Japan's, the EU-27's of every member's (France leads Japan's block).
    // Australia's re-imports (goods of Australian origin returned) are in its total, so its line says so.
    expect(imports.limits).toContain(
      "A share of imports, not of the market: Japan's imports leave out goods made in Japan, the EU-27's leave out goods made in any EU member, US imports leave out goods made in the US, and Australia's leave out goods made in Australia, but for the few it re-imports.",
    );
    // The Limit's Australian clause only where Australia's block is drawn.
    expect(panel.replace(/\s+/g, " ")).toContain(
      'Japan’s imports leave out goods made in Japan; the EU-27’s leave out goods made in any EU member; US imports leave out goods made in the US {au && "; Australia’s leave out goods made in Australia, but for the few it re-imports"}. Not reconciled',
    );
    expect(panel).toContain('const au = data.markets.some((m) => m.reporter === "AU");');
    expect(panel).not.toMatch(/goods made in Japan or in the EU|Japan’s share leaves out/);
    // Per line of a declaration, not per item: "per item" reads as per article, and nearly every cosmetic is under ¥200,000.
    expect(panel.replace(/\s+/g, " ")).toContain("Japan leaves out goods of ¥200,000 or less per line of a customs declaration (one statistical code), such as most cross-border e-commerce parcels;");
    expect(panel).not.toMatch(/per item/);
    // Japan's Jan 2015 is where the stored series starts — no break, unlike the EU-27's: one clause each, by semicolons.
    expect(methodText({ weighed: true, usWeighed: true, au: true })).toContain(
      "Japan from Jan 2015, where the stored series starts; the EU-27 from Jan 2021, the first month after the Brexit transition; the US from Jan 2010; Australia from Jul 2020, where its months start; and never across",
    );
    expect(methodText({ weighed: true, usWeighed: true, au: false })).toContain("the US from Jan 2010; and never across");
    // The United Kingdom's statistics are by country of dispatch (HMRC: "For goods entering the UK, country data is based
    // on the country of dispatch"); there is no regular origin release — the 2024 one was ad hoc — so the line no longer
    // says "origin figures come only in an annual release". HMRC HOLDS the origin (a declaration field) but does not
    // publish by it: the line is about its statistics, never "HMRC records" by dispatch. It states only what is published —
    // no direction ("would understate Korea"), which no source measures.
    expect(imports.leavesOut).toContain(
      "The United Kingdom: HMRC's trade statistics credit imports to the country they were dispatched from, not where they were made, so Korean-made goods sent on from EU warehouses count as EU trade, and a UK figure by dispatch is not Korea's share of goods made in Korea.",
    );
    expect(imports.leavesOut.join(" ")).not.toMatch(/understate Korea|overstate Korea/);
    expect(imports.leavesOut.join(" ")).not.toMatch(/HMRC records/);
    expect(imports.leavesOut.join(" ")).not.toMatch(/annual release/);
    expect([panel, imports.measures].join(" ")).not.toMatch(/the UK traded with the EU as a non-member|its goods recorded at customs by country of origin like any other's/);
    // Plain words: the figures are stored, never "banked", on the view and in its Reference entry.
    expect([imports.measures, imports.cadence, ...imports.limits, ...imports.leavesOut].join(" ")).not.toMatch(/\bbank/i);
    expect(panel.replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")).not.toMatch(/\bbank/i);
    // What a reader must not miss is in the dim tone, not the faint one: the EU caveat, the Limit, the third series' name.
    expect(panel).toContain(`{m.subLine && <p className="mt-0.5 text-label text-text-dim">{keepMonthYear(m.subLine)}</p>}`);
    expect(panel).toMatch(/<p className="mt-1\.5 max-w-\[110ch\] text-label text-text-dim">\s*<b [^>]*>Limit<\/b>/);
    expect(panel).toContain(`className={l.tone === "korea" ? "fill-text" : "fill-text-dim"}`);
    // No Korean export figure on the view, not even as a weight in its Method: the shares stand on the importers' figures alone.
    expect(panel).not.toMatch(/IMPORT_MATERIALITY|>Weight<|cosmetics exports|\(Korea Customs\)/);
    for (const f of ["components/kbeauty/ImportSharePanel.tsx", "lib/kbeauty/importShare.ts", "lib/kbeauty/importChart.ts", "lib/kbeauty/boardTabs.ts", "lib/kbeauty/aboutData.ts"]) {
      expect(read(f), f).not.toMatch(/beauty and skin-care|beauty &amp; skin-care|beauty, make-up/i);
    }
    expect(imports.limits.join(" ")).toContain("HS 2028 from Jan 2028");
    // The threshold says what it means for the share: those goods are on neither side of it.
    expect(imports.limits).toContain("Japan leaves out goods of ¥200,000 or less per line of a customs declaration (one statistical code), such as most cross-border e-commerce parcels; they are in neither Korea's figure nor the total.");
    expect(imports.cadence).toContain("a re-statement replaces the stored value.");
    // Why the board says "1st since 2021" in Japan where the press says 2022 — in words, no published figure.
    const cited = imports.limits.find((l) => l.startsWith("Widely cited figures for Japan's cosmetics imports"))!;
    expect(cited).toContain("the Cosmetic Importers Association of Japan's — also count perfume and hair care");
    expect(cited).toContain("France, on the strength of its perfume, was still ahead in 2021, so those totals put Korea first only from 2022. On HS 3304 alone Korea was already first in 2021.");
    expect(cited.replace(/\b(2021|2022|3304)\b/g, "")).not.toMatch(/\d|%|¥|\bbn\b/);
    const omitted = imports.leavesOut.slice(0, 5);
    expect(omitted.map((l) => l.split(":")[0])).toEqual(["The United Kingdom", "Hong Kong", "China", "Taiwan", "ASEAN"]);
    // Reasons only: no share, value or rank for a market the view does not draw.
    for (const l of omitted) expect(l, l).not.toMatch(/\d/);
    expect(imports.leavesOut.join(" ")).not.toMatch(/United States|Census API key/);
    // A reason is a test the board still applies — "keyless" stopped being one when the US came in on a key.
    // Every source is a public file or API answer, never an interactive page (importSource.ts says so).
    expect(imports.leavesOut.join(" ")).not.toMatch(/keyless/i);
    // What was checked, not a claim that nothing exists (aboutData.ts lists the checks).
    expect(omitted[3]).toBe("Taiwan: no public file or API with its imports by product and country of origin together has been found; that detail is in an interactive web query, and this view reads public files and APIs, never a query page.");
    expect(read("lib/kbeauty/importSource.ts").replace(/\s*\n\s*\*\s*/g, " ")).toContain("No scraping of an interactive page: each is a public file or a public API answer.");
    // No member count: Timor-Leste joined in Oct 2025, and a count would date.
    expect(omitted[4]).toBe("ASEAN: its members each publish their own trade statistics; none is read.");
  });

  it("states the US source as the Census Bureau's terms ask — its notice word for word, in the Reference, the Method and the US block", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    expect(imports.name).toBe("Importers' trade statistics — Japan, the EU-27, the US and Australia");
    expect(CENSUS_NOTICE).toBe("This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau.");
    // Where the origin cannot be determined the Census Bureau credits the country of shipment (Guide, sec2); Japan books such goods to "Unknown".
    expect(imports.measures).toContain(
      " (general imports — every arrival from abroad, bonded warehouses and foreign-trade zones included — by country of origin, or of shipment where the origin cannot be determined, all origins, at CIF value, in dollars; read through the Census Bureau Data API). ",
    );
    // The notice has a line of its own, at the end of the entry and of the Method's Sources — never mid-paragraph.
    expect(imports.notice).toBe(CENSUS_NOTICE);
    expect(imports.measures).not.toContain(CENSUS_NOTICE);
    expect(read("components/kbeauty/ReferenceDrawer.tsx")).toContain(`{s.notice && <p className="mt-2 text-data text-text-dim">{s.notice}</p>}`);
    const panel = read("components/kbeauty/ImportSharePanel.tsx");
    // With the US's row C the Sources name the kilograms it is computed from too, as the US block's source line does; then Australia's source.
    expect(methodText({ weighed: true, usWeighed: true, au: true })).toContain(
      "from Eurostat Comext DS-045409 (© European Union; processed by Mooboard), from the US Census Bureau’s international trade data, general imports at CIF value and in kilograms (processed by Mooboard), and from the ABS’s international merchandise trade, as published on the National Freight Data Hub. Each share is one importer’s own figures against themselves: yen against yen, euros against euros, US dollars against US dollars, Australian dollars against Australian dollars. " +
        CENSUS_NOTICE,
    );
    // Without Australia's block, the Sources name three importers, as before it.
    expect(methodText({ weighed: false, usWeighed: false, au: false })).toContain(
      "from Eurostat Comext DS-045409 (© European Union; processed by Mooboard), and from the US Census Bureau’s international trade data, general imports at CIF value (processed by Mooboard). Each share is one importer’s own figures against themselves: yen against yen, euros against euros, US dollars against US dollars. " +
        CENSUS_NOTICE,
    );
    // The block's source line is printed whenever a market carries one (the US), in the dim tone, never the faint one.
    expect(panel).toContain(`{m.notice && <p className="mt-2 max-w-[60ch] text-label leading-snug text-text-dim">{m.notice}</p>}`);
    // Never a word that reads as endorsement, outside the notice that disclaims it.
    for (const text of [panel, imports.measures, imports.cadence, ...imports.limits, imports.notice!]) {
      expect(text.split(CENSUS_NOTICE).join("")).not.toMatch(/endorsed|certified|official Census|in partnership|courtesy of/i);
    }
    // Cadence and revisions, as the cron reads them (importRefresh.scheduledUsYears).
    expect(imports.cadence).toContain("the Census Bureau publishes a month on its monthly trade release day, about five weeks after the month ends.");
    expect(imports.cadence).toContain("The US revises its months once a year: each June the Census Bureau recompiles the three years before.");
    expect(panel).toContain("US revises its months once a year: each June the Census Bureau recompiles the three years before.");
    // The US threshold, like Japan's: what is left out is on neither side of the share.
    const threshold = "The US records goods by product for shipments over $2,000 and some smaller ones; the rest the Census Bureau estimates by country only, so they are in neither Korea's figure nor the total.";
    expect(imports.limits).toContain(threshold);
    expect(panel.replace(/\s+/g, " ")).toContain(threshold.replace(/'/g, "’"));
    // De minimis: the 12 months to Aug 2025 end at the cutoff and those to Aug 2026 lie wholly after it, so the view and
    // the Reference name it, and what HS 3304 shows at each date (importRules.IMPORT_FIRST_MONTH has the checks) — no
    // claim about where the parcels are recorded since, which no Census statement makes. The limit itself rose from $200
    // to $800 on 10 Mar 2016, inside the run from Jan 2010, so that date is named too, with the same check. "US trade
    // statistics did not include", not "the US did not record": what is left out is the statistics' scope, not customs'.
    // With row C the line says what was checked — value at every date, weight at 2025's (none before 2020) — and, where the
    // US block has row C, both of whose value-per-kg figures straddle it, the view names the shift in value per kg from Aug 2025,
    // Korea's and the other origins', in the Reference's own sentence (one constant, anchored to its read), recomputed below from
    // the captured answers.
    const deMinimisHead =
      "US trade statistics did not include duty-free parcels (of $200 or less until 10 Mar 2016, of $800 or less from then) before 29 Aug 2025 (2 May 2025 for China and Hong Kong);";
    // Both sides of row C's value-per-kg comparison: the other origins' and Korea's own, which broke in the same month.
    expect(US_UNIT_VALUE_SHIFT).toBe(
      "As read from the Census Bureau on 16 Oct 2026, the value per kg of US imports from all origins other than Korea was lower in every month from Aug 2025 to Aug 2026 than in any month of 2024 or Jan–Jul 2025, and that of imports from Korea was 18% to 36% below a year earlier in every month from Aug 2025 to Apr 2026, against 10% below to 24% above in Jan–Jul 2025; what moved either is not known.",
    );
    expect(US_UNIT_VALUE_SHIFT).not.toMatch(/['’]/);
    const deMinimis = `${deMinimisHead} HS 3304's value shows no step at any of these dates, nor its weight at the two in 2025. ${US_UNIT_VALUE_SHIFT}`;
    expect(read("lib/kbeauty/importRules.ts")).toMatch(/10 Mar 2016, checked on the captured answers: HS 3304's total/);
    expect(imports.limits[imports.limits.indexOf(threshold) + 1]).toBe(deMinimis);
    expect(panel.replace(/\s+/g, " ")).toContain(`${threshold} ${deMinimisHead}{" "}`.replace(/'/g, "’"));
    expect(panel).toContain('{weighed ? "HS 3304’s value shows no step at any of these dates, nor its weight at the two in 2025." : "HS 3304 shows no step at any of these dates."}');
    expect(panel).toContain("{usWeighed && ` ${US_UNIT_VALUE_SHIFT}`}");
    expect(panel).toContain('usWeighed={hasWeightRow(data.markets.filter((m) => m.reporter === "US"))}');
    {
      const months = new Map<string, { tv: number; tk: number; kv: number; kk: number }>();
      for (const r of censusFixtureRows().filter((x) => x.period >= "2024-01")) {
        const c = months.get(r.period) ?? { tv: 0, tk: 0, kv: 0, kk: 0 };
        months.set(r.period, c);
        if (r.partner === "-") Object.assign(c, { tv: r.value, tk: r.kg! });
        if (r.partner === "5800") Object.assign(c, { kv: r.value, kk: r.kg! });
      }
      const others = (from: string, to: string) => [...months].filter(([p]) => p >= from && p <= to).map(([, c]) => (c.tv - c.kv) / (c.tk - c.kk));
      const before = others("2024-01", "2025-07");
      const after = others("2025-08", "2026-08");
      expect([before.length, after.length]).toEqual([19, 13]);
      expect(Math.max(...after)).toBeLessThan(Math.min(...before));
      // Korea's own value per kg on a year earlier, in whole per cent as the sentence prints it.
      const korea = (p: string) => months.get(p)!.kv / months.get(p)!.kk;
      const yoy = (from: string, to: string) =>
        [...months.keys()].filter((p) => p >= from && p <= to).map((p) => Math.round((korea(p) / korea(`${Number(p.slice(0, 4)) - 1}${p.slice(4)}`) - 1) * 100));
      const fell = yoy("2025-08", "2026-04");
      const earlier = yoy("2025-01", "2025-07");
      expect([fell.length, earlier.length]).toEqual([9, 7]);
      expect([Math.max(...fell), Math.min(...fell)]).toEqual([-18, -36]);
      expect([Math.min(...earlier), Math.max(...earlier)]).toEqual([-10, 24]);
      // Not "lower than any month before", as the other origins' is: three later months are above its earlier low.
      const kBefore = [...months.keys()].filter((p) => p <= "2025-07").map(korea);
      expect([...months.keys()].filter((p) => p >= "2025-08" && korea(p) > Math.min(...kBefore))).toEqual(["2025-10", "2026-06", "2026-08"]);
    }
    for (const text of [panel, ...imports.limits]) expect(text).not.toMatch(/since then it does|the rise shows|did not (record|include)[^.;]* at all|The US did not record|at either date/i);
    expect(imports.leavesOut.join(" ")).toContain("The Census Bureau's country groupings (the EU, the OECD, the continents and others) are not read.");
    expect(methodText({ weighed: true, usWeighed: true, au: true })).toContain("the US from Jan 2010; Australia from Jul 2020");
    expect(panel).toContain("Why these markets → Reference");
  });

  it("states Australia as its source and the code have it — the ABS's attribution word for word, SITC 553.20 for HS 3304, its total check, its threshold, its months, and what its block leaves out", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    const panel = read("components/kbeauty/ImportSharePanel.tsx");
    const method = methodText({ weighed: true, usWeighed: true, au: true });
    const noAu = methodText({ weighed: true, usWeighed: true, au: false });
    // The attribution the ABS's conditions and the licence ask for: in the Reference, the Method (a line of its own) and the block.
    // "Published on", never "republished": the ABS does not release these figures itself, and who sets the file's timing is not known.
    expect(NFDH_ATTRIBUTION).toBe(
      "Based on Australian Bureau of Statistics data (International Merchandise Trade), as published on the National Freight Data Hub, Department of Infrastructure; CC BY 3.0 AU.",
    );
    expect(imports.measures).toContain(NFDH_ATTRIBUTION);
    expect(panel).toContain('{au && <p className="text-text-dim">{NFDH_ATTRIBUTION}</p>}');
    expect(method).toContain(`${CENSUS_NOTICE} ${NFDH_ATTRIBUTION} Australia’s figures are`);
    const view = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-19T00:00:00Z"), source: "fixture", provisioned: false });
    expect(view.markets.find((m) => m.reporter === "AU")!.notice!.startsWith(NFDH_ATTRIBUTION)).toBe(true);
    // The Method names Australia — its source, attribution, files, check, threshold, re-imports and file — only where its block is drawn.
    for (const t of [NFDH_ATTRIBUTION, "Australia", "ABS", "A$1,000", "553"]) expect(noAu).not.toContain(t);
    // Not HS data: the block's own line names SITC 553.20; the Method and the Reference base the match to HS 3304 on the UN's
    // HS–SITC correspondence and the ABS's concordance, never on the files' wording, which differs (importSource.NFDH_COMMODITY_TEXT).
    // Its sub-line says where its months come from and the newest month shown — never when or how often the file is replaced, nor who is late.
    expect(view.markets.find((m) => m.reporter === "AU")!.subLine).toBe(
      "Coded SITC 553.20, which corresponds to HS 3304; the files the board reads carry no HS code. Read from the National Freight Data Hub's file of ABS figures; the block's newest month is Apr 2026.",
    );
    // On the page, the month and its year never part at a line end (at 390px "2026." was left alone on the last line): a no-break
    // space between them, printed by the panel only — the answer's string above is unchanged. Nothing else in a sub-line is touched.
    expect(keepMonthYear(view.markets.find((m) => m.reporter === "AU")!.subLine!)).toMatch(/ the block's newest month is Apr\u00a02026\.$/);
    expect(keepMonthYear(view.markets.find((m) => m.reporter === "AU")!.subLine!).replace(/\u00a0/g, " ")).toBe(view.markets.find((m) => m.reporter === "AU")!.subLine);
    expect(keepMonthYear(view.markets.find((m) => m.reporter === "AU")!.subLine!).match(/\u00a0/g)).toHaveLength(1);
    expect(keepMonthYear("EU members such as France and Italy are not in this count.")).toBe("EU members such as France and Italy are not in this count.");
    // No page text says the NFDH republishes, nor that it (or the ABS) is late: the sources establish neither. Nor does any give
    // the file an interval: the dataset is listed as monthly, and nothing on record says when a new file comes.
    const auTexts = [panel, method, imports.measures, imports.cadence, ...imports.limits, ...imports.leavesOut, ...view.markets.map((m) => `${m.subLine ?? ""} ${m.notice ?? ""}`)].join(" ");
    expect(auTexts).not.toMatch(/republish|months after the ABS releases|the NFDH's lag/i);
    expect(auTexts).not.toMatch(/irregular|no fixed time|no set time|months after the month|replaced at /i);
    // 553.20 is a basic heading of SITC Rev 4 (553 a group, 553.2 a subgroup): never called a subgroup. The UN table's own
    // relationship label is not one-to-one, so the match is said as what it is: all five of HS 3304's subheadings, and nothing else.
    expect(imports.measures).toContain(
      "coded in SITC, not HS: basic heading 553.20, which the UN's HS–SITC correspondence and the ABS's own concordance match to HS 3304 exactly — all five of its subheadings, and nothing else (the files the board reads carry no HS code, and their own label for 553.20 is worded differently from HS 3304's heading).",
    );
    expect(method).toContain(
      "Australia’s figures are the ABS’s merchandise imports by country of origin, at FOB value, in Australian dollars against Australian dollars — monthly from Jul 2020. They are coded in SITC, not HS: basic heading 553.20, which the UN’s HS–SITC correspondence and the ABS’s own concordance match to HS 3304 exactly: all five of its subheadings, and nothing else.",
    );
    expect(imports.limits).toContain(
      "Australia's figures are SITC 553.20, not an HS line: the files the board reads carry no HS code, so the match to HS 3304 is the UN's HS–SITC correspondence, and the ABS's own coding of goods to it.",
    );
    expect([panel, method, imports.measures, ...imports.limits].join(" ")).not.toMatch(/subgroup 553\.20|one to one|the ABS files carry/);
    // The total check the ingest runs (importSource.nfdhTotalCheck): said once in the Reference, and in the Method, from the band it uses.
    expect(ABS_TOTAL_BAND).toEqual([0.99, 1.01]);
    expect(AU_TOTAL_CHECK).toBe(
      "Before Australia's monthly file is stored, each month's total in it for SITC group 553, which holds 553.20, is checked against the ABS's own total for the group (from its Data API, which goes no finer) to within 1%; the API's figures are not shown.",
    );
    expect(imports.measures).toContain(` ${AU_TOTAL_CHECK} ${NFDH_ATTRIBUTION}`);
    expect([imports.cadence, ...imports.limits, ...imports.leavesOut].join(" ")).not.toContain(AU_TOTAL_CHECK);
    expect(method).toContain(`and nothing else. ${AU_TOTAL_CHECK.replace(/'/g, "’")}`);
    // What is on record of the file's timing — its listed frequency — and what a new file does, as far as it is known: it may
    // restate earlier months, whose new values replace the stored ones (said once, in the board's weekly check), and no
    // "amendments to the six months before".
    expect(imports.cadence).toContain(
      "Australia's monthly file is listed as monthly, and a new file may restate earlier months; a new month is shown once checked against the ABS's list of items withheld for confidentiality. ",
    );
    expect(imports.cadence).toContain("(Australia's file at 21:30 KST, downloaded only when it has changed); a re-statement replaces the stored value.");
    expect(method).toContain("Australia’s monthly file is listed as monthly; a new file may restate earlier months, whose new values replace the stored ones.");
    // The check is the monthly file's: never said of "an Australian file", which the quarterly one, stored but failing it, is too.
    expect(auTexts).not.toMatch(/Before an Australian file is stored/);
    expect([method, imports.cadence].join(" ")).not.toMatch(/amendments/);
    // Its like-for-like start: the month the ABS dates the threshold's rise to A$1,000 for sea and air cargo (5368.0 Aug 2013
    // Technical Note ¶3; 5489.0 Appendix 2). The threshold's history as the ABS documents it, and no share of value: the 2015
    // Quality Declaration's "less than 1%" disagrees with the ABS's own A$7.6bn low-value adjustment of 2012-13.
    expect(IMPORT_FIRST_MONTH.AU).toBe("2005-11");
    expect(imports.limits[imports.limits.indexOf(AU_THRESHOLD) - 1]).toMatch(/^US trade statistics did not include duty-free parcels/);
    expect(AU_THRESHOLD).toBe(
      "Australia leaves out imports valued at A$1,000 or less, which need no full import declaration, such as most cross-border e-commerce parcels; they are in neither Korea's figure nor the total.",
    );
    expect(imports.limits).toContain(AU_THRESHOLD);
    expect(method).toContain(AU_THRESHOLD.replace(/'/g, "’"));
    // The month the threshold changed is the block's like-for-like start, one constant; and no size of what is left out is claimed.
    // Its history only while a figure from before Jul 2020 is shown (AU_QUARTERS_SHIPPED on: the test below).
    expect(AU_THRESHOLD_BEFORE).toBe(`Before ${monthLabel(IMPORT_FIRST_MONTH.AU)} the threshold was A$250 for sea and air cargo and A$1,000 for postal items.`);
    expect(auTexts).not.toMatch(/Before Nov 2005|A\$250/);
    expect([panel, read("lib/kbeauty/importRules.ts").split("export const AU_THRESHOLD")[1], ...imports.limits].join(" ")).not.toMatch(/(under|less than) 1% of|A\$250 or less until/);
    // 5489.0 is cited as the edition read (2018), never as "released 2 Apr 2026" — the date of its appendix workbook.
    expect([read("lib/kbeauty/importRules.ts"), read("lib/kbeauty/aboutData.ts")].join(" ")).not.toMatch(/Methods,? \(?(released )?2 Apr 2026/);
    // Its months: the cadence from the data, never a month written by hand — but for the Table 92 check's, from its constant.
    expect(imports.cadence).toContain("(Australia's file at 21:30 KST, downloaded only when it has changed)");
    expect(AU_TABLE92_CHECKED_THROUGH).toBe("2026-04");
    // A month with an HS 3304 item withheld is not shown, whatever the restriction withholds — the item's code or its country —
    // so no other line says shown shares may lack restricted items; only months after the one checked wait, and a restated
    // earlier month is shown once its file is stored.
    const table92 = `Australia's newest months, until checked: a month in which the ABS withheld an HS 3304 item for confidentiality is not shown, since an item withheld leaves SITC 553.20, or its country, for the months it covers, and neither the file nor the check against the ABS's own total shows the gap; so a new month is shown only once the ABS's list of such items (5368.0, Table 92) has been checked for it, so far through ${monthLabel(AU_TABLE92_CHECKED_THROUGH)}. An earlier month that a newer file restates is shown with its new values as soon as the file is stored.`;
    expect(imports.leavesOut).toContain(table92);
    expect(auTexts).not.toMatch(/restricts some commodities|restricts this way|leaves SITC 553\.20 for every country/);
    // (The US's value-per-kg sentence names its own months, Apr 2026 among them: it is the US's, read from the Census Bureau.)
    expect([imports.measures, imports.cadence, ...imports.limits, ...imports.leavesOut.filter((l) => l !== table92)].join(" ").replace(US_UNIT_VALUE_SHIFT, "")).not.toMatch(/Apr 2026|7 Jul 2026/);
    // Its quarterly history is NOT shown (importRules.AU_QUARTERS_SHIPPED): five of its quarters fail the total check (spec §11, 3b).
    // One line says so and why — the quarters outside the band, how far, and the 2017 hole — from the constants, and where its
    // years start instead; the fold below, as the read route calls it (no quarter), draws exactly that.
    expect(AU_QUARTERS_SHIPPED).toBe(false);
    expect([AU_QUARTERS_OUTSIDE, AU_QUARTERS_CHECKED, AU_QUARTERS_OUTSIDE_RATIO]).toEqual([["2006-Q3", "2007-Q3", "2009-Q1", "2009-Q2", "2009-Q3"], 60, [0.989, 0.9895]]);
    expect(auHistorySentence()).toBe(
      "Australia before 2021: its history is the ABS's quarterly file (Jul 2005 – Jun 2020), which is not shown. Checked against the ABS's own totals for SITC group 553 (its Data API), 5 of its 60 quarters, in 2006–2009, fall 1.05% to 1.10% below them, outside the 1% each month of the monthly file must meet, and for May 2017 the ABS withheld subheading 3304.99 (HTISC 3304990023, its only statistical code) from SITC 553.20 for every country, under its confidentiality rules. So Australia's calendar years, its long-run share and the shares that fell over it start in 2021, the first whole year of its months; its 12-month windows, from Jul 2020.",
    );
    expect(imports.leavesOut).toContain(auHistorySentence());
    expect(imports.leavesOut.indexOf(table92)).toBe(imports.leavesOut.indexOf(auHistorySentence()) + 1);
    expect(imports.leavesOut.join(" ")).not.toMatch(/Australia before Jul 2020|or for Australia before Jul 2020 a quarter/);
    expect(imports.leavesOut).toContain(
      "A market without a full 12 published months has no block; a change in share across a declared break, or before a market's first like-for-like month, is not shown; a calendar year with a month not published is not drawn, and a market with no complete calendar year has no chart.",
    );
    {
      // A bank shaped as the stored one: months from Jul 2020 to Apr 2026 (kb_import_obs) — Korea's share rising, the US's and France's not.
      const months: ImportObs[] = [];
      for (let p = "2020-07", i = 0; p <= "2026-04"; p = addMonths(p, 1), i++)
        for (const [partner, value] of [["RKOR", 3 + i / 20], ["USA", 7], ["FRAN", 4]] as const) months.push({ reporter: "AU", partner, period: p, value });
      const v = buildMarketView(marketDecl("AU"), months)!;
      expect(v.years.map((y) => y.label)).toEqual(["2021", "2022", "2023", "2024", "2025"]);
      expect(v.text.longRun).toMatch(/^2021: .* → 2025: /);
      expect(v.prior?.label).toBe("12 months to Apr 2025");
    }
    // 2017: one month published with an HS 3304 item withheld — named once, in that line, never elsewhere.
    expect(IMPORT_WITHHELD_MONTHS).toEqual({ AU: ["2017-05"] });
    expect(AU_WITHHELD_ITEM).toBe("3304990023");
    expect([imports.measures, imports.cadence, ...imports.limits, ...imports.leavesOut.filter((l) => l !== auHistorySentence())].join(" ")).not.toMatch(/2017/);
    expect(panel).not.toMatch(/2017/);
    // Weight: incomplete, not unpublished — the files have a weight column; and no Amazon store read for Australia.
    expect(imports.leavesOut).toContain(
      "Value and weight for Australia: its files carry a weight, but an incomplete one — many rows with a value weigh nothing and most give no quantity — so none is read, and its block has no such row.",
    );
    expect([imports.measures, ...imports.limits, ...imports.leavesOut].join(" ")).not.toMatch(/Australia[^.]*(not published|publishes no weight)/);
    expect(imports.leavesOut).toContain("Amazon top 100 for Australia: the board reads no Amazon Australia store, so its block has no Amazon line.");
    expect(IMPORT_AMAZON_STORES.AU).toEqual([]);
    // Re-imports count in the total, never ranked.
    expect(imports.leavesOut.join(" ")).toContain("Australia's re-imports and unknown-country codes count in the total but are never ranked or named.");
    expect(method).toContain("Japan’s special areas, the EU’s special codes (stores and provisions, high seas, countries not specified) and Australia’s re-imports count in the total but are never ranked.");
    expect(noAu).toContain("Japan’s special areas and the EU’s special codes (stores and provisions, high seas, countries not specified) count in the total but are never ranked.");
  });

  it("once Australia's quarterly history is shown (AU_QUARTERS_SHIPPED on), the Reference and the Method describe it, and the fold draws it from 2006", async () => {
    vi.resetModules();
    vi.doMock("../importRules", async (orig) => ({ ...(await orig<typeof import("../importRules")>()), AU_QUARTERS_SHIPPED: true }));
    try {
      const about = await import("../aboutData");
      const { ImportMethod: Method } = await import("@/components/kbeauty/ImportSharePanel");
      const imports = about.ABOUT_THE_DATA.find((s) => s.id === "imports")!;
      const method = renderToStaticMarkup(createElement(Method, { weighed: true, usWeighed: true, au: true })).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
      expect(imports.measures).toContain("monthly from Jul 2020, and by calendar quarter from Jul 2005 to Jun 2020, the quarters giving calendar years only; coded in SITC, not HS");
      expect(imports.measures).toContain(
        "Australia from Nov 2005, when its threshold for sea and air cargo, under which imports are left out, rose to A$1,000, as postal items' already was, its 12-month windows from Jul 2020, where its months start)",
      );
      expect(imports.cadence).toContain("Its quarterly history (Jul 2005 – Jun 2020) is a file frozen since 2022, not replaced when the ABS revises. ");
      expect(imports.cadence).not.toMatch(/is fixed/);
      expect(imports.leavesOut).toContain(
        "A market without a full 12 published months has no block; a change in share across a declared break, or before a market's first like-for-like month, is not shown; a calendar year with a month not published, or for Australia before Jul 2020 a quarter, is not drawn, and a market with no complete calendar year has no chart.",
      );
      // What the fold does with it (importShare: calendarYearShares, gainedOnYearBefore, the long run): only the 12-month windows wait for
      // the months. The line once said no change in share reached before Jul 2020, while the readout gave one for every year from 2007 (r3).
      const history =
        "Australia before Jul 2020: its history is by calendar quarter, so it gives calendar years only, from 2006 (2005, a half year, is not drawn). Its 12-month windows, and so the change in share beside its headline figure, start with its months in Jul 2020; its calendar years, with each one's change on the year before in the chart's readout, and its long-run share and the shares that fell over it, run from 2006.";
      expect(imports.leavesOut).toContain(history);
      // 2017 on its own line, right after it, from the constant; the not-shown line is gone.
      const withheld = about.auWithheldSentence()!;
      expect(withheld).toBe(
        "Australia's 2017: for May 2017 the ABS withheld subheading 3304.99 (HTISC 3304990023, its only statistical code: beauty, skin-care and sun preparations other than lip, eye, nail and powder ones) from SITC 553.20 for every country, under its confidentiality rules, so its April–June quarter, and the year, are incomplete: 2017 is not drawn, and no change in share is shown to or from it.",
      );
      expect(imports.leavesOut.indexOf(withheld)).toBe(imports.leavesOut.indexOf(history) + 1);
      expect(imports.leavesOut).not.toContain(about.auHistorySentence());
      expect(method).toContain("monthly from Jul 2020, and before that by calendar quarter, which gives calendar years only. They are coded in SITC");
      expect(method).toContain("the US from Jan 2010; Australia from Nov 2005, after its threshold last changed, with its 12-month windows from Jul 2020, where its months start; and never across");
      // The threshold's history with the figures it applies to, in the Method's Threshold line and the Reference's limits.
      const threshold = `${AU_THRESHOLD} Before Nov 2005 the threshold was A$250 for sea and air cargo and A$1,000 for postal items.`;
      expect(imports.limits).toContain(threshold);
      expect(imports.limits).not.toContain(AU_THRESHOLD);
      expect(method).toContain(threshold.replace(/'/g, "’"));
    } finally {
      vi.doUnmock("../importRules");
      vi.resetModules();
    }
    expect(firstWholeYear(marketDecl("AU"), 0)).toBe(2006);
    {
      // The fold, given the quarters (it holds the history's path whatever the switch): a bank shaped as the stored one —
      // quarters from the Sep quarter 2005 to the Jun quarter 2020 (kb_import_qtr), months from Jul 2020 to Apr 2026.
      const AU = marketDecl("AU");
      const quarters: ImportQtrObs[] = [];
      for (let y = 2005; y <= 2020; y++)
        for (let q = 1; q <= 4; q++) {
          if ((y === 2005 && q < 3) || (y === 2020 && q > 2)) continue;
          const i = (y - 2005) * 4 + q;
          for (const [partner, value] of [["RKOR", 1 + i / 10], ["USA", 20], ["FRAN", 10 + (i % 3)]] as const) quarters.push({ reporter: "AU", partner, quarter: `${y}-Q${q}`, value });
        }
      const months: ImportObs[] = [];
      for (let p = "2020-07", i = 0; p <= "2026-04"; p = addMonths(p, 1), i++)
        for (const [partner, value] of [["RKOR", 3 + i / 20], ["USA", 7], ["FRAN", 4]] as const) months.push({ reporter: "AU", partner, period: p, value });
      const v = buildMarketView(AU, months, quarters)!;
      const drawn = v.years.map((y) => Number(y.label));
      expect(drawn[0]).toBe(2006);
      expect(drawn).toEqual([...Array.from({ length: 11 }, (_, k) => 2006 + k), ...Array.from({ length: 8 }, (_, k) => 2018 + k)]);
      // Each drawn year's change on the year before, from 2007 — but for 2018, whose year before is not drawn.
      const gained = v.years.map((y) => [y.label, gainedOnYearBefore(v, y) !== null]);
      expect(gained.filter(([, g]) => g).map(([l]) => l)).toEqual(drawn.filter((y) => y > 2006 && y !== 2018).map(String));
      expect(v.text.longRun).toMatch(/^2006: .* → 2025: /);
      expect(v.fell?.find((f) => f.span === "long")?.from).toBe("2006");
      // The headline's change: the 12 months to Apr 2026 on those to Apr 2025; with the months cut to Jun 2021, the first
      // window (Jul 2020 – Jun 2021) has no window a year before it, and no quarter stands in for one.
      expect(v.prior?.label).toBe("12 months to Apr 2025");
      const first = buildMarketView(AU, months.filter((r) => r.period <= "2021-06"), quarters)!;
      expect([first.latest.label, first.prior, first.text.change]).toEqual(["12 months to Jun 2021", null, null]);
    }
  });

  it("states Korea's share's new rows once — the long-run share, the shares that fell and the Amazon row — from the constants that decide them", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    // "Long-run share", never "The long run": that is Exports' Korea Customs view since 2002 (the customs entry's term).
    expect(imports.measures).toContain(
      "Long-run share: Korea's share and rank in the first and the newest calendar year drawn, with each year's change on the year before in the chart's readout. ",
    );
    expect(imports.measures).not.toMatch(/[Tt]he long run/);
    const panelRaw = read("components/kbeauty/ImportSharePanel.tsx");
    expect(panelRaw).toContain('<b className="mr-1 font-semibold uppercase tracking-wider text-text-faint">Long-run share</b>');
    expect(panelRaw).toContain('<b className="font-medium text-text-dim">Long-run share</b>');
    expect(panelRaw).not.toMatch(/>Long run</);
    expect(FELL_MAX).toBe(3);
    expect(FELL_MIN_PP).toBe(0.1);
    expect(imports.measures).toContain(
      "Shares that fell most: the other origins whose printed share fell most over the same two years as the long-run share and over the latest 12 months against a year earlier — up to 3, more only where a printed tie falls at the cut, none under 0.1pp — from the same windows and printed shares as Korea's. ",
    );
    // The stores, from the declaration: never the UK's, and the EU-27's three each on a line of its own.
    expect(imports.measures).toContain(
      "Amazon top 100: K-brand slots in the board's own read of the Amazon Best Sellers Beauty top 100 (Amazon Best Sellers lists) — Japan's store for Japan; Germany's, France's and Spain's stores for the EU-27; the US's store for the US — each store on its own line: the mean over the days read in the 7 days to its newest read day, with their number when fewer.",
    );
    expect(IMPORT_AMAZON_STORES).toEqual({ JP: ["JP"], EU27: ["DE", "FR", "ES"], US: ["US"], AU: [] });
    // The view's header says the two bases once, and its Limit that nothing here is set against Korea's export figures.
    const panel = read("components/kbeauty/ImportSharePanel.tsx").replace(/\s+/g, " ");
    expect(panel).toContain("Korean-origin goods: made in Korea, not necessarily a K-brand's; K-brands made abroad are not counted. {AMAZON_ROWS_NOTE}");
    // One term per concept (amazonTerms): "K-brand", never "Korean brand".
    expect(panel).not.toMatch(/Korean brand/);
    expect(panel).toContain("Not reconciled with Korea’s export figures, and never divided by them.");
    expect(panel).toContain("Amazon Japan for Japan; Amazon Germany, France and Spain for the EU-27, one line each, never summed; Amazon US for the US.");
    // What a falling share means: the blocks' own Reads-as sentence, with no block's denominator — Japan's and the US's
    // ("all other origins") and the EU-27's ("all other non-EU origins") differ, and the one Reference line covers all three.
    const fell = fellReadsAs("the other imports in that importer's total");
    expect(fell).toBe("A falling share means that origin's imports grew more slowly, or fell more, than the other imports in that importer's total; it does not show where buyers switched.");
    expect(imports.limits).toContain(fell);
    expect(imports.limits.join(" ")).not.toMatch(/that origin's imports[^.;]*all other (non-EU )?origins/);
    const view = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
    expect(view.markets.find((m) => m.reporter === "JP")!.text.fellReadsAs).toBe(fellReadsAs("imports from all other origins combined"));
    expect(view.markets.find((m) => m.reporter === "EU27")!.text.fellReadsAs).toBe(fellReadsAs("imports from all other non-EU origins combined"));
    expect(fell).not.toMatch(/took share|at the expense|displac|lost to/i);
    expect(imports.limits).toContain(
      "Amazon rows count K-brands, wherever their goods are made — not the goods made in Korea that the import rows count; each store is read on its own, and its slots are listings, not units, revenue or market share. A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
    );
    // The Amazon row's omissions, from the constants that decide them (importShelf.amazonLines): a stale or unread
    // store has no line; a thin week keeps its level, with its days counted, and loses only the change (the
    // Overview's own gate, overview.shelfWindows).
    expect([SHELF_STALE_DAYS, WINDOW_OK_DAYS, SHELF_WINDOW_DAYS]).toEqual([3, 4, 7]);
    expect(imports.leavesOut).toContain(
      "Amazon top 100: a store with no read, or one whose newest read is 3 days or more behind the list's newest day, has no line; its 30-day change is left out wherever the Overview leaves it blank, as when either week has fewer than 4 of its 7 days read (Amazon Best Sellers lists). Amazon UK has no line: the UK has no import block.",
    );
    // One name per thing: the Reference's bare "On Amazon" is Companies' On Amazon · last 30 days (a lane read on fewer than
    // 14 days of its 30 is not shown there), so this row is never called that — its own gates are the Overview's.
    expect(AMAZON_ROW_LABEL).toBe("Amazon top 100 · K-brands, wherever made (the board's own daily read)");
    expect([imports.measures, ...imports.limits, ...imports.leavesOut].join(" ")).not.toMatch(/On Amazon/);
    expect(panelRaw).not.toMatch(/On Amazon/);
    const amazon = ABOUT_THE_DATA.find((s) => s.id === "amazon")!;
    expect(amazon.leavesOut.join(" ")).toContain(`a lane with fewer than ${MIN_HISTORY_DAYS} days read is not shown in Who holds the K-beauty shelf or On Amazon,`);
    // And the Amazon entry names this view among what it feeds.
    expect(amazon.feeds).toContain("Exports — Korea's share (its Amazon top 100 rows)");
  });

  it("states row C — value and weight — once: what it measures, its two limits and what it leaves out, from the constants and the fold that decide them", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    expect(WEIGHT_ROW_LABEL).toBe("Value and weight");
    expect(imports.measures).toContain(
      "Value and weight: imports from Korea over the latest 12 months against the same months a year earlier — the growth of their value, of their weight and of their value per kg, the same value-per-kg growth for all other origins in that importer's count combined (its total less Korea; for the EU-27, imports from outside the EU less Korea's), and Korea's share by weight beside its share by value. Each value and value-per-kg growth rate is of the importer's own yen, euros or dollars, as the row names, and is never converted. ",
    );
    // The US's weight is a second call, not the same one: said, with the check that pairs it with the values.
    expect(imports.measures).toContain(
      "Weight is the kilograms each importer publishes beside the value: for Japan from the same e-Stat files, for the EU-27 from the same Comext call (quantity in hundreds of kilograms), and for the US from a second call to the Census Bureau's API, by ten-digit line summed to HS 3304, whose values must add up to the first call's month by month, or that month has no weight. ",
    );
    // A unit value, not a price: what moves it (the values are CIF, each in its own currency), and what row C sets beside
    // what — the change beside all other origins combined, and the share by weight beside the share by value — never one
    // named origin or another market. Why no level is the leaves-out line's alone: an omission is listed once.
    expect(UNIT_VALUE_LIMIT).toBe(
      "Value per kg is a unit value, not a price: it moves with the mix of products inside HS 3304 as well as with prices, freight and exchange rates (Japan's, the EU-27's and the US's values are CIF), and most of Korea's value sits under HS 3304.99, 'other' (in 2025: the EU 88%, in one line; the US 78%, in two, 75% in its residual line alone; Japan 70%, in two), so a change of mix inside a line cannot be seen. Korea's change is set only beside that of all other origins in the importer's count combined, in the same market over the same months — never beside one named origin or another market — and its share by weight beside its share by value says only whether its goods carry more or less value per kg than that market's imports as a whole, themselves a mix of different products.",
    );
    expect(imports.limits).toContain(UNIT_VALUE_LIMIT);
    expect(UNIT_VALUE_LIMIT).not.toMatch(/never across origins|No level/);
    // The shares behind it, each named with its basis and period — 2025's printed, a whole year that stays true as the windows move.
    const rules = read("lib/kbeauty/importRules.ts").replace(/\s*\n\s*\*\s*/g, " ");
    expect(rules).toContain("together 78.8% in 2024, 77.9% in 2025 and 82.0% in Jan–Aug 2026, 3304.99.50 alone 74.2%, 75.0% and 75.2%");
    expect(rules).toContain("78.6%, 77.7% and 81.9%, and 73.9%, 74.9% and 75.2%");
    expect(rules).toContain("87.1% in 2024, 88.5% in 2025 and 92.6% in Jan–Jul 2026");
    // The EU's printed 88% follows from its unrounded 2025 figure (88.38%), recorded with the sums it was computed from.
    expect(rules).toContain("€942,600,033 of €1,066,520,021 in 2025 = 88.38%, printed 88%");
    expect(Math.round((942_600_033 / 1_066_520_021) * 10_000) / 100).toBe(88.38);
    expect(rules).toContain("69.1% in 2024, 70.3% in 2025 and 76.9% in Jan–Aug 2026");
    // The US's and Japan's, recomputed from the captured answers at line level: Korea's 2025 value under 3304.99, of its 3304.
    const usLines = JSON.parse(readImportFixture(censusHs10FixtureName(2025))) as string[][];
    const usKr = usLines.slice(1).filter((r) => r[0] === "5800");
    const usSum = (pred: (line: string) => boolean) => usKr.filter((r) => pred(r[4])).reduce((a, r) => a + Number(r[1]), 0);
    const usAll = usSum(() => true);
    expect(Math.round((usSum((l) => l.startsWith("330499")) / usAll) * 100)).toBe(78);
    expect(Math.round((usSum((l) => l === "3304995000") / usAll) * 100)).toBe(75);
    expect(new Set(usKr.map((r) => r[4]).filter((l) => l.startsWith("330499")))).toEqual(new Set(["3304991000", "3304995000"]));
    const [jpHead, ...jpRows] = readImportFixture(estatFixtureName(2025)).split(/\r?\n/).filter(Boolean);
    const col = jpHead.split(",").indexOf("Value-Year");
    const jpKr = jpRows.map((l) => l.split(",")).filter((r) => r[2].startsWith("'3304") && r[3] === "103");
    const jpSum = (pred: (line: string) => boolean) => jpKr.filter((r) => pred(r[2])).reduce((a, r) => a + Number(r[col]), 0);
    expect(Math.round((jpSum((l) => l.startsWith("'330499")) / jpSum(() => true)) * 100)).toBe(70);
    expect(new Set(jpKr.map((r) => r[2]).filter((l) => l.startsWith("'330499")))).toEqual(new Set(["'330499010'", "'330499090'"]));
    // The US's weight starts in Jan 2020, as the parser's rule has it — the month the tariff schedule gave HS 3304's lines a unit of quantity.
    expect(US_KG_FROM).toBe("2020-01");
    // Named as what it is — the tariff schedule's quantity in kilograms — since the same API serves shipping weights for every
    // month, for air and vessel arrivals only; those are not used.
    expect(imports.limits).toContain(
      "The US weight is its quantity in kilograms, the tariff schedule's unit of quantity, published from Jan 2020, when the schedule gave HS 3304's lines that unit where they had none (CBP publication 0866-0319); the API reports zero before then. The Census Bureau's shipping weights, recorded only for goods arriving by air or vessel, are not used.",
    );
    expect(imports.limits.join(" ")).not.toMatch(/US weight is published/);
    expect(rules).toContain('changed from "X" (none) to kg — CBP OPA publication 0866-0319');
    // The omission, pinned to the fold: on the US answers with weight from US_KG_FROM, the first window with row C ends 23 months later.
    const left = imports.leavesOut.find((l) => l.startsWith("Value and weight:"))!;
    expect(left).toBe(
      "Value and weight: a market's row is left out unless Korea's change in share is shown and every month of both 12-month windows has a weight for Korea and for the total — so for the US it starts with the 12 months to Dec 2021.",
    );
    // Each fact once: the US weight's start month is the limit's, the reason for no level the leaves-out line's.
    const all = [imports.measures, ...imports.limits, ...imports.leavesOut];
    expect(all.filter((t) => t.includes("Jan 2020") && /weight|kilograms/.test(t))).toHaveLength(1);
    expect(all.filter((t) => /would compare different products/.test(t))).toHaveLength(1);
    const us = censusFixtureRows().map((r) => ({ ...r, kg: r.period >= US_KG_FROM ? r.value / 20 : null }));
    expect(buildMarketView(marketDecl("US"), us.filter((r) => r.period <= "2021-12"))!.weight!.span).toBe("12 months to Dec 2021");
    expect(buildMarketView(marketDecl("US"), us.filter((r) => r.period <= "2021-11"))!.weight).toBeNull();
    // No level, said once — and the payload has none. All three value at CIF, so between markets it is the currencies and the
    // rules for recording trade (what each counts, its thresholds) that differ, not the valuation basis.
    expect(imports.leavesOut).toContain(
      "A value or a value per kg in yen, euros or dollars: the value-and-weight row gives growth rates and shares only, since a level set beside another origin's or another market's would compare different products, and between markets different currencies and rules for recording trade.",
    );
    const view = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
    // Every block but Australia's, whose weight is never read (its own leaves-out line, below).
    expect(view.markets.map((m) => [m.reporter, Boolean(m.weight)])).toEqual([
      ["JP", true],
      ["EU27", true],
      ["US", true],
      ["AU", false],
    ]);
    expect(JSON.stringify(view.markets.map((m) => m.weight))).not.toMatch(/"kg"|"value"|¥|€|\$/);
    // "Price" only to say what value per kg is not; never premium, repricing, discounting, tariffs or transfer prices.
    const weightLines = [imports.measures, UNIT_VALUE_LIMIT, left, ...imports.leavesOut.filter((l) => l.startsWith("A value or a value per kg"))];
    for (const t of weightLines) expect(t.replace(/not a price|as well as with prices/g, "")).not.toMatch(/\bpric|premium|repric|discount|tariff|transfer/i);
    // The view's Method says the same, in a paragraph of its own that row C's tail opens — never "Weight" alone, which this
    // view's Method once kept out (no Korean export figure, not even as a weight).
    const panel = read("components/kbeauty/ImportSharePanel.tsx");
    expect(panel).toMatch(/<p\s+id=\{METHOD_WEIGHT_ID\}\s+tabIndex=\{-1\}\s+className="[^"]*"\s*>\s*<b className="font-medium text-text-dim">Value and weight<\/b>/);
    // A programmatic focus target (the tail moves focus there): no browser ring over its first letters — the tail's own, set off.
    expect(panel).toContain('className="rounded-sm focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-accent-2"');
    // Said only where a block has row C; otherwise the Method's Rules are production's, word for word.
    expect(panel).toMatch(/\{weighed && \(\s*<p\s+id=\{METHOD_WEIGHT_ID\}/);
    expect(panel).toContain('"Shares only — no value is shown, so no currency is converted."');
    // Why no level: a level would compare different products — not because value per kg moves with the mix.
    expect(panel.replace(/\s+/g, " ")).toContain("It moves with the mix of products inside HS 3304 as well as with prices, freight and exchange rates (the row’s values are CIF). No level is printed, since a level beside another origin’s or market’s would compare different products: Korea’s change is set only beside that of all other origins in the importer’s count combined, in the same market over the same months, never beside one named origin or another market;");
    // Row C's growth rates are of the importer's own currency, said where the row is described — as the row names it.
    expect(panel.replace(/\s+/g, " ")).toContain("Each value and value-per-kg growth rate is of the importer’s own yen, euros or dollars, as the row names, and is never converted. Value per kg divides value by weight, for Korea and for all other origins in that importer’s count combined (its total less Korea; for the EU-27, imports from outside the EU less Korea’s).");
    // The share pair's caveat, as the Reference's limit has it: the market's imports are a mix of products too.
    expect(panel.replace(/\s+/g, " ")).toContain("than that market’s imports as a whole, themselves a mix of different products.");
    // Both of row C's omission rules, as the Reference's leaves-out line gives them.
    expect(panel.replace(/\s+/g, " ")).toContain("The row is shown only where Korea’s change in share is, and is left out unless every month of both windows has a weight for Korea and for the total.");
    expect(panel).not.toMatch(/compared only for one origin in one market/);
    expect(panel).toContain("{UNIT_VALUE_NOT_PRICE}");
    expect(panel).toMatch(/<MethodLink to=\{METHOD_WEIGHT_ID\}>\{weight\.tail\}<\/MethodLink>/);
    expect(panel).toContain("<details id={METHOD_ID}>");
    expect(panel).not.toMatch(/>Weight</);
    // The US value is the HS4 call's; only its weight is from the ten-digit lines, and only in months they add up (importSource.withCensusKg).
    expect(panel.replace(/\s+/g, " ")).toContain("the US’s value from the Census Bureau’s HS 3304 figures and its weight, from {monthLabel(US_KG_FROM)}, from a second call by ten-digit line whose values must add up to the first call’s month by month, or that month has no weight — so a US change is first possible on the 12 months to {monthLabel(addMonths(US_KG_FROM, 23))}.");
    expect(panel).not.toMatch(/the US’s from the Census Bureau’s figures by ten-digit line/);
    expect(UNIT_VALUE_NOT_PRICE).toBe("Value per kg is a unit value, not a price.");
    // Row C in the row text's own tone, no hue: neither movementText nor a tone class in its block.
    const rowC = panel.slice(panel.indexOf("{weight && ("), panel.indexOf("{amazon && keepTogetherIn("));
    expect(rowC).not.toMatch(/movementText|MOVEMENT_TONE|text-up|text-down|caution|tradable/);
  });

  it("states the US related-party share as one fact line — three shares from the Census Bureau's file, their basis, and no reading of them", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    // Transcribed from rp_naics6_2021_to_2025.csv (NAICS 325620, 2025, imports): the shares the line prints follow from them.
    expect(US_RELATED_PARTY.korea).toEqual({ total: 2_004_142_160, related: 130_580_402 });
    expect(US_RELATED_PARTY.france).toEqual({ total: 3_536_677_933, related: 1_931_143_118 });
    expect(US_RELATED_PARTY.all).toEqual({ total: 15_609_999_808, related: 5_855_652_148 });
    expect((US_RELATED_PARTY.korea.related / US_RELATED_PARTY.korea.total) * 100).toBeCloseTo(6.52, 2);
    expect((US_RELATED_PARTY.france.related / US_RELATED_PARTY.france.total) * 100).toBeCloseTo(54.6, 1);
    expect((US_RELATED_PARTY.all.related / US_RELATED_PARTY.all.total) * 100).toBeCloseTo(37.51, 2);
    // Each origin's mix inside NAICS 325620 (Census API imports/hs, CON_VAL_YR, 2025): Korea's HS 3304 is 89.7% ("about
    // 90%"); France's is 28.1% ("about 30%") and its perfume (HS 3303) 69.7% ("about 70%") — so France's 54.6% is not
    // set beside Korea's as if the two lines held the same goods.
    expect(US_RELATED_PARTY.mix).toEqual({ korea: { hs3304: 1_798_710_386 }, france: { hs3304: 992_530_909, hs3303: 2_463_759_516 } });
    expect((US_RELATED_PARTY.mix.korea.hs3304 / US_RELATED_PARTY.korea.total) * 100).toBeCloseTo(89.75, 2);
    expect((US_RELATED_PARTY.mix.france.hs3304 / US_RELATED_PARTY.france.total) * 100).toBeCloseTo(28.06, 2);
    expect((US_RELATED_PARTY.mix.france.hs3303 / US_RELATED_PARTY.france.total) * 100).toBeCloseTo(69.66, 2);
    const line = relatedPartySentence();
    expect(imports.limits).toContain(line);
    // It leads with the measure and names each share's own denominator — the imports FROM that origin — so no figure
    // reads as an origin's share of all related-party imports (Korea's would be 2.2%, France's 33.0%).
    expect(line).toBe(
      "The share of each origin's US imports traded between related parties (related through, among other ties, 5% or more of the voting shares, as importers flag each entry), from the Census Bureau's related-party trade data: perfumes, make-up and toiletries (NAICS 325620, imports for consumption at customs value), 2025: 6.5% of imports from Korea, 54.6% of those from France and 37.5% of those from all countries. Annual; shares computed by Mooboard. On the same customs-value basis, HS 3304 is about 90% of Korea's NAICS 325620 and about 30% of France's, where perfume (HS 3303) is about 70%; NAICS 325620 is not the HS 3304 series above and is never combined with it.",
    );
    expect((US_RELATED_PARTY.korea.related / US_RELATED_PARTY.all.related) * 100).toBeCloseTo(2.23, 2);
    expect(line).not.toMatch(/2\.2%|33\.0%/);
    // Shares only: no value, and no reading of what a share means for prices.
    expect(line).not.toMatch(/\$|bn\b|mn\b|arm's-length|arm’s-length|transfer pric|priced|tariff|premium/i);
    // In the Reference only: never on the view, never beside the US block's import figures.
    expect(read("components/kbeauty/ImportSharePanel.tsx")).not.toMatch(/related-party|relatedParty|325620/i);
    expect(read("lib/kbeauty/importShare.ts")).not.toMatch(/related-party|relatedParty|325620/i);
  });

  it("lists what Korea's share leaves out, each line pinned to what decides it — and no figure for any of them", () => {
    const imports = ABOUT_THE_DATA.find((s) => s.id === "imports")!;
    const line = (start: string) => imports.leavesOut.find((l) => l.startsWith(start))!;
    // The UK: no block is declared for it.
    expect(IMPORT_MARKETS.map((m) => m.reporter)).toEqual(["JP", "EU27", "US", "AU"]);
    expect(line("The United Kingdom:")).toContain("to the country they were dispatched from, not where they were made");
    // EU members: the EU-27 is one block, from the extra-EU aggregate.
    expect(IMPORT_MARKETS.filter((m) => m.source === "comext").map((m) => m.reporter)).toEqual(["EU27"]);
    expect(line("EU members one by one:")).toBe(
      "EU members one by one: goods from outside the EU are credited to the member where they clear customs, which need not be where they are sold, so a single member's figures do not show what it buys; the EU-27 is shown as one unit.",
    );
    // Japan's supply share: the view has no such field, and the line gives no figure or range.
    const supply = line("A share of Japan's total supply");
    // The two gaps no public figure sizes — the survey's coverage, and producer prices against border values — named,
    // not the consumption tax, which can be taken out; and no threshold number METI's own pages did not confirm.
    expect(supply).toBe(
      "A share of Japan's total supply (production plus imports, less exports): METI's monthly production survey for cosmetics covers only makers above a staff threshold and values sales at producer prices, tax included, while trade is valued at the border; the board has no source that sizes either gap, so the ratio cannot be pinned down.",
    );
    const view = buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-07T00:00:00Z"), source: "fixture", provisioned: false });
    expect(JSON.stringify(view)).not.toMatch(/supply|production|METI/i);
    // The ODM line: Cosmax's own declaration says its export line ends at 2Q25 (companyHistory/cosmax.ts).
    const odm = line("Korean ODMs' direct exports");
    const cosmax = COMPANY_HISTORIES.find((r) => r.companyId === "cosmax")!.series.find((x) => x.id === "cosmax.parent.exports")!;
    expect(cosmax.throughQuarter).toBe("2025-Q2");
    expect(odm).toContain("Cosmax has not disclosed its parent company's split of sales in Korea and abroad after 2Q25");
    expect(odm).toContain("Cosmax's (to 2Q25) and Kolmar Korea's own sales abroad are in Companies' 10-year view.");
    expect(COMPANY_HISTORIES.find((r) => r.companyId === "kolmar-korea")!.series.some((x) => x.id === "kolmar-korea.parent.abroad" && x.compared)).toBe(true);
    // Retail share: named once, here, and estimated nowhere.
    expect(line("A share of retail sales")).toBe("A share of retail sales ('penetration'): no official statistic measures it, and the board does not estimate one.");
    for (const f of ["components/kbeauty/ImportSharePanel.tsx", "lib/kbeauty/importShare.ts", "lib/kbeauty/importShelf.ts", "lib/kbeauty/importChart.ts"]) {
      expect(read(f), f).not.toMatch(/penetration|headroom|room to grow|runway/i);
    }
    // Reasons only: no figure in any of these lines (the Amazon line's thresholds are rules, not figures).
    for (const l of [line("The United Kingdom:"), line("EU members one by one:").replace("EU-27", "EU"), supply, line("A share of retail sales")]) expect(l, l).not.toMatch(/\d/);
    expect(odm.replace(/2Q25|10-year/g, "")).not.toMatch(/\d/);
  });

  it("prints no template placeholder — every {name} in a sentence is filled", () => {
    for (const s of ABOUT_THE_DATA) {
      for (const text of [s.name, s.feeds, s.measures, ...(s.readings ?? []), s.cadence, ...s.limits, ...(s.leavesOut ?? []), ...(s.notice ? [s.notice] : [])]) expect(text, s.id).not.toMatch(/\{[A-Za-z_][\w.]*\}|\$\{/);
    }
  });

  it("states the price cut-off and cache as the code has them", () => {
    const yahoo = ABOUT_THE_DATA.find((s) => s.id === "yahoo")!;
    expect(KRX_CLOSED_BY_KST_MINUTES).toBe(17 * 60);
    expect(yahoo.cadence).toContain("17:00 KST");
    const maxAge = Number(/s-maxage=(\d+)/.exec(equityIndexCacheControl(Date.UTC(2026, 9, 1, 0, 0)))![1]);
    expect(maxAge).toBeLessThanOrEqual(6 * 3600);
    expect(yahoo.cadence).toContain("at most six hours");
    expect(equityIndexCacheControl(Date.UTC(2026, 9, 1, 0, 0))).toContain("stale-while-revalidate=");
    expect(yahoo.cadence).toContain("an older copy, labelled with its own close date, may show while it refreshes");
    expect(read("lib/hooks.ts")).toMatch(/refetchInterval: 60_000/);
  });

  it("says where each source is read, the Companies tab and the Overview tiles included", () => {
    const feeds = (id: string) => ABOUT_THE_DATA.find((s) => s.id === id)!.feeds;
    expect(feeds("revenue")).toBe("Companies; the Overview's Companies tile");
    expect(feeds("yahoo")).toMatch(/^Companies .*USD\/KRW for every company figure.*the Overview's Stocks and Companies tiles/);
    expect(feeds("customs")).toMatch(/Companies .*the Overview's Exports and Companies tiles and its exports-and-shelf rows/);
    expect(feeds("amazon")).toMatch(/the Overview's Shelf and Brands tiles and its exports-and-shelf rows/);
    for (const s of ABOUT_THE_DATA) expect(s.feeds, s.id).not.toMatch(/cross-check/);
  });

  /** The Companies tab's revenue dataset, restated from companyDrivers.ts: each fact pinned to the records. */
  it("states the company revenue records as companyDrivers.ts declares them", () => {
    const rev = ABOUT_THE_DATA.find((s) => s.id === "revenue")!;
    expect(COMPANY_DRIVERS).toHaveLength(14);
    expect(rev.measures).toContain("each of the 14 core listed names");
    const byPeriod: Record<string, string[]> = {};
    for (const d of COMPANY_DRIVERS) (byPeriod[`${d.current.label} against ${d.prior.label}`] ??= []).push(d.companyId);
    expect(Object.keys(byPeriod).sort()).toEqual(["2Q26 against 2Q25", "3Q26 against 3Q25", "H1 2026 against H1 2025"]);
    expect(byPeriod["2Q26 against 2Q25"]).toEqual(["apr"]);
    expect(byPeriod["3Q26 against 3Q25"]).toEqual(["dalba-global", "clio", "ifamily-sc", "manyo", "silicon2", "amorepacific", "lg-hnh", "cosmax", "kolmar-korea", "cosmecca", "cnc-intl", "genic"]);
    expect(rev.measures).toContain("3Q26 against 3Q25 for d'Alba, CLIO, iFamily SC, Manyo, Silicon2, Amorepacific, LG H&H, Cosmax, Kolmar Korea, Cosmecca, C&C International and Genic; 2Q26 against 2Q25 for APR, which discloses regions by quarter; H1 2026 against H1 2025 for VT, which discloses regions only for the half-year");
    // The reviewed dates the cadence names: the second pass, and the 3Q26 re-derivation for exactly the 3Q26 records.
    const reviewed = (day: string) => COMPANY_DRIVERS.filter((d) => d.reviewed === day).map((d) => d.companyId);
    expect(new Set(COMPANY_DRIVERS.map((d) => d.reviewed))).toEqual(new Set(["2026-10-01", "2026-11-21"]));
    expect(reviewed("2026-11-21")).toEqual(byPeriod["3Q26 against 3Q25"]);
    expect(rev.cadence).toContain("re-derived independently from the same filings in a second pass on 2026-10-01");
    expect(rev.cadence).toContain("the 3Q26 records (d'Alba, CLIO, iFamily SC, Manyo, Silicon2, Amorepacific, LG H&H, Cosmax, Kolmar Korea, Cosmecca, C&C International, Genic) were tied to each income statement and re-derived on 2026-11-21");
    // Every record held off 3Q26 is named with its reason; every other record is on 3Q26.
    const notMoved = rev.leavesOut.find((x) => x.startsWith("Periods not moved to 3Q26"))!;
    expect(COMPANY_DRIVERS.filter((d) => d.current.label !== "3Q26").map((d) => d.companyId)).toEqual(["apr", "vt"]);
    expect(notMoved).toContain("its 3Q26 quarterly report has no regional split, so APR stays on 2Q26");
    expect(notMoved).toContain("VT discloses regions only for the half-year, so it stays on H1 2026. Every other company is on 3Q26.");
    for (const name of ["APR", "VT"]) expect(notMoved, name).toContain(name);
    for (const id of ["apr", "vt"]) expect(driverById(id)!.current.label, id).not.toBe("3Q26");
    // A record on 3Q26 is not named there.
    for (const d of COMPANY_DRIVERS.filter((x) => x.current.label === "3Q26")) expect(notMoved, d.companyId).not.toContain(d.name.split(" ")[0]);
    // The quarter not yet filed: what it is, the dated method note — the Companies Method list's own sentence — and
    // what a past day is rebuilt from (the vintaged bank, the archive, the first disclosure, the register's dates).
    expect(rev.cadence).toContain("the quarter not yet filed — the oldest quarter not yet on a company's card — is a market reading for its months published through the board month");
    expect(rev.cadence).toContain(QUARTER_METHOD_NOTE);
    expect(QUARTER_METHOD_NOTE).toBe("From 7 Oct 2026, the quarter not yet filed weighs each line by the same base period as the filed comparison beside it; before, by the latest disclosed mix.");
    expect(rev.cadence).toContain(
      "Every export figure is stored with the day it was read, every revenue record is archived unchanged when a new filing replaces it, each record keeps the date of the company's first disclosure of its period, and each event added to the 10-year register keeps the day it was added; " +
        "so the market side of a past day's reading is rebuilt exactly from the stored figures, and its lines and weights from the record and the register as they stood that day. " +
        "A day before 7 Oct 2026 is rebuilt under the current method, not the one then on the board.",
    );
    expect(COMPANY_DRIVERS.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.firstDisclosure.date))).toBe(true);
    expect(COMPANIES_METHOD).toEqual(expect.arrayContaining([QUARTER_METHOD_NOTE, QUARTER_LIMIT]));
    expect(rev.limits).toContain(QUARTER_LIMIT);
    expect(rev.cadence).not.toMatch(/not yet shown on the board|rebuild exactly what|any past day's reading/);
    // Only the market side is exact by itself: no clause, here or in the code that makes the claim, says a reading is
    // rebuilt "exactly" without saying it is the market side (the weights and lines need the archive and the register;
    // a day before the method change is rebuilt under the new one).
    const unqualified = (t: string) => [...t.matchAll(/([^.;:]*)\brebuil\w* exactly/g)].map((m) => m[0]).filter((c) => !/market side/i.test(c));
    expect(unqualified(rev.cadence)).toEqual([]);
    for (const f of ["lib/kbeauty/companyFold.ts", "lib/kbeauty/companyDriversArchive.ts", "app/api/kbeauty/companies/route.ts", "lib/kbeauty/companyDrivers.ts"]) {
      const src = fs.readFileSync(path.join(__dirname, "../../..", f), "utf8").replace(/\n\s*(\*|\/\/)\s?/g, " ");
      expect(unqualified(src), f).toEqual([]);
      expect(src, f).not.toMatch(/any past day's reading can be rebuilt|whole capture/);
    }
    // The limit: the filing of the quarter brings its own base, so its market figure can differ with no restatement.
    expect(QUARTER_LIMIT).toContain("When the company files that quarter, the filed comparison is weighed by that filing's own base period, so its market figure can differ from this one even at all 3 months.");
    expect(QUARTER_LIMIT).not.toMatch(/restate/);
    // One compared line has no weights: the limit says what it is weighed by in that case too.
    expect(QUARTER_LIMIT).toContain("weighed by the base period of the filed comparison beside it (one compared line: its comparator alone).");
    // A DART receipt number starts with its filing date.
    const filed = COMPANY_DRIVERS.flatMap((d) => d.sources)
      .filter((x) => /H1 2026 half-year report/.test(x.where ?? "") && x.url.includes("dart.fss.or.kr"))
      .map((x) => /rcpNo=(\d{8})/.exec(x.url)![1])
      .sort();
    expect(filed.length).toBeGreaterThanOrEqual(10);
    expect([filed[0], filed[filed.length - 1]]).toEqual(["20260811", "20260814"]);
    expect(rev.cadence).toContain("The H1 2026 half-year reports were filed on DART on 11–14 August 2026");
    // The 3Q26 quarterly reports the 3Q26 records cite: 13–16 November 2026.
    const q3 = COMPANY_DRIVERS.flatMap((d) => d.sources)
      .filter((x) => /3Q26 quarterly report/.test(x.where ?? "") && x.url.includes("dart.fss.or.kr"))
      .map((x) => /rcpNo=(\d{8})/.exec(x.url)![1])
      .sort();
    expect([q3[0], q3[q3.length - 1]]).toEqual(["20261113", "20261116"]);
    expect(rev.cadence).toContain("the 3Q26 quarterly reports on 13–16 November 2026, about six weeks after each period ended");
    expect(COMPANY_DRIVERS.filter((d) => d.confidence === "likely").map((d) => d.companyId)).toEqual(["vt"]);
    expect(rev.limits.join(" ")).toContain("from rounded shares for VT");
    // Three figures each rounded to 0.1 can be off by at most 0.15, so by 0.1 as printed (Silicon2: +53.4% = +56.3% − 3.0pp).
    expect(rev.limits).toContain(
      "Each of the identity's three figures (compared revenue growth, market growth, outgrowth) is rounded on its own, so as printed they add up only to within 0.1.",
    );
    expect(COMPANY_DRIVERS.filter((d) => d.regionalSplit === "not_disclosed").map((d) => d.companyId)).toEqual(["ifamily-sc"]);
    expect(rev.limits.join(" ")).toContain("iFamily SC discloses no regional split");
    // The one ODM line not compared with the World is the one the text names.
    const offWorld = COMPANY_DRIVERS.filter((d) => d.kind === "odm").flatMap((d) =>
      d.lines.filter((l) => l.exportLinked && l.mapping !== "none" && l.regions.join() !== "WORLD").map((l) => `${d.companyId}:${l.id}:${l.regions.join("+")}`),
    );
    expect(offWorld).toEqual(["cosmecca:englewood_korea:US"]);
    expect(rev.measures).toContain("Cosmecca's Englewood Lab Korea with exports to the United States");
  });

  it("states the USD/KRW averaging rules as fx.ts has them", () => {
    const yahoo = ABOUT_THE_DATA.find((s) => s.id === "yahoo")!;
    expect(FX_SYMBOL).toBe("KRW=X");
    expect(yahoo.measures).toContain("USD/KRW (KRW=X): the mean of its daily closes over a filing period's months converts every company revenue figure from KRW to USD.");
    expect(MIN_CLOSES_PER_MONTH).toBe(15);
    expect(SPIKE_GUARD).toBe(0.08);
    const limits = [...yahoo.limits, ...(yahoo.leavesOut ?? [])].join(" ");
    expect(limits).toContain("left out until the period has ended, and when any of its months has fewer than 15 closes");
    expect(limits).toContain("more than 8% from its month's median is dropped");
    expect(limits).toContain("not the Bank of Korea's fixing");
  });

  /** The 10-year view's entry, restated from companyHistory/*.ts and companyHistoryFold.ts: each fact pinned. */
  it("states the company histories as the records and the fold have them", () => {
    const h = ABOUT_THE_DATA.find((s) => s.id === "history")!;
    // Link classes: the fold's own words, every class, in order.
    expect(HISTORY_LINK_CLASSES.map((c) => c.id)).toEqual(["shipment", "market", "proxy", "none"]);
    for (const c of HISTORY_LINK_CLASSES) expect(c.text, c.id).toBe(LINK_NOTE[c.id]);
    for (const c of HISTORY_LINK_CLASSES.filter((x) => x.id !== "none")) expect(h.limits, c.id).toContain(`${c.id[0].toUpperCase()}${c.id.slice(1)} link: ${c.text}`);
    expect(h.measures).toContain("shipment, market, proxy or none");
    expect(h.feeds).toContain("Companies › 10-year view");
    expect(h.feeds).toContain(COMPANY_HISTORIES.map((r) => r.name.replace(" Corp", "")).slice(0, 2).join(", "));
    // Review date, from the records.
    const reviewed = Object.fromEntries(COMPANY_HISTORIES.map((r) => [r.companyId, r.reviewed]));
    expect(reviewed).toEqual({ amorepacific: "2026-10-03", "lg-hnh": "2026-10-03", cosmax: "2026-10-02", "kolmar-korea": "2026-10-03" });
    expect(h.cadence).toContain("figures last re-derived on 2026-10-03 (Cosmax's on 2026-10-02)");
    // The bases each record declares.
    const bases = new Set(COMPANY_HISTORIES.flatMap((r) => r.series.map((x) => x.basis)));
    expect(bases).toEqual(new Set(["parent_separate", "dart_consolidated", "ir", "pre_ifrs15"]));
    for (const w of ["separate (별도) note", "consolidated DART note", "IR deck's regions", "before IFRS 15"]) expect(h.measures).toContain(w);
    // The rule's thresholds, from the constants.
    expect(SMALL_LINE_KRW_MN_PER_MONTH).toBe(1000);
    expect(h.limits.join(" ")).toContain("₩1bn a month, ₩3bn a quarter");
    expect(h.limits.join(" ")).toContain(`daily closes from ${FX_HISTORY_FROM}`);
    expect(h.limits.join(" ")).toContain("at least 15 closes a month");
    // Only LG H&H's note states its regions' basis.
    const stated = COMPANY_HISTORIES.filter((r) => r.views.some((v) => /\(stated in the filing\)/.test(v.chip))).map((r) => r.companyId);
    expect(stated).toEqual(["lg-hnh"]);
    expect(h.limits.join(" ")).toContain("only LG H&H's states that regions follow customer location");
    // Never a promise of ten years of comparisons; the extension is not run.
    expect([h.measures, h.cadence, ...h.limits].join(" ")).not.toMatch(/10 years|ten years/i);
    // The comparison stays on the span it was reviewed for, however far back the stored customs months reach.
    expect(CUSTOMS_BANK_FROM).toBe("2016-09");
    expect(h.cadence).toContain("The comparison reads Korea Customs figures from Sep 2016 only, the span it was reviewed for, even where the board stores earlier months.");
    expect(h.cadence).not.toContain("have not been extended back");
  });

  it("names the Silicon2 ranking as one distributor's book, never an Amazon rank or market share", () => {
    const s2 = ABOUT_THE_DATA.find((s) => s.id === "silicon2")!;
    expect(s2.limits.join(" ")).toMatch(/not an Amazon rank and not market share/);
    expect(s2.measures).toMatch(/21 brands, 2022 to 3Q2026/);
    // The step from the last full year to the first quarter is a move like any other, and said to be one.
    expect(s2.limits.join(" ")).toContain("The columns are full years to 2025, then quarters, so a move into 1Q2026 sets a quarter's rank against 2025's.");
  });

  it("makes no composite score and no forecast", () => {
    const all = ABOUT_THE_DATA.map((s) => [s.measures, ...(s.readings ?? []), s.cadence, ...s.limits].join(" ")).join(" ").toLowerCase();
    expect(all).not.toMatch(/\bscore\b|forecast|predict/);
  });
});

// ─── Exports and the Amazon shelf, by market (round 2, R1) ──────────────────

import * as overviewTextModule from "../overviewText";

describe("About the data — the exports-and-shelf rows carry no verdict", () => {
  const everywhere = ABOUT_THE_DATA.flatMap((x) => [x.name, x.feeds, x.measures, ...(x.readings ?? []), x.cadence, ...x.limits, ...x.leavesOut]);

  it("drops the removed agree/diverge verdict everywhere: no rule text, no export", () => {
    // ("agree" stays in the customs entry, about MFDS's published totals: a statement of fact, not the verdict.)
    expect(everywhere.join(" ")).not.toMatch(/"agree"|"diverge"|\bdiverge|directions agree|cross-check/i);
    expect(Object.keys(overviewTextModule)).not.toContain("AGREEMENT_RULE");
    expect(Object.keys(overviewTextModule)).not.toContain("crossReadText");
    const sig = ABOUT_THE_DATA.find((s) => s.id === "signals")!.leavesOut.join(" ");
    expect(sig).toContain("Exports and the Amazon shelf, by market: a row appears only where both facts are complete");
  });
});

// ─── Release 2: the Derived signals entry ───────────────────────────────────

import { DERIVED_SIGNALS } from "../aboutData";
import { EXTRA_PARTNERS } from "../tradeRegions";
import { bannedIn } from "../signalsText";
import { RECORDS_RULE } from "../tradeRecords";

describe("About the data — Derived signals (Release 2; each section's \"How this is counted\" link opens it)", () => {
  const all = [DERIVED_SIGNALS.measures, ...(DERIVED_SIGNALS.readings ?? []), DERIVED_SIGNALS.cadence, DERIVED_SIGNALS.feeds, ...DERIVED_SIGNALS.limits, ...(DERIVED_SIGNALS.leavesOut ?? [])].join(" ");
  const everywhere = ABOUT_THE_DATA.flatMap((x) => [x.measures, ...(x.readings ?? []), x.cadence, x.feeds, ...x.limits, ...(x.leavesOut ?? [])]).join(" ");

  it("reads every threshold from the constant that decides it — the gates in the leaves-out list of the source they gate", () => {
    expect(DERIVED_SIGNALS.id).toBe("signals");
    for (const s of ["above +1%", "$1mn a month", "12 destination slots", "at most 2 customs lines", "75% residency", "25% or less", "7 days to the newest read day", "last 30 days"]) {
      expect(all, s).toContain(s);
    }
    // What a reading leaves out is stated once, with the source it gates (Korea Customs, Amazon).
    for (const s of ["more than 0.5%", "fewer than 14 banked days", "under 80%", "older than the others' prints its own date", "at least 4 days read", "differ by less than 2.5", "less than 1 slot either way is flat", "37 days of collection"]) {
      expect(everywhere, s).toContain(s);
    }
  });

  it("calls the contributor it names the named destination contributing most — Rest of world is never it, and is given beside it — on Breadth and on the Overview's year to date", () => {
    expect(DERIVED_SIGNALS.limits).toContain(
      "The named destination contributing most is named only when World rose more than 1% and every destination was drawn; Rest of world, a residual of many countries, is never the one named, however large its bar; when it added at least as much as the named destination (to 0.1pp), the sentence gives its pp beside it.",
    );
    expect(DERIVED_SIGNALS.limits).toContain(
      "The Overview's year to date gives up to 3 named destinations that added most to World's growth, in pp of World's year-earlier total; Rest of world, a residual, is never one of them — its pp follows in brackets when it added and would rank among them: at least as much as the last one given (to 0.1pp), or fewer than 3 given.",
    );
    expect(everywhere).not.toMatch(/largest contributing/);
  });

  it("says which countries inside Rest of world the market map plots — every extra partner, from EXTRA_PARTNERS", () => {
    const line = ABOUT_THE_DATA.flatMap((x) => x.leavesOut ?? []).find((l) => l.startsWith("The market map leaves off"))!;
    // Today: "… of the countries inside Rest of world, only Switzerland, Norway, Türkiye, New Zealand, India and Mongolia are read one by one …" (Australia is a destination of its own).
    expect(line).toMatch(/; of the countries inside Rest of world, only Switzerland, Norway, Türkiye, .+ and Mongolia are read one by one, so no other is on it\.$/);
    for (const m of EXTRA_PARTNERS) expect(line).toContain(m.name);
    expect(line).not.toContain("Australia");
    const src = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ExportsMarketMap.tsx"), "utf8");
    expect(src).toMatch(/`Of the countries inside Rest of world, only \$\{extras\} read one by one, so no other is plotted\.`/);
    expect(src).not.toMatch(/Countries in Rest of world are counted only in its total, so they are not plotted one by one/);
  });

  it("says the shelf block's 7-vs-7 reads calendar windows, unlike the owner scorecard beside it", () => {
    // "Two kinds of window", not "of 7-day window": a read-count window of 7 reads can cover more than 7 days (the UK's last 7 ran 7–21 Oct).
    expect(all).toContain("Two kinds of window, each named where it is shown.");
    expect(all).not.toMatch(/Two kinds of 7-day window/);
    expect(all).toContain("Calendar windows of 7 days — the reads in the 7 days to a date — are read by the Overview, Korea's share and Who holds the K-beauty shelf");
    expect(all).toContain("Read-count windows of 7 reads — the last 7 reads against the 7 before them, which can cover more than 7 days where a day was not read — are read by the History strips (means), the owner scorecard and the owner cards (medians)");
    expect(all).toContain("so the two kinds can cover different days, and each prints its dates");
  });

  it("lists its readings one bullet each under one measures sentence, in the order of the sections they feed", () => {
    expect(DERIVED_SIGNALS.measures).toBe("Readings of the data above, recomputed at every read; nothing new is fetched.");
    expect(DERIVED_SIGNALS.readings!.map((r) => r.split(/:| \(/)[0])).toEqual([
      "Breadth",
      "Contributions",
      "Volume and unit value",
      "The record line",
      "Who holds the K-beauty shelf",
      "On Amazon · last 30 days",
      "Concentration",
      "Track record",
      "Three measures of how consistently listings hold a slot, kept apart by name",
    ]);
    // The drawer prints them as a list under Measures.
    expect(read("components/kbeauty/ReferenceDrawer.tsx")).toMatch(/\{s\.readings && \(\s*<ul className="mt-0\.5 list-disc space-y-0\.5 pl-4">/);
  });

  it("states the record line's ranking rule once, every number from its constant, and what it leaves out", () => {
    expect(DERIVED_SIGNALS.readings).toContain(RECORDS_RULE);
    expect(everywhere.split(RECORDS_RULE)).toHaveLength(2);
    for (const s of [
      "The record line (\"Since 2002, to <month>: …\", under the Monthly lede): on the All cosmetics basis, for World and each destination,",
      "every 12-month window from Jan–Dec 2002",
      "the 3-month YoY against every one from Jan–Mar 2003; a window is named by its last month.",
      // For a YoY the year-earlier window is checked too (rankedWindows' touches(base, e - 12)).
      "when it, or for a YoY its year-earlier window, holds one of the two lettered single-month entries to China (for World and China)",
      // Calendar-shifted windows are skipped for a 12-month total too — which only one ending in January or September can be —
      // and the Monthly view marks a month, a 3-month YoY, a quarter to date and a year to date, never a 12-month total.
      "when it is calendar-shifted (Seollal or Chuseok moved month against a year earlier, as the Monthly view marks a month, a 3-month YoY, a quarter to date or a year to date; it does not mark a 12-month total, which can be calendar-shifted only when it ends in January or September, the only twelve months that split a festival's two months;",
      "working days are counted Monday to Friday throughout, so a festival Saturday before the five-day week, phased in 2004–2011, is not counted;",
      // calendarDeclared: the window's own months and the year-earlier window's.
      "where the festival dates, 2002–2027, do not reach the window or the year-earlier window, a window that could be shifted is skipped too), and, for a YoY, when the year-earlier base averages under $1mn a month.",
      "only when it is 24 months or more back",
      "Before 2020 the board's totals run above the most-cited ones",
      "a 12-month window starting before Jan 2020 can keep a reading from being a record but is never named: a record holds on either count, and no \"last this high in\", \"below its peak\" or \"before that\" names such a window.",
      // Every clause the line can print is defined here: a record, and one that starts later than the history.
      "A record — \"a record\" for a 12-month total, \"above (below) every earlier one\" for a YoY — is above (below) every earlier window that counts; where a series' first window that counts comes later than the history's first, the line says how far back it reaches (\"back to <month>\").",
      // The latest window at least as high, never a jargon "match"; and what a 12-month total says when there is none.
      "\"Last this high (low) in <month>\" names the latest window at least as high (low), only when it is 24 months or more back; otherwise a 12-month total gives how far it is below its highest window (\"N% below its <month> peak\").",
      // What ends a run.
      "a month with no YoY, or touching one of the two entries to China, ends it — is named from 12 months",
      // Named by its letter, and pointed to where it is described — never "lettered in Korea Customs exports", which reads as Korea Customs' mark.
      // A window it skips none of can be a benchmark the line names: that month carries the letter too.
      "An entry inside Rest of world (lettered c; see Korea Customs exports) skips no window: a reading whose window holds it — for a YoY, either window — carries its letter, and so does a month the line names whose window holds it (\"last this high in\", \"below its peak\", \"back to\").",
      // The largest destination is read from 2020 only, so it never names a pre-2020 window either; a shift moves no destination past another.
      "The largest destination (the long run's United States vs China) is the largest of the named destinations on 12-month totals, in windows from Jan–Dec 2020 on; it sets destinations against each other within one window, so a calendar-shifted window counts there. It is named only for an unbroken run of windows, reaching the newest month, that began when it passed another among them; Rest of world is never one.",
    ]) {
      expect(RECORDS_RULE, s).toContain(s);
    }
    // No cycle words: "peak" only as "below its … peak"; no "ranked from" jargon; "highest" only as the highest window.
    expect(RECORDS_RULE).not.toMatch(/cycle|trough|rebound|recover|ranked from|twice or not at all/i);
    expect(RECORDS_RULE.replace(/below its (<month> )?peak/g, "")).not.toMatch(/peak/i);
    expect(RECORDS_RULE.replace(/its highest window/g, "")).not.toMatch(/highest/i);
    expect(DERIVED_SIGNALS.feeds).toContain(
      "the record line under the Monthly lede (with each destination's in its Total tooltip and the panel it opens) and the long run's United States vs China",
    );
    // What it leaves out, worded as the code decides it (tradeRecords.ts levelReading, growthReading, tradeRecords' atRecord).
    const leaves = DERIVED_SIGNALS.leavesOut.join(" ");
    for (const s of [
      "The record line: a 12-month total has no clause when its window is skipped (calendar-shifted, say), or when it is not a record, its highest window starts before Jan 2020, and the latest window at least as high is under 24 months back or also starts before Jan 2020;",
      // growthClause prints no figure without a rank: only the run, when there is one.
      "a 3-month YoY is left out — only its run, if any, is named — when its window is skipped (calendar-shifted, say), or when it is neither above nor below every earlier one and the latest windows at least as high and at least as low are both under 24 months back;",
      "a run under 12 months is not named; the count of destinations at a record is left out unless every destination's 12-month total to the newest month counts.",
      // useTradeRecords: null data while it loads or when it fails.
      "The line is shown on the All cosmetics basis only, only when its readings end at the Monthly view's month, and not while its read is loading or has failed; a destination's line — in its Total tooltip and in the panel a picked Total opens — sits only under a grid window ending at that month.",
      // largestRun's three nulls, and ExportsLongRun's gate (All cosmetics, the United States or China).
      "The largest destination is left out when the newest window is not read for every named destination, or when its run reaches back to the first window read (the one to Dec 2020) or the window just before it is not read — there is then no window it began in; it is shown only under United States vs China, on All cosmetics, and only when the largest is one of the two.",
    ]) {
      expect(leaves, s).toContain(s);
    }
    expect(leaves).not.toMatch(/YoY is not ranked/);
    // The long run's lettered entries: the charts exclude nothing, and the record line's skip is pointed to, not contradicted.
    const exportsLimits = ABOUT_THE_DATA.flatMap((n) => n.limits).join(" ");
    expect(exportsLimits).toContain(
      "lettered a and b, with their figures, wherever the long run reaches their years on a basis that holds the line, and on the next year's YoY, whose base holds them; each mix view says once which years' shares are of a World total that holds one. Nothing is adjusted, and the charts exclude nothing — the record line skips the windows that hold them (Derived signals).",
    );
    expect(exportsLimits).not.toMatch(/nothing is adjusted or excluded/);
    expect(all).not.toMatch(/latest match|In the record since/);
  });

  it("says what the entry never does in words that agree with the record line: no composite figure, no estimate, a record only against its own series", () => {
    // The old "nothing is ranked" could not stand beside a rule that sets readings against 24 years of windows.
    expect(DERIVED_SIGNALS.limits).toContain(
      "Nothing is combined into a composite figure or estimated: each reading stands on its own, and a record sets a reading only against its own series' history.",
    );
    expect(DERIVED_SIGNALS.limits.join(" ")).not.toMatch(/\branked\b/);
  });

  it("is the drawer's last entry, and uses no banned word", () => {
    expect(ABOUT_THE_DATA.at(-1)).toBe(DERIVED_SIGNALS);
    // "Track record" is a view's name here (Shelf · Track record, the owner's agreed framing of 21 Oct 2026) and is exempt as that
    // name only: the stem stays banned in every other use ("tracks", "on track", a record of beating anything).
    expect(bannedIn(all.replace(/\b[Tt]rack(?: |-)record\b/g, ""))).toEqual([]);
    expect(all).not.toMatch(/sustainab/i);
  });

  it("opens from a section's link at its entry; the drawer's own About button asks for no entry", () => {
    const s = run([{ type: "open_about", entry: "signals" }]);
    expect(s).toMatchObject({ open: true, section: "about", aboutEntry: "signals" });
    expect(referenceReducer(s, { type: "section", section: "about" }).aboutEntry).toBeNull();
    // Closing and reopening from the header keeps where the reader was.
    const reopened = referenceReducer(referenceReducer(s, { type: "close" }), { type: "open" });
    expect(reopened).toEqual(s);
  });
});

// ─── The 2026-10-11 production audit ────────────────────────────────────────

import { dayChangeHeader, quoteMarket, quoteSession } from "../reference";
import { UNIVERSE_CHANGES } from "../universe";

describe("the map's day change carries its session", () => {
  // 2026-10-08 06:30:15 UTC = 15:30 KST, the KRX close; 2026-10-09 20:00 UTC = 16:00 in New York.
  const KRX_CLOSE = Date.UTC(2026, 9, 8, 6, 30, 15) / 1000;
  const NY_CLOSE = Date.UTC(2026, 9, 9, 20, 0, 0) / 1000;

  it("dates each quote in its exchange's own time zone", () => {
    expect(quoteMarket("090430.KS")).toBe("KRX");
    expect(quoteMarket("439090.KQ")).toBe("KRX");
    expect(quoteMarket("EL")).toBe("US");
    expect(quoteSession("090430.KS", KRX_CLOSE)).toBe("8 Oct");
    expect(quoteSession("EL", NY_CLOSE)).toBe("9 Oct");
    // 23:30 UTC on 8 Oct is already 9 Oct in Seoul, still 8 Oct in New York.
    const late = Date.UTC(2026, 9, 8, 23, 30) / 1000;
    expect(quoteSession("090430.KS", late)).toBe("9 Oct");
    expect(quoteSession("EL", late)).toBe("8 Oct");
    expect(quoteSession("EL", 0)).toBeNull();
  });

  it("says over the list what the percentages are, one session per market, and nothing with no dated quote", () => {
    expect(dayChangeHeader([{ symbol: "090430.KS", t: KRX_CLOSE }, { symbol: "278470.KS", t: KRX_CLOSE }, { symbol: "EL", t: NY_CLOSE }, { symbol: "X.KQ", t: 0 }])).toBe(
      "Day change, latest session against the one before: KRX 8 Oct · US 9 Oct. Quotes may be delayed.",
    );
    expect(dayChangeHeader([{ symbol: "EL", t: 0 }])).toBeNull();
  });

  it("prints it on the map: the line over the list, the session on a profile, and a title on every figure", () => {
    const drawer = read("components/kbeauty/ReferenceDrawer.tsx");
    const rows = read("components/kbeauty/UniverseRows.tsx");
    expect(drawer).toMatch(/\{dayChange && <p className="mt-1 text-label text-text-faint">\{dayChange\}<\/p>\}/);
    expect(drawer.match(/changeSession=\{[^}]*sessionBy\.get\([^)]*\)/g)).toHaveLength(2);
    // A failed quote (zeros, t 0) prints no change, never "0.00%" under the session header.
    expect(drawer).toContain("const readQuotes = useMemo(() => (quotesQ.data ?? []).filter((q) => q.t > 0 && q.price > 0), [quotesQ.data]);");
    expect(drawer).toContain("const quoteBy = useMemo(() => new Map(readQuotes.map((q) => [q.symbol, q.changePct])), [readQuotes]);");
    expect(rows).toMatch(/title=\{changeSession \? `Day change, \$\{changeSession\} session` : "Day change"\}/);
    expect(rows).toMatch(/\{profile && changeSession && <span className="num block text-micro text-text-faint">day · \{changeSession\}<\/span>\}/);
  });
});

describe("the map's dates name every change", () => {
  it("lists each later change, oldest first, in the header's tooltip, its newest date on its face, and in the DART cadence", () => {
    // Each is dated by the day it reaches main, not by its branch commits: the 13 Oct cut and the 16 Oct rewording
    // reach the board in one merge, so they are one change.
    expect(UNIVERSE_CHANGES.map((x) => x.on)).toEqual(["2026-10-07", "2026-10-16", "2026-10-20", "2026-10-22", "2026-11-21"]);
    // Each reads as an action, with its verb.
    for (const x of UNIVERSE_CHANGES) expect(x.what, x.on).toMatch(/^(added|cut|changed|reworded|removed|moved) /);
    const filings = ABOUT_THE_DATA.find((s) => s.id === "filings")!;
    // The date first: "…; brand names the board never matches, by rule on 2026-10-07" read as if the rule were dated.
    for (const x of UNIVERSE_CHANGES) expect(filings.cadence).toContain(`; on ${x.on}, ${x.what}`);
    expect(filings.cadence).toContain("; on 2026-10-07, added brand rights by territory (LG H&H's Physiogel) and, by rule, brand names the board never matches; on 2026-10-16, cut ");
    // Boosters' channel was 'minor' on main and is withdrawn to unassessed, not "left" so — and never "back": it had
    // never been unassessed.
    expect(UNIVERSE_CHANGES[1].what).toContain("changed Boosters' (EQQUALBERRY) channel label from 'minor' to unassessed");
    expect(UNIVERSE_CHANGES.map((x) => x.what).join(" ")).not.toMatch(/\bback to\b/);
    expect(UNIVERSE_CHANGES[1].what).toBe(
      "cut the channel and brand notes to the reason for each, with no shelf fact written by hand, reworded Vitzrosys's PFD stake note, and changed Boosters' (EQQUALBERRY) channel label from 'minor' to unassessed",
    );
    // The cadence joins the changes with "; ", so one with a semicolon of its own would read as two.
    for (const x of UNIVERSE_CHANGES) expect(x.what, x.on).not.toContain(";");
    const drawer = read("components/kbeauty/ReferenceDrawer.tsx");
    expect(drawer).toMatch(/\{lastChange && <> · <span className="whitespace-nowrap">last change \{lastChange\.on\}<\/span><\/>\}/);
    // A date never breaks across lines: each dated part of the header is one unbreakable span.
    expect(drawer).toContain('<span className="whitespace-nowrap">full review {UNIVERSE_REVIEWED_ON}</span>');
    expect(drawer).toMatch(/<span className="whitespace-nowrap">\{UNIVERSE_REVERIFIED\.reread \+ UNIVERSE_REVERIFIED\.spotChecked\} rows updated \{UNIVERSE_REVERIFIED\.on\}<\/span>/);
    expect(drawer).toMatch(/UNIVERSE_CHANGES\.map\(\(x\) => ` \$\{x\.on\}: \$\{x\.what\}\.`\)/);
  });
});

describe("About the data — the audit's wording", () => {
  const entry = (id: string) => ABOUT_THE_DATA.find((s) => s.id === id)!;
  const text = (id: string) => {
    const s = entry(id);
    return [s.feeds, s.measures, ...(s.readings ?? []), s.cadence, ...s.limits, ...s.leavesOut].join(" ");
  };

  it("names every market Amazon refuses often, not Japan alone", () => {
    const limit = entry("amazon").limits.find((l) => l.includes("automated-access check"))!;
    // The UK too: in the 30 days to 21 Oct it was read on 22 of 30 days on Beauty, as Germany was (France 20, Japan 13, the US and Spain 30),
    // and on 24 on Facial skin care (Germany 21, France 20, Japan 10, the US 30, Spain 29): Germany, refused at least as often on both lists, stays "often".
    // Dated, as the 8 Oct finding beside it is: "lately" had nothing to be read against and would go stale unseen.
    // It names its list: the two lists' counts differ, and a bare "22 of the 30 days" read as every list's.
    expect(limit).toContain("most often in Japan, often in France and Germany, and in the UK too, read on 22 of the 30 days to 21 Oct 2026 on Beauty (24 on Facial skin care)");
    expect(limit).not.toMatch(/21 Oct 2026 \(the gaps/);
    expect(limit).not.toMatch(/\blately\b/);
    expect(limit).not.toMatch(/^Amazon Japan often/);
  });

  it("says plainly what Who holds compares — not 'as the Overview does', whose change reaches back 30 days", () => {
    expect(text("signals")).toContain("the 7 days to the newest read day against the 7 days before them");
    // Who holds' reading, in the view's own words: "owners you can buy on a read day", and "of the latest read's K-brand listings", as every Who holds label says.
    expect(text("signals")).toContain("the median K-brands, owners and owners you can buy on a read day over the 7 days to the newest read day, the owner with the most attributed K-brand slot-days and its share, and how many of the latest read's K-brand listings were first seen 30 or more days earlier.");
    expect(text("signals")).not.toMatch(/owners buyable today a read day|how many listings on the latest read/);
    expect(text("signals")).not.toContain("as the Overview does");
  });

  it("names Finnhub for the map's one US ticker", () => {
    expect(entry("yahoo").measures).toContain("Finnhub's for its one US ticker (The Estée Lauder Companies, EL; Yahoo's where Finnhub has none)");
  });

  it("gives the reader a reason for each import market left out, not plumbing", () => {
    const out = entry("imports").leavesOut;
    // The United States is read (the Census Bureau), so it has no line; no "yet" for Taiwan or ASEAN, none of whose collection is planned.
    expect(out.join(" ")).not.toMatch(/United States|not collected yet|none is read yet/);
    expect(out).toContain("China: its customs publishes no source by product and country of origin that the board can read automatically within its terms.");
    expect(out).toContain("ASEAN: its members each publish their own trade statistics; none is read.");
    // Whether a source needs a key is the project's choice, not a reason a reader can use.
    expect(out.join(" ")).not.toMatch(/API key|compliant automated|keyless/);
  });

  it("defines residency where it is used, says 'list' for a list, and names the untitled-slot means", () => {
    // The exception companyShelf applies: a day the listing was credited to another owner is not counted (`elsewhere`).
    expect(text("signals")).toContain("75% residency or more (on the list on that share of the window's days read, not counting days it was credited to another owner)");
    // No static pointer to the live list of listed owners with no slot: that list appears only once every ladder is
    // read, and only when it names someone, so a sentence pointing at it could point at nothing. The list says what it is.
    expect(text("amazon")).toContain(
      "Owners with no attributed slot on any day of the window are not rows: an untitled slot or a title the map does not match may still hold their listings.",
    );
    for (const s of ABOUT_THE_DATA) expect([s.feeds, ...s.leavesOut].join(" "), s.id).not.toMatch(/named below|listed below|is below/);
    expect(text("amazon")).toContain("the two windows' mean untitled slots a day differ by less than 2.5");
  });

  it("pins the round-3 wording: what Amazon feeds, a profile with no channel row, an unread quote", () => {
    expect(entry("amazon").feeds).toBe(
      "Shelf — Today, Movement, Track record and History; Companies — On Amazon · last 30 days; the Overview's Shelf and Brands tiles and its exports-and-shelf rows; Exports — Korea's share (its Amazon top 100 rows); " +
        "Reference profiles (the lists and markets where a company's own brands held an attributed slot, over the days read)",
    );
    expect(entry("filings").leavesOut.join(" ")).toMatch(/^A relation that .* A company whose Amazon channel has not been assessed shows no channel row, and so no shelf line, on its profile \(\d+ companies\)\.$/);
    // ReferenceDrawer passes only quotes that were read (t > 0, price > 0); a row without one prints no change.
    expect(entry("yahoo").leavesOut).toContain("A listed ticker whose quote was not read prints no day change on the map.");
    const drawer = read("components/kbeauty/ReferenceDrawer.tsx");
    expect(drawer).toContain("const readQuotes = useMemo(() => (quotesQ.data ?? []).filter((q) => q.t > 0 && q.price > 0), [quotesQ.data]);");
    expect(drawer).toContain("const quoteBy = useMemo(() => new Map(readQuotes.map((q) => [q.symbol, q.changePct])), [readQuotes]);");
  });

  it("dates the Beauty coverage line by the ladder's first and last days read, and scopes the left-out line to the card's two ladders", () => {
    const drawer = read("components/kbeauty/ReferenceDrawer.tsx");
    const cov = drawer.slice(drawer.indexOf("function ShelfCoverage()"));
    expect(cov).toContain("const [from, to] = [readFrom(beauty), readTo(beauty)];");
    expect(cov).toContain("if (!from) return null;");
    expect(cov).toMatch(/On the Beauty list, \{shelfDay\(from, to\)\} to \{dayMonthLabel\(to\)\}: <span className="whitespace-nowrap">K-brands<\/span> hold <span className="num">\{share\}<\/span>/);
    // The banked share is a floor printed by atLeast, as every floor is: 6,398 of 38,195 (16.75%) prints "≥16.7%", never "≥16.8%";
    // a share under 0.1% prints to its first non-zero decimal, never "≥0.0%"; no slot-day banked is a bare zero, not a division by it.
    expect(cov).toContain("const share = `${atLeast(h.totalSlotDays ? (100 * h.attributedSlotDays) / h.totalSlotDays : 0, 1)}%`;");
    expect(cov).not.toMatch(/floorTo|toFixed/);
    expect(`${atLeast((100 * 6398) / 38195, 1)}%`).toBe("≥16.7%");
    expect(`${atLeast((100 * 1) / 2000, 1)}%`).toBe("≥0.05%");
    expect(`${atLeast(0, 1)}%`).toBe("0.0%");
    // Each rank band held to its figure, a no-break space before each "·": no line begins "· 31–50".
    expect(cov).toContain('{i < BLIND_BANDS.length - 1 && "\\u00a0·"}');
    // The "Read on" line holds " — " and " · " to the word before them: at 390 a line began "— On Amazon · last 30 days".
    // Held by keepTogether over the whole About section, not by a helper of its own.
    expect(drawer).toContain("Read on: {s.feeds}");
    expect(drawer).toMatch(/function About\([^)]*\) \{\n(?:\s*\/\/.*\n)*\s*return keepTogetherIn\(/);
    expect(drawer).not.toContain("holdSeparators");
    const amazonFeeds = ABOUT_THE_DATA.find((s) => s.id === "amazon")!.feeds;
    expect(keepTogether(amazonFeeds)).toContain("Shelf\u00a0— Today, Movement, Track record and History; Companies\u00a0— On Amazon\u00a0· last\u00a030\u00a0days");
    expect(keepTogether(amazonFeeds)).not.toMatch(/ [—·]/);
    expect(cov).not.toMatch(/h\.window\.(first|last)/);
    // The On Amazon rule reads Beauty and Facial skin care only (companyShelf.COMPANY_SHELF_NODES), not all of a company's slots.
    expect(cov).toMatch(/their only slots on the \{andList\(COMPANY_SHELF_NODES\.map\(nodeShortLabel\)\)\} lists in\s+that window are on lanes read on fewer than \{MIN_HISTORY_DAYS\} of its days\./);
    expect(COMPANY_SHELF_NODES.map(nodeShortLabel)).toEqual(["Beauty", "Facial skin care"]);
  });

  it("prints the map's day change with the board's true minus, coloured by the figure as printed", () => {
    const rows = read("components/kbeauty/UniverseRows.tsx");
    expect(rows).toContain("{formatPctUnits(change)}");
    expect(rows).not.toMatch(/change\.toFixed\(2\)/);
    expect(formatPctUnits(-1.234)).toBe("−1.23%");
    expect(formatPctUnits(2.5)).toBe("+2.50%");
    expect(formatPctUnits(-0.001)).toBe("0.00%");
    expect(formatPctUnits(0)).toBe("0.00%");
  });

  it("says a company with no filed compared line has no quarter not yet filed either", () => {
    const rev = entry("revenue").leavesOut.join(" ");
    expect(rev).toContain("shows its total revenue only there, has no quarter not yet filed, and is not in the Overview's count of companies compared.");
    expect(rev).not.toMatch(/LG H&H: the LG Pra\.L acquisition of June 2025 sits inside/);
  });
});

describe("the Amazon entry's live lines read every ladder", () => {
  const drawer = read("components/kbeauty/ReferenceDrawer.tsx");

  it("builds the absent owners, the held ladders and each profile's shelf line from all of NODES, once all are read", () => {
    expect(drawer).toMatch(/const LADDER_KEYS = NODES\.map\(\(n\) => n\.key\);/);
    expect(drawer).toMatch(/queries\.every\(\(q\) => q\.data\) \? LADDER_KEYS\.map/);
    expect(drawer).toMatch(/absentListedOwners\(KBEAUTY_COMPANIES, ladders\)/);
    expect(drawer).toMatch(/heldLaddersLine\(ladders\)/);
    expect(drawer).toMatch(/presenceLine\(companyId, ladders, children\)/);
    // A subsidiary mapped as a row of its own (Amorepacific Corp under Holdings) is named as left out of the line.
    expect(drawer).toContain("KBEAUTY_COMPANIES.filter((x) => x.parent?.companyId === companyId && x.brands.length > 0).map((x) => x.nameEn)");
    // "all markets" from the Beauty ladder alone named owners holding slots on the other two.
    expect(drawer).not.toMatch(/on any observed day, all markets/);
    expect(drawer).not.toMatch(/useShelfHistory\(SHELF_NODE\)/);
  });

  it("puts the live line under a profile's channel note, for a company with brands", () => {
    expect(drawer).toMatch(/\{c\.brands\.length > 0 && <ShelfPresence companyId=\{c\.id\} \/>\}/);
  });

  it("names the companies whose On Amazon block is left out, from the card's own ladders and rule", () => {
    expect(drawer).toMatch(/onAmazonLeftOut\(companyShelf\(\{ \[COMPANY_SHELF_NODES\[0\]\]: root, \[COMPANY_SHELF_NODES\[1\]\]: face \}/);
  });
});

// ─── The agreed Amazon framing (owner, 21 Oct 2026) ─────────────────────────

import { FLOOR_REASONS, FLOOR_ROUNDING, K_BRAND_DEFINITION, K_BRAND_SHORT, LISTING_DEFINITION, MOVE_CAVEAT, MOVE_SHORT, RANK_DEFINITION, RANK_POINTS_LINE, RANK_RECALC, RANK_SHORT, RATINGS_DEFINITION, RATINGS_TITLE, SHELF_TRACK_RECORD, SLOT_CHANGE_CAVEAT, SLOT_DEFINITION, SNAPSHOT_RECORD_LINE, atLeast, floorChange, floorDigits, floorSentence, floorValue, partOfFloor, snapshotLine } from "../amazonTerms";
import { OWNER_CARD_FLOORS, TURNOVER_CARD_NOTE, TURNOVER_RULE, TURNOVER_RULE_CLAUSE, turnoversWithin } from "../historyText";
import { shelfDirection } from "../overview";
import { slotChange } from "../overviewText";
import { COMPANY_SHELF_FLOORS, COMPANY_SHELF_LIMIT } from "../signalsText";

describe("About the data — the agreed Amazon framing (21 Oct 2026)", () => {
  const amazon = ABOUT_THE_DATA.find((s) => s.id === "amazon")!;
  const amazonText = [amazon.name, amazon.feeds, amazon.measures, amazon.cadence, ...amazon.limits, ...amazon.leavesOut].join(" ");

  it("names the source by Amazon's own name for the ranking, and its unit as lists", () => {
    expect(amazon.name).toBe("Amazon Best Sellers lists");
    expect(amazon.measures).toMatch(/^The order of Amazon's Best Sellers top 100 on 3 lists, read in 13 lanes \(a lane is one market on one list\): /);
  });

  it("says what a rank is in Amazon's own terms — relative, recalculated about hourly from sales, recent sales weighted, no published formula — and that the board reads once a day", () => {
    expect(RANK_DEFINITION).toBe(
      "A rank is Amazon's own relative ranking of a listing within one category on one marketplace, recalculated about hourly from its sales, with recent sales weighted more; Amazon publishes no formula. Because each list is read once a day (Cadence and lag, above), a listing can enter and leave the top 100 between reads.",
    );
    expect(amazon.limits[0]).toBe(RANK_DEFINITION);
  });

  it("says a slot is a listing, a read a snapshot and many reads a track record, neither sales — and once, that a change in K slots can come from other listings slowing", () => {
    expect(SLOT_DEFINITION).toBe(
      "A slot is a listing, not units, revenue or market share. One read is a snapshot; how consistently a listing holds a slot over many reads (in Shelf\u00a0·\u00a0Track record, how often it held one over the last 30 days of reads, and how high) is its track record. Neither is sales, and a change in K-brand slots can come from K listings gaining or from other listings slowing: it does not show that K-brands sold more.",
    );
    expect(amazon.limits[1]).toBe(SLOT_DEFINITION);
    expect(amazonText.split("other listings slowing").length - 1).toBe(1);
  });

  it("defines a K-brand once, Korean-founded brands owned abroad included, and every K count as a floor for three reasons", () => {
    expect(K_BRAND_DEFINITION).toBe(
      "A K-brand is a brand in the board's universe map; it includes Korean-founded brands now owned abroad (Dr.Jart+, owned by The Estée Lauder Companies) and Rael, founded in Los Angeles. K-brand counts are always floors, marked ≥: untitled slots are never counted, brands outside the map are not counted, and the matcher can miss a brand the map holds. A name too short or too common to match safely is left unattributed, since a wrong attribution is worse than none.",
    );
    // No inclusion rule the map does not follow: Rael is in the map and counted, though US-founded and no Korean issuer.
    expect(K_BRAND_DEFINITION).not.toMatch(/follows Korean founding|Korean listed exposure/);
    const rael = KBEAUTY_COMPANIES.find((c) => c.brands.some((b) => b.brand === "Rael"))!;
    expect(rael.revenueNote).toContain("NOT A KOREAN ISSUER");
    expect(rael.revenueNote).toContain("Founded 2017 in Los Angeles");
    // One colon per sentence: the floor's reasons, then why the matcher can miss, as its own sentence.
    for (const sentence of K_BRAND_DEFINITION.split(/(?<=\.) /)) expect(sentence.split(":").length - 1).toBeLessThanOrEqual(1);
    expect(amazon.measures.endsWith(`${K_BRAND_DEFINITION} ${FLOOR_ROUNDING}`)).toBe(true);
    // How a decimal floor and a change between two are printed, said once, after the definition.
    expect(FLOOR_ROUNDING).toBe(
      "A decimal floor is rounded down, to its first non-zero decimal when under 0.1 (≥0.05), and a change in slots is the difference of its two levels as printed, so a change never disagrees with the levels beside it.",
    );
    expect(amazonText.split("difference of its two levels as printed").length - 1).toBe(1);
    // Why the matcher can miss is said once, in Measures: no separate Limits item repeats it.
    expect(amazonText.split("worse than none").length - 1).toBe(1);
    // Dr.Jart+ is in the map, under The Estée Lauder Companies, whose note records Have & Be Co. wholly owned: the example is a fact of the map.
    // Dr.Jart+ rather than Erborian, which also counts (co-founded by Katalin Berenyi and Hojung Lee, majority-owned by L'Occitane since
    // Jul 2012, the founders holding the rest: "KOREAN-FOUNDED, FOREIGN-OWNED" in the map) but needs a sentence to explain.
    const el = KBEAUTY_COMPANIES.find((c) => c.brands.some((b) => b.brand === "Dr.Jart+"))!;
    expect(el.id).toBe("estee-lauder");
    expect(el.nameEn).toBe("The Estée Lauder Companies");
    expect(el.revenueNote).toContain("Estée Lauder owns 100% of Have & Be Co., Dr.Jart+'s owner");
    expect(K_BRAND_DEFINITION).not.toMatch(/Erborian/);
    // History's legend is the definition's own first sentence, Rael included, so the two cannot drift (the hand-written legend had left Rael out).
    expect(K_BRAND_SHORT).toBe("A K-brand is a brand in the board's universe map; it includes Korean-founded brands now owned abroad (Dr.Jart+, owned by The Estée Lauder Companies) and Rael, founded in Los Angeles.");
    expect(K_BRAND_DEFINITION.startsWith(`${K_BRAND_SHORT} `)).toBe(true);
    expect(read("components/kbeauty/ShelfHistoryPanel.tsx")).toContain("<span>{K_BRAND_SHORT}</span>");
    expect(read("components/kbeauty/ShelfHistoryPanel.tsx")).not.toContain("Korean-founded brands now owned abroad included");
    // Scoped to what is a floor: K-brand and owner counts, and the Track record's K-brand shares (of every listing's slots or
    // points). The Track record's listing counts count untitled listings too, and an owner's share of attributed slot-days
    // prints bare, so the unscoped "Shelf counts, and the shares built from them" said more than the board does.
    expect(ABOUT_THE_DATA.find((s) => s.id === "signals")!.limits).toContain(
      "Shelf counts of K-brands, of their owners and of K-brand listings and slots are always floors, marked ≥, as are the Track record's K-brand shares (of all listings' top-10 slots or rank points): untitled slots, brands outside the map and titles the matcher misses are never counted as K-brands; equity-accounted owners are named and never counted. " +
        "The Track record's counts of listings — top-10 overlap, stayers, spikers, occasional and top-10 listings — count every listing, untitled included, and are not floors.",
    );
    expect(ABOUT_THE_DATA.find((s) => s.id === "signals")!.limits.join(" ")).not.toMatch(/Shelf counts(,| are)|shares built from them/);
  });

  it("says a listing is one ASIN, and that ratings counts are Amazon's global per-family counts, never a market's sales", () => {
    expect(amazon.limits).toContain(
      "Amazon renders full detail for about 60 of the 100 slots on each read; the rest arrive without a title (rank and ASIN only). The board banks each slot's rank and ASIN, and gives it the newest title it holds for the same ASIN on the same marketplace: every banked day is attributed with those titles, so a past day's count can change. It rises when a later read titles one of its slots, and when Amazon retitles a listing, one of its slots can fall out of the count or pass to another brand. One never seen with a title stays untitled.",
    );
    // What the store does: kb_slot banks rank and ASIN only, and kb_asin keeps one title per (ASIN, marketplace), the latest written.
    const store = read("lib/kbeauty/shelfStore.supabase.ts");
    expect(store).toContain('.upsert(asinRows, { onConflict: "asin,marketplace" })');
    expect(store).toContain("kb_asin above keeps");
    expect(amazon.limits.join(" ")).not.toMatch(/can rise when a later read|from any read of the same ASIN/);
    // "Untitled" in one sense only — still without a title after the borrowing, never counted (Measures): a slot that
    // ARRIVES without one can be counted, so "arrive untitled" beside "untitled slots are never counted" read as ~40% never counted.
    expect(amazon.limits.join(" ")).not.toMatch(/arrive untitled|stays uncounted|from an earlier read of the same ASIN where/);
    // The never-counted rule lives once, in Measures.
    expect(amazonText.split("untitled slots are never counted").length - 1).toBe(1);
    expect(amazonText).not.toMatch(/uncounted/);
    // Said once: floors are marked ≥ in the K-brand definition (measures), and once a day in the cadence and the rank's definition only.
    expect(amazonText.split("floors, marked ≥").length - 1).toBe(1);
    expect(amazonText.split("A turnover is labelled, never excluded").length - 1).toBe(1);
    expect(amazon.limits).toContain(LISTING_DEFINITION);
    expect(LISTING_DEFINITION).toBe(
      "A listing is one ASIN on one marketplace: a new size or a renewal is a new listing with its own history, so a listing first seen this week can be a product that held a slot before under another ASIN.",
    );
    expect(amazon.limits).toContain(RATINGS_DEFINITION);
    expect(RATINGS_DEFINITION).toBe(
      "Star ratings and ratings counts beside a listing (Shelf\u00a0·\u00a0Today) are Amazon's global figures for its variation family, as each store shows them. They are often close from store to store, but not always: a store can group the variations differently, and a count can jump when Amazon regroups them. They are never a market's sales.",
    );
    // The board's own reads of 21 Oct differ by store (medicube B0DGPSZVW3: UK 18,059, US 40,980): never "nearly the same on every store".
    expect(`${RATINGS_DEFINITION} ${RATINGS_TITLE}`).not.toMatch(/nearly the same|every Amazon store/);
  });

  it("states, dated, which way the levels leaned around the 8 Oct turnover only where the comparison passes the board's own gates, and how a window that holds one is read: two halves, labelled, never excluded", () => {
    // Each claim only on the lanes whose windows pass leaves-out item 1 (4+ days read in each, untitled slots within 2.5 a day);
    // the rest named, with why. Measured 22 Oct 2026 on /api/kbeauty/history (aboutData's comment holds the table).
    expect(TURNOVER_8_OCT_FINDING).toBe(
      // Each comparison carries its own read counts: the UK and Germany were read on 4 or 5 days of the week from 8 Oct, the US and Spain on all 7.
      "In the reads to 21 Oct 2026, K-brand slots ran higher in the week from the turnover of 8 Oct than over 22 Sep–7 Oct in the US, the UK and Germany on both lists (the UK and Germany read on 4 or 5 of that week's 7 days) and in Spain on Facial skin care; " +
        "and lower in the week after (15–21 Oct) than in the week from 8 Oct in the US and Spain on both lists (each read on all 7 days of both weeks). " +
        // France is left out by the gate (4+ days read in each window): 2 reads from 8 Oct on Beauty, 3 on Facial skin care (11, 12, 14 Oct).
        "The rest is not compared, by the gates below: France's week from 8 Oct rests on 2 reads on Beauty and 3 on Facial skin care, Spain's Beauty untitled slots went from 3.8 a day to 1.0 between 22 Sep–7 Oct and the week from 8 Oct, and in the week after, the UK, Germany and France were read on 2 or 3 days. " +
        "On Facial skin care the 8 Oct turnover counted four markets: France was not read that day.",
    );
    // "Lower" is against the week from 8 Oct only: "again" leaned on Spain's Beauty rise, which the gates leave out.
    expect(TURNOVER_8_OCT_FINDING).not.toMatch(/lower again|did not count it there/);
    // No claim the gates would leave blank: not "every list and market", not a return to earlier levels (Spain's Facial skin care untitled slots moved 3.4 a day).
    expect(TURNOVER_8_OCT_FINDING).not.toMatch(/every list and market|fell back|earlier levels/);
    // Said once, and clear of a second wording of the rule.
    expect(TURNOVER_8_OCT_FINDING).not.toMatch(/market-wide/);
    expect(MARKET_WIDE_TURNOVER_RULE[1]).toMatch(/^A turnover is labelled, never excluded:/);
    // Two halves sits right after "labelled, never excluded", and names the aid that draws them.
    const rule = MARKET_WIDE_TURNOVER_RULE.join(" ");
    expect(rule.indexOf("A figure whose days span a turnover is read in two halves")).toBeGreaterThan(rule.indexOf("A turnover is labelled, never excluded:"));
    expect(rule.indexOf("A figure whose days span a turnover is read in two halves")).toBeLessThan(rule.indexOf("A figure in any Western market carries the turnover's label"));
    expect(rule).toContain("mark the day with a dashed rule");
    expect(rule).toContain("(the reads show the turnover, not its cause)");
    // The reads show a turnover, not a sale: no sale length, no sale calendar.
    expect(rule).not.toMatch(/\bsale\b/);
    // "The two" read as the two lists or the two weeks, and "the week after the UK" as a week: each window is named.
    expect(TURNOVER_8_OCT_FINDING).not.toMatch(/between the two\b|week after the UK/);
  });

  it("keeps the old words out of the Amazon entry: no unit sales, velocity, demand or best-seller; no ladder, node, SKU, capture or bare", () => {
    // "Market share" appears only as what a slot is not ("not units, revenue or market share").
    expect(amazonText).not.toMatch(/unit sales|velocity|\bdemand\b|best-sell|\bsells most\b/i);
    expect(amazonText.match(/market share/g)).toHaveLength(1);
    expect(amazonText).toContain("not units, revenue or market share");
    expect(amazonText).not.toMatch(/\bladders?\b|\bnodes?\b|\bSKUs?\b|\bcaptur|\bbare\b|Top 100/);
  });

  it("words the limit lines from the same few sentences, each clear of a sales reading", () => {
    expect(RANK_SHORT).toBe("A rank is Amazon's own relative ranking in one category on one marketplace, recalculated about hourly from sales, recent ones weighted more, and read here once a day; slots are listings, not units, revenue or market share.");
    expect(SLOT_CHANGE_CAVEAT).toBe("A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.");
    expect(MOVE_CAVEAT).toBe("A rank is Amazon's own relative ranking, recalculated about hourly from sales, recent ones weighted more, and read here once a day: a climb can come from the listing gaining or from others slowing, and is not a measure of units, revenue or market share.");
    expect(FLOOR_REASONS).toBe("untitled slots, brands outside the board's map and titles the matcher misses are not counted");
    // The recalculation clause is one constant: RANK_SHORT and MOVE_CAVEAT (and History's owner card) are built on it.
    expect(RANK_RECALC).toBe("recalculated about hourly from sales, recent ones weighted more");
    for (const c of [RANK_SHORT, MOVE_CAVEAT]) expect(c).toContain(`, ${RANK_RECALC}, and read here once a day`);
    expect(read("lib/kbeauty/amazonTerms.ts").match(/recalculated about hourly from sales, recent/g)).toHaveLength(1);
    // Shelf · Track record's two framing constants, word for word: the copy lint exempts them by identity, so a rewording
    // (a share of rank points read as market share) must fail here.
    expect(RANK_POINTS_LINE).toBe("Rank points summarise ranks; a share of them is not a share of units, revenue or the market.");
    expect(SNAPSHOT_RECORD_LINE).toBe(
      "The snapshot is the latest read; the track record is the last 30 days of reads — how often each listing held a slot in the top 100, and how high. Both are readings of rank; neither is sales.",
    );
    expect(SHELF_TRACK_RECORD).toBe("Shelf\u00a0·\u00a0Track record");
    expect(RATINGS_TITLE).toBe("Amazon's star rating and global ratings count for this listing's variation family, as this store shows them; they can differ by store — never this market's sales");
    // Today points at Shelf · Track record in the words that view prints (its lede's), not the Reference's terms.
    expect(snapshotLine("07:00 KST")).toBe("One read a day at 07:00 KST: a snapshot of a ranking Amazon recalculates about hourly. The track record (how often each listing held a slot over the last 30 days of reads, and how high) is in Shelf\u00a0·\u00a0Track record.");
    for (const t of [RANK_SHORT, SLOT_CHANGE_CAVEAT, MOVE_CAVEAT, RATINGS_TITLE]) expect(t).not.toMatch(/unit sales|velocity|\bdemand\b|best-sell/i);
    expect([atLeast(12), atLeast(0), atLeast(16.04, 1)]).toEqual(["≥12", "0", "≥16.0"]);
    // A decimal floor rounds DOWN: half-up printed the 8–14 Oct mean 35.2857 as "≥35.3", more than the reads hold.
    // A value above zero that one decimal rounds down to 0 prints to its first non-zero decimal, still rounded down: never "≥0.0" beside a slot that was read.
    expect([atLeast(247 / 7, 1), atLeast(43.5714, 1), atLeast(16.75, 1), atLeast(35.3, 1), atLeast(1.15, 2), atLeast(0.04, 1)]).toEqual(["≥35.2", "≥43.5", "≥16.7", "≥35.3", "≥1.15", "≥0.04"]);
  });

  it("prints a positive floor under 0.1 to its first non-zero decimal, rounded down — never \"≥0.0\" — and zero as before", () => {
    // d'Alba Global, On Amazon, France · Beauty: 1 slot-day over 20 reads is 0.05 a day.
    expect([atLeast(1 / 20, 1), atLeast(0.05, 1), atLeast(0.004, 1), atLeast(0.0999, 1), atLeast(1 / 30, 1), atLeast(0.0049, 2), atLeast(0.1, 1)]).toEqual(["≥0.05", "≥0.05", "≥0.004", "≥0.09", "≥0.03", "≥0.004", "≥0.1"]);
    // Exactly zero keeps today's form: "0.0" with digits, "0" without.
    expect([atLeast(0, 1), atLeast(0), atLeast(0, 2)]).toEqual(["0.0", "0", "0.00"]);
    for (const n of [0.05, 0.004, 0.0999, 1 / 30, 1 / 7, 2.7, 35.2857]) {
      expect(atLeast(n, 1)).not.toBe("≥0.0");
      expect(floorValue(n, 1)).toBeLessThanOrEqual(n);
      expect(floorValue(n, 1)).toBeGreaterThan(0);
      expect(atLeast(n, 1)).toBe(`≥${floorValue(n, 1).toFixed(floorDigits(n, 1))}`);
    }
    expect([floorDigits(0.05, 1), floorDigits(0.004, 1), floorDigits(0, 1), floorDigits(2.7, 1)]).toEqual([2, 3, 1, 1]);
  });

  it("prints every slot change as the difference of its two levels as printed, so a row's change and levels cannot disagree", () => {
    // Two levels printed side by side (the Overview's tooltips): "≥35.2 a day against ≥33.9" reads +1.3, never the raw +1.2.
    expect(floorChange(35.21, 33.99)).toBe(1.3);
    expect(slotChange(floorChange(35.21, 33.99))).toBe("+1.3");
    // d'Alba Global, France · Beauty: "≥0.05" beside "flat (+0.05)" — the raw 0.05 rounded half-up printed "+0.1", a rise larger than its level.
    expect(floorChange(1 / 20, 0)).toBe(0.05);
    expect(slotChange(floorChange(1 / 20, 0))).toBe("flat (+0.05)");
    // Levels of different precision: "≥0.05" against "≥0.3" is −0.25; "≥0.1" against "≥0.3" is −0.2 (US · Beauty, 0.17 against 0.33 a day).
    expect([floorChange(0.05, 1 / 3), floorChange(1 / 6, 1 / 3), floorChange(2.5, 0.06)]).toEqual([-0.25, -0.2, 2.44]);
    expect([slotChange(-0.25), slotChange(-0.2), slotChange(2.44)]).toEqual(["flat (−0.25)", "flat (−0.2)", "+2.44"]);
    // The flat band is read from the printed change: 35.20 against 34.22 (raw +0.98) prints "≥35.2" and "≥34.2", so the change is +1.0, up — band, tone and figure agree.
    expect(floorChange(35.2, 34.22)).toBe(1);
    expect([shelfDirection(floorChange(35.2, 34.22)), slotChange(floorChange(35.2, 34.22))]).toEqual(["up", "+1.0"]);
    expect([shelfDirection(floorChange(35.29, 34.3)), slotChange(floorChange(35.29, 34.3))]).toEqual(["flat", "flat (+0.9)"]);
    // Every pair: the printed change is the printed level minus the printed level, exactly; a rise never exceeds its level.
    const level = (n: number) => Number(atLeast(n, 1).replace("≥", ""));
    const printed = (s: string) => Number(s.replace(/^flat \((.*)\)$/, "$1").replace("−", "-"));
    const xs = [0, 0.004, 0.05, 1 / 30, 1 / 7, 0.98, 1, 2.1333, 2.8333, 19 / 7, 23.06, 23.14, 33.99, 35.21, 35.2857];
    for (const a of xs) {
      for (const b of xs) {
        const c = floorChange(a, b);
        expect(printed(slotChange(c)), `${a} vs ${b}`).toBeCloseTo(level(a) - level(b), 9);
        if (c > 0) expect(c).toBeLessThanOrEqual(level(a));
        expect(Math.abs(c) < 1, `${a} vs ${b}`).toBe(slotChange(c).startsWith("flat"));
      }
    }
  });

  it("holds a ticker and a date to the word before them, so neither sits alone on a line at 320", () => {
    const aph = KBEAUTY_COMPANIES.find((c) => c.id === "amorepacific-holdings")!;
    expect(aph.channelNote).toContain("so their slots count for\u00a0002790.KS.");
    const loc = KBEAUTY_COMPANIES.find((c) => c.ipoStatus?.includes("taken private"))!;
    expect(loc.ipoStatus).toBe("delisted — taken private\u00a02024-10");
  });

  it("builds every view's floor sentence from one helper, naming exactly the counts it prints with ≥ and the day counts it prints bare", () => {
    expect(floorSentence(["K-brand", "owner", "slot", "listing"])).toBe("Every K-brand, owner, slot and listing count is a floor\u00a0(≥).");
    expect(floorSentence(["K-brand", "owner", "slot"])).toBe("Every K-brand, owner and slot count is a floor\u00a0(≥).");
    // Days present (and top-10 days) are floors too — undercounted by matcher misses and never-titled slots — said wherever a view prints them.
    expect(OWNER_CARD_FLOORS).toBe(
      "Every slot and listing count is a floor\u00a0(≥): untitled slots and titles the matcher misses are not counted. Days present and top-10 listing-days are floors for the same reasons, printed without\u00a0≥.",
    );
    // On Amazon prints brand counts with ≥ ("≥3 listings of ≥2 brands"), and its top-10 days bare.
    expect(COMPANY_SHELF_FLOORS).toBe(
      "Every slot, listing and brand count is a floor\u00a0(≥): untitled slots, brands outside the board's map and titles the matcher misses are not counted. Top-10 days are floors for the same reasons, printed without\u00a0≥.",
    );
    expect(COMPANY_SHELF_LIMIT.endsWith(COMPANY_SHELF_FLOORS)).toBe(true);
    // No view writes its own floor sentence: each takes it from the helper.
    expect(read("lib/kbeauty/historyText.ts")).toContain("${OWNER_CARD_FLOORS}");
    expect(read("components/kbeauty/ShelfConcentration.tsx")).toContain("{whoHoldsFloors(incumbency)}");
    for (const f of ["lib/kbeauty/historyText.ts", "lib/kbeauty/signalsText.ts", "components/kbeauty/ShelfConcentration.tsx"]) {
      expect(read(f), f).not.toMatch(/Every [a-zA-Z-]+(, [a-zA-Z-]+)*( and [a-zA-Z-]+)? count is a floor(\s\(≥\))?[:.]/);
    }
  });

  it("dates the map change that added BIOHEAL BOH's Japanese name and reworded the notes that read a slot as demand, sales or revenue", () => {
    expect(UNIVERSE_CHANGES.find((x) => x.on === "2026-10-22")).toEqual({
      on: "2026-10-22",
      what: "added BIOHEAL BOH's Japanese name (バイオヒールボ), by which its Amazon.co.jp listing is titled (it names the brand in Latin only as 'BOH', three letters too common elsewhere to be a key), and reworded CJ Olive Young's note, which said the Amazon shelf cannot see it, and the notes of Amorepacific, Amorepacific Holdings, LG H&H, Hugel, Dongkook Pharmaceutical, PFD and six ODMs, so that no Amazon slot reads as demand, sales or revenue",
    });
    const filings = ABOUT_THE_DATA.find((s) => s.id === "filings")!;
    expect(filings.cadence).toContain("; on 2026-10-22, added BIOHEAL BOH's Japanese name (バイオヒールボ)");
    // The matcher's own rule (attribution.ts MIN_ALIAS_LENGTH is 3): 'BOH' is long enough to be a key; it is left out as too common.
    expect(UNIVERSE_CHANGES.find((x) => x.on === "2026-10-22")!.what).not.toMatch(/too short/);
  });

  it("dates the November review: one change for the whole re-read, with the rows it moved named", () => {
    const nov = UNIVERSE_CHANGES.at(-1)!;
    expect(nov.on).toBe("2026-11-21");
    expect(UNIVERSE_CHANGES.filter((x) => x.on.startsWith("2026-11"))).toHaveLength(1);
    expect(nov.what).toMatch(/^changed the rows that the Q3 2026 quarterly reports, audits and filings since the October pass move: /);
    for (const fact of [
      "It's Hanbul's NeoPharm stake to 43.16% of the shares outside treasury",
      "Aphrodite 45.57% of issued",
      "100% from 2026-11-10",
      "the failed Marubeni tender for iFamily SC",
      "Goodai Global's KOSPI preliminary listing review (filed 2026-11-13)",
      "Wonik's CMS Lab stake (90.47%)",
      "Vitzrosys's PFD stake (18.91%, carried at fair value, not equity-accounted)",
      "moved MEDITHERAPY and Dr.Melaxin from 'parent not established' to the companies that sell them",
      "APR's KRX unfaithful-disclosure designation (2026-11-12)",
      "removed Vitzrosys's Mizon distribution rights, which no filing states",
    ]) expect(nov.what).toContain(fact);
    const filings = ABOUT_THE_DATA.find((s) => s.id === "filings")!;
    expect(filings.cadence).toContain(`; on 2026-11-21, ${nov.what}`);
  });
});

describe("the board's face carries the same framing (21 Oct 2026)", () => {
  const C = (f: string) => read(`components/kbeauty/${f}`);
  /** A component's source without its comments — what can reach the screen. */
  const visible = (src: string) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("labels the ratings count as Amazon's, across every store, never a market's sales", () => {
    const g = C("ShelfGallery.tsx");
    expect(g).toContain("title={row.rating != null || row.reviews != null ? RATINGS_TITLE : undefined}");
    expect(g).toContain("global ratings` : \"\"}, Amazon's count for its variation family as this store shows it");
    // Amazon's own term; "all stores" read as one figure for every store, and the stores' counts differ.
    expect(g).toContain('<div className="text-micro text-text-faint">global ratings</div>');
    expect(g).not.toMatch(/all stores|counted across Amazon's stores/);
  });

  it("dates Today as one read, a snapshot, and its floor line always; says what its coloured moves are not", () => {
    const g = C("ShelfGallery.tsx");
    expect(g).toContain("{snapshotLine(readTimeOf(SHELF_NODE))}");
    expect(g).toContain("floorLines(");
    expect(g).toContain("` ${MOVE_SHORT}`");
    expect(MOVE_SHORT).toBe("A climb or an entry can come from the listing gaining or from others slowing, and is not a measure of units, revenue or market share.");
    // The rail counts markets, not lists: "list" is the category (Beauty), each market its lane.
    expect(g).toContain('listings in {markets.length} {markets.length === 1 ? "market" : "markets"}');
  });

  it("marks every K count as a floor, Movement's rail, Who holds' charted share and the owner cards' durable listings too", () => {
    expect(C("RankArrows.tsx")).toContain("{atLeast(roster.length)} K-brands · {atLeast(moves.filter((m) => m.kind !== \"flat\").length)} moves");
    // Movement's header leads its breakdown with the same floored total as the rail, its parts bare beside it.
    expect(C("RankArrows.tsx")).toContain('{atLeast(moveTotal)} {moveTotal === 1 ? "move" : "moves"}:');
    // Who holds prints every count as a floor (its header says so), the charted part too; all of them is the whole.
    expect(C("ShelfConcentration.tsx")).toContain("{partOfFloor(i.charted, i.of, { floorPart: true })}");
    // Named counts: the days read beside them ("2 of 7 days read") are exact, not floors.
    expect(C("ShelfConcentration.tsx")).toContain('floorSentence(incumbency ? ["K-brand", "owner", "slot", "listing"] : ["K-brand", "owner", "slot"])');
    expect(C("ShelfConcentration.tsx")).not.toContain("Every count is a floor");
    expect(C("ShelfHistoryPanel.tsx")).toContain("/ {atLeast(mk.listingCount)}");
    expect(C("ShelfHistoryPanel.tsx")).toContain('{partOfFloor(durable, listings, { sep: " / " })}');
    // Never "N of ≥N": a part that is all of its floored whole is printed as the whole.
    expect([partOfFloor(1, 1, { sep: " / " }), partOfFloor(0, 1, { sep: " / " }), partOfFloor(13, 14, { floorPart: true }), partOfFloor(17, 17, { floorPart: true }), partOfFloor(4, 7)]).toEqual(["all ≥1", "0 / ≥1", "≥13 of ≥14", "all ≥17", "4 of ≥7"]);
    // One titled listing is worded from the floored count beside it: "the one … seen", never "single visible" or "the only".
    expect(C("CompanyShelf.tsx")).toContain('the one titled <span className="whitespace-nowrap">listing seen</span>');
    expect(visible(C("ShelfHistoryPanel.tsx"))).not.toMatch(/single visible listing/);
  });

  it("ends every History surface that reads a change in slots on the agreed caveat, and says where a whole-window figure spans a turnover", () => {
    const h = C("ShelfHistoryPanel.tsx");
    const backdrop = h.slice(h.indexOf("function Backdrop("), h.indexOf("function Strip("));
    expect(backdrop).toContain("so the dates differ by market. {SLOT_CHANGE_CAVEAT}</span>");
    const score = h.slice(h.indexOf("function Scorecard("), h.indexOf("function RowGroup("));
    expect(score).toContain("{SLOT_CHANGE_CAVEAT}");
    // Western markets only, from their first read: no turnover labels Japan, and the latest day's slots (one read's snapshot) are not in the clause.
    expect(score).toContain("In the Western markets, days present, how durable and how concentrated count every day read from {nice(whole.from)}, so they span <TurnoverTerm text={whole.spans} />");
    expect(score).toContain("{jpUnlabelled(whole)}.");
    expect(h).toContain("const western = data.markets.filter((m) => (SALE_QUORUM_MARKETS as readonly string[]).includes(m));");
    expect(h).toContain("turnoversWithin(data.marketEvents, from, data.window.last)");
    expect(h).toContain('w.jpFrom === w.from ? "; Japan’s are not labelled" : `; Japan’s, read from ${nice(w.jpFrom)}, are not labelled`');
    expect(score).not.toMatch(/Where, how durable and how concentrated count/);
    // The owner cards print the same kind of whole-window figures, and say so in their section's header.
    const cards = h.slice(h.indexOf("function CardsTurnover("), h.indexOf("function Backdrop("));
    // Said by exclusion: a list of some figures read as the unlisted ones (Shows, the Watch line's residency) unaffected.
    // The Watch line prints a 7-vs-7 median best rank too, so the exclusion names it.
    expect(cards).toContain("In the Western markets, every figure on the cards but the 7 vs 7 readings (the Best rank stat, and the Watch line’s slots a day and median best rank) is counted over every day read from {nice(whole.from)}, so it spans <TurnoverTerm text={whole.spans} />");
    // One comparison, one name: a picked market's Best rank stat labels it as the scorecard and the header do.
    expect(h).toContain("turnoverText([{ who: \"\", ...sevenSevenTurnovers(data, mk.marketplace) }], 1, SEVEN_SEVEN)");
    expect(visible(h)).not.toMatch(/"the 7 vs 7 comparison"/);
    // The Reference's share of banked slot-days counts every day read too.
    const cov = read("components/kbeauty/ReferenceDrawer.tsx");
    expect(cov).toContain("const spanned = turnoversWithin(h.marketEvents, from, to);");
    expect(cov).toContain("{spanned && ` Both count every day read, so they span ${spanned}.`}");
  });

  it("builds the turnover card's note from the agreed slot-change wording, and orders every 7-vs-7 clause as its arrow and dates run", () => {
    expect(TURNOVER_CARD_NOTE).toContain(SLOT_CHANGE_CAVEAT.slice(1));
    expect(TURNOVER_CARD_NOTE).toBe(
      "On the day, a change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more. Read any figure whose days hold this one in two halves, before it and from it; nothing is excluded.",
    );
    expect(TURNOVER_CARD_NOTE).not.toMatch(/leaving the top 100/);
    const h = C("ShelfHistoryPanel.tsx");
    expect(h).toContain("slots a day (medians), the 7 reads before vs the last 7, main market");
    expect(h).toContain('"the comparison of the 7 reads before the last 7 with the last 7"');
    expect(h).not.toMatch(/last 7 reads vs the 7 before|last 7 reads with the 7 before/);
  });

  it("keeps a listed parent's name apart from its ticker in the scorecard: 'via CJ Corp 001040.KS'", () => {
    expect(C("ShelfHistoryPanel.tsx")).toContain('{o.viaName && " "}');
  });

  it("says on History's stamp how a past day's floor is revised — a map change or a title read later — and points to a Reference section that exists", () => {
    const h = visible(C("ShelfHistoryPanel.tsx"));
    expect(h).toContain(
      "so a map change, or a title read later, re-attributes earlier reads (Reference › About the data › Company filings, which dates each map change)",
    );
    expect(h).not.toContain("Reference › universe changes");
    // The section it names, and the map changes it dates.
    const filings = ABOUT_THE_DATA.find((s) => s.id === "filings")!;
    expect(filings.name).toBe("Company filings (DART) and IR materials");
    expect(filings.cadence).toContain("; on 2026-10-22, added BIOHEAL BOH's Japanese name");
  });

  it("lets Today's and Movement's headers scroll away with the list below sm, so a phone shows the listings; from sm the header stays put", () => {
    for (const f of ["ShelfGallery.tsx", "RankArrows.tsx"]) {
      const v = visible(C(f));
      expect(v, f).toContain('className="flex min-w-0 flex-1 flex-col overflow-y-auto sm:overflow-hidden"');
      expect(v, f).toContain('className="sm:min-h-0 sm:flex-1 sm:overflow-y-auto"');
    }
    // Movement: the market chips before the caveat, so the controls come first.
    const r = visible(C("RankArrows.tsx"));
    expect(r.indexOf("{MOVE_CAVEAT}")).toBeGreaterThan(r.indexOf('{["ALL", ...markets].map('));
  });

  it("pluralises a selected brand's markets by count: never '≥1 listing across 1 markets'", () => {
    expect(C("ShelfGallery.tsx")).toContain('{Object.keys(selected.byMarket).length === 1 ? "market" : "markets"}');
  });

  it("breaks On Amazon's and Who holds' cards only at spaces: 'slot-days', 'top-10' and '(N durable)' stay whole", () => {
    const co = visible(C("CompanyShelf.tsx"));
    expect(co).toContain('Share of <span className="whitespace-nowrap">K-brand</span> <span className="whitespace-nowrap">slot-days</span>');
    expect(co).toContain('<span className="whitespace-nowrap text-text-faint">({l.durable} durable)</span>');
    expect(co).toContain('<span className="block whitespace-nowrap text-text-faint">{l.top10Days} top-10 days</span>');
    expect(co).toContain('<dd className="num whitespace-nowrap text-text">');
    const wh = visible(C("ShelfConcentration.tsx"));
    expect(wh.match(/<span className="whitespace-nowrap">slot-days<\/span>/g)?.length).toBe(3);
  });

  it("says what a move is under Movement, and marks every market-wide turnover on History's strips and ribbons", () => {
    expect(C("RankArrows.tsx")).toContain("{MOVE_CAVEAT}");
    const h = C("ShelfHistoryPanel.tsx");
    expect(h).toContain("turnovers={turnoverDates(data, m)}");
    expect(h).toContain("turnovers={turnoverDates(data, mk.marketplace)}");
    expect(h).toContain("{TURNOVER_CARD_NOTE}");
    expect(h).toContain('strokeDasharray="2 2"');
  });

  it("says on Korea's share, in the open view, that an Amazon slot is not market share and a change in slots can come from other listings slowing", () => {
    // Framing points 1–2 where shares are the page's subject: in the lede over every block, not only in the collapsed Method.
    expect(AMAZON_ROWS_NOTE).toBe(
      "The Amazon rows count K-brands, wherever made. A slot there is a listing in Amazon's ranking, not units, revenue or market share. A change in K-brand slots can come from K listings gaining or from other listings slowing; it does not show that K-brands sold more.",
    );
    const v = visible(C("ImportSharePanel.tsx")).replace(/\s+/g, " ");
    const lede = v.indexOf("{AMAZON_ROWS_NOTE}");
    expect(lede).toBeGreaterThan(-1);
    expect(lede).toBeLessThan(v.indexOf("<details"));
    expect(v).toContain("Slots are listings, not units, revenue or market share.{\" \"} {SLOT_CHANGE_CAVEAT}");
    // The floor note qualifies the line (its mean), never the number of days read.
    expect(v).toContain("Each line, a floor (≥: {FLOOR_REASONS}), is the mean over the days read");
  });

  it("prints no SKU, node, ladder or best-seller on a shelf surface: listing, list and Amazon Best Sellers", () => {
    for (const f of ["ShelfGallery.tsx", "RankArrows.tsx", "ShelfHistoryPanel.tsx", "ShelfConcentration.tsx", "CompanyShelf.tsx", "OverviewPanel.tsx", "ImportSharePanel.tsx", "ShelfPanel.tsx"]) {
      const v = visible(C(f));
      expect(v, f).not.toMatch(/\bSKUs?\b/);
      // In a string or in JSX text, on one line — never an identifier (useLadders, laddersData).
      expect(v, f).not.toMatch(/(["'`])[^"'`\n]*\b(?:ladders?|best-sellers?|Top 100|Top-100|Browse node|captured)\b[^"'`\n]*\1/);
      expect(v, f).not.toMatch(/>[^<>{}\n]*\b(?:ladders?|best-sellers?|Top 100|Top-100|Browse node|captured)\b[^<>{}\n]*</);
    }
  });

  it("round 8: \"top-10 days\" means days wherever it is printed; listing-days are named so; Who holds' floored pair stays whole", () => {
    const h = C("ShelfHistoryPanel.tsx");
    // The owner card's sum over listings is listing-days, the scorecard's term: "243 top-10 days" on 84 days read was not days.
    expect(h).toContain("sub={`${DURABLE_LABEL} · ${mk.top10Days} top-10 listing-days`}");
    expect(visible(h)).not.toMatch(/top10Days\} top-10 days/);
    expect(h).toContain("{top10} top-10 listing-days");
    // On Amazon's column counts days (a day any listing was in the top 10): "top-10 days" stays there.
    expect(C("CompanyShelf.tsx")).toContain("{l.top10Days} top-10 days");
    // Who holds: "≥10.4 of ≥23.1 a day" is one unit; the line breaks after "·", never inside the pair.
    expect(C("ShelfConcentration.tsx")).toContain('· <span className="whitespace-nowrap">{atLeast(t.meanSlots, 1)} of {atLeast(t.meanK, 1)} a day</span>');
    // The column head's unit stays with its figure.
    expect(C("ShelfConcentration.tsx")).toContain("const INCUMBENCY_HEAD = `≥${INCUMBENCY_DAYS}\\u00a0days\\u00a0ago`;");
  });

  it("round 8: no comment calls the market-wide turnover a sale (the reads show the turnover, not its cause)", () => {
    for (const f of ["lib/kbeauty/history.ts", "lib/kbeauty/shelf.ts", "lib/kbeauty/shelfLede.ts", "components/kbeauty/RankArrows.tsx", "components/kbeauty/ShelfGallery.tsx"]) {
      const src = read(f);
      expect(src, f).not.toMatch(/is a sale\b|SALE DAY|sale day|sale calendar|a sale's|sale length|How long a sale/);
    }
  });
});
