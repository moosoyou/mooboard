import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BOARD_TABS,
  COMPANIES_VIEWS,
  DEFAULT_COMPANIES_VIEW,
  DEFAULT_EXPORTS_VIEW,
  DEFAULT_HISTORY_COMPANY,
  EXPORTS_VIEWS,
  exportsViews,
  HISTORY_COMPANIES,
  isHistoryCompany,
  DEFAULT_SHELF_VIEW,
  DEFAULT_TAB,
  LATEST_PAIR_VIEWS,
  MAINT_PARAM,
  navFade,
  navScrollBy,
  parseMaintFlag,
  resolveTab,
  SHELF_VIEWS,
  visibleTabs,
} from "../boardTabs";

import { HISTORY_COMPANIES as FOLD_HISTORY_COMPANIES } from "../companyHistoryFold";
import { COMPANY_HISTORIES } from "../companyHistory";
import { LONG_RUN_FROM } from "../tradeCodes";

const ROOT = path.resolve(__dirname, "../../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

/**
 * The board's information architecture, as agreed for release 1: four tabs
 * a reader sees, one per kind of evidence, opening on the Overview; every
 * shelf view inside one Shelf tab; Unmapped only for maintainers.
 */
describe("the K-Beauty tab bar", () => {
  it("shows a reader exactly Overview · Shelf · Exports · Companies, in that order", () => {
    expect(visibleTabs(false).map((t) => t.label)).toEqual(["Overview", "Shelf", "Exports", "Companies"]);
  });

  it("opens on the Overview", () => {
    expect(DEFAULT_TAB).toBe("overview");
    expect(visibleTabs(false)[0].id).toBe(DEFAULT_TAB);
  });

  it("no longer carries the tabs that became views, the drawer or the Companies tab", () => {
    const labels = BOARD_TABS.map((t) => t.label.toLowerCase());
    for (const gone of ["charting skus", "rank movement", "shelf history", "silicon2 brand ranking", "equity index", "universe"])
      expect(labels, gone).not.toContain(gone);
  });

  it("adds Unmapped, last, only behind the maintainers flag", () => {
    expect(visibleTabs(false).some((t) => t.id === "unmapped")).toBe(false);
    const maint = visibleTabs(true);
    expect(maint.map((t) => t.id)).toEqual(["overview", "shelf", "exports", "companies", "unmapped"]);
    expect(maint[maint.length - 1].maintOnly).toBe(true);
    // Nothing else hides behind the flag.
    expect(BOARD_TABS.filter((t) => t.maintOnly).map((t) => t.id)).toEqual(["unmapped"]);
  });

  it("never renders the maintainers' tab without the flag, whatever was asked for", () => {
    expect(resolveTab("unmapped", false)).toBe(DEFAULT_TAB);
    expect(resolveTab("unmapped", true)).toBe("unmapped");
    expect(resolveTab("exports", false)).toBe("exports");
    expect(resolveTab("equity" as never, false)).toBe(DEFAULT_TAB);
  });
});

describe("the Shelf tab's views", () => {
  it("are Today · Movement · Track record · History · Distributor ranking, by length of time, opening on Today", () => {
    expect(SHELF_VIEWS.map((v) => v.label)).toEqual(["Today", "Movement", "Track record", "History", "Distributor ranking"]);
    expect(DEFAULT_SHELF_VIEW).toBe("today");
  });

  it("titles the Track record by what it sets side by side, in the board's words: a listing holds a slot, never a place", () => {
    const track = SHELF_VIEWS.find((v) => v.id === "track")!;
    expect(track.title).toBe("Track record — the latest read beside its last 30 days of reads: which listings keep a slot, and which are spikers");
    expect(track.title).toContain("keep a slot");
    expect(track.title).not.toMatch(/\bplaces?\b/);
    // The one-line Shelf lede describes the latest pair: it stays over Today and Movement only.
    expect([...LATEST_PAIR_VIEWS]).toEqual(["today", "movement"]);
  });

  it("say which old tab each one is, so nobody loses a view in the move", () => {
    const titles = SHELF_VIEWS.map((v) => v.title.toLowerCase()).join(" | ");
    for (const old of ["rank movement", "shelf history", "silicon2 brand ranking"]) expect(titles).toContain(old);
    // Today was the "Charting SKUs" tab; since 21 Oct 2026 the board says "listing" (one ASIN on one marketplace), never "SKU".
    // Today reads one list, the Beauty top 100, in each market: "each list" named a market a list.
    expect(titles).toContain("today — the k-brand listings on each market's latest read of the beauty top 100");
    expect(titles).not.toContain("sku");
  });

  it("put the latest-pair lede above the two views that read the latest pair, and only those", () => {
    expect([...LATEST_PAIR_VIEWS].sort()).toEqual(["movement", "today"]);
  });

  it("render the existing view components, unchanged", () => {
    const src = read("components/kbeauty/ShelfPanel.tsx");
    expect(src).toMatch(/<ShelfGallery captures=\{latest\} priors=\{prior\} onSelect=\{onSelect\} \/>/);
    expect(src).toMatch(/<RankArrows captures=\{latest\} priors=\{prior\} onSelect=\{onSelect\} \/>/);
    expect(src).toMatch(/<ShelfHistoryPanel onSelect=\{onSelect\} \/>/);
    expect(src).toMatch(/<Silicon2Billboard onSelect=\{onSelect\} \/>/);
  });
});

describe("the Exports tab's views", () => {
  it("are Monthly (the default), the long run — labelled by the first year the payload holds, never the declared start — and Korea's share", () => {
    // Korea's share keeps the address and the place in the switch Share of imports had.
    expect(EXPORTS_VIEWS.map((v) => v.id)).toEqual(["monthly", "history", "import-share"]);
    // Before the long run's payload is read: no year claimed.
    expect(EXPORTS_VIEWS.map((v) => v.label)).toEqual(["Monthly", "Long run", "Korea’s share"]);
    expect(exportsViews(2017).map((v) => v.label)).toEqual(["Monthly", "Since 2017", "Korea’s share"]);
    expect(exportsViews(2002).map((v) => v.label)).toEqual(["Monthly", "Since 2002", "Korea’s share"]);
    expect(LONG_RUN_FROM.slice(0, 4)).toBe("2002");
    expect(DEFAULT_EXPORTS_VIEW).toBe("monthly");
  });

  it("name the grain and the span in their tooltips", () => {
    expect(EXPORTS_VIEWS[0].title).toMatch(/^Month by month/);
    expect(EXPORTS_VIEWS[1].title).toMatch(/^Complete calendar years, from Jan 2002 at the earliest: /);
    expect(exportsViews(2017)[1].title).toMatch(/^Complete calendar years from 2017: /);
    expect(EXPORTS_VIEWS[2].title).toMatch(/^Korea's share of Japan's, the EU-27's, the US's and Australia's own make-up and skin-care imports \(HS 3304\)/);
    // The Amazon row's basis is named in the switch's tooltip too: K-brands' slots, from the board's own read — in the three
    // markets whose stores the board reads (Amazon Australia is not read, so Australia's block has no Amazon row).
    expect(EXPORTS_VIEWS[2].title).toMatch(/; and K-brands' Amazon top-100 slots in Japan, the EU-27 and the US, from the board's own read$/);
  });
});

describe("the Companies tab's views", () => {
  it("are Latest period · 10-year view, opening on Latest period — views of one tab, not a new tab", () => {
    expect(COMPANIES_VIEWS.map((v) => v.label)).toEqual(["Latest period", "10-year view"]);
    expect(DEFAULT_COMPANIES_VIEW).toBe("latest");
    expect(BOARD_TABS.map((t) => t.id)).toEqual(["overview", "shelf", "exports", "companies", "unmapped"]);
  });

  it("give the 10-year view the four declared companies, in the declared order, the same everywhere", () => {
    expect(HISTORY_COMPANIES.map((c) => c.id)).toEqual(["amorepacific", "lg-hnh", "cosmax", "kolmar-korea"]);
    expect(DEFAULT_HISTORY_COMPANY).toBe("amorepacific");
    // The client-light list, the fold's list and the declared records never drift apart.
    expect(HISTORY_COMPANIES.map((c) => ({ companyId: c.id, name: c.label }))).toEqual(FOLD_HISTORY_COMPANIES);
    expect(COMPANY_HISTORIES.map((r) => r.companyId)).toEqual(HISTORY_COMPANIES.map((c) => c.id));
    expect(isHistoryCompany("cosmax")).toBe(true);
    expect(isHistoryCompany("apr")).toBe(false);
    expect(isHistoryCompany(undefined)).toBe(false);
  });

  it("never promise ten years of comparisons: the view's own words say what it spans", () => {
    const title = COMPANIES_VIEWS.find((v) => v.id === "history")!.title;
    expect(title).not.toMatch(/10 years|ten years/i);
  });

  it("render the Latest period table and the 10-year card from one panel", () => {
    const src = read("components/kbeauty/CompaniesPanel.tsx");
    expect(src).toMatch(/view === "latest" \? <LatestPeriod [^>]*\/> : <CompanyHistoryView company=\{company\}/);
    // The four names' driver cards link to their 10-year card.
    expect(src).toMatch(/isHistoryCompany\(e\.companyId\) && \(/);
    expect(src).toMatch(/\{\.\.\.companyLink\(e\.companyId\)\}/);
  });
});

describe("the maintainers flag", () => {
  it("is ?maint=1 and nothing looser", () => {
    expect(MAINT_PARAM).toBe("maint");
    expect(parseMaintFlag("?maint=1")).toBe(true);
    expect(parseMaintFlag("maint=1")).toBe(true);
    expect(parseMaintFlag("?node=beauty&maint=1")).toBe(true);
    for (const off of ["", "?", "?maint", "?maint=", "?maint=0", "?maint=true", "?maint=yes", "?Maint=1", "?maintenance=1"])
      expect(parseMaintFlag(off), off).toBe(false);
  });

  it("is unknown on the server and through hydration, so a reader's HTML never carries the maintainers' tab", () => {
    const src = read("components/kbeauty/KBeautyBoard.tsx");
    expect(src).toMatch(/const \[maint, setMaint\] = useState<boolean \| null>\(null\)/);
    // Unknown shows the reader's bar.
    expect(src).toMatch(/visibleTabs\(maint === true\)/);
    // The tab comes from the path, resolved against the flag (routeState.boardRouteFor → resolveTab).
    expect(src).toMatch(/boardRouteFor\(pathname, maint\)/);
    // The board itself does not call useSearchParams: on a prerendered page
    // that would render the whole board on the client only.
    expect(src).not.toMatch(/useSearchParams\s*\(|import[^;]*\buseSearchParams\b/);
  });

  it("follows every navigation, not only Back and Forward — a router.push that drops only the query drops the tab", () => {
    // From /kbeauty?maint=1 the header's K-Beauty button router.push-es to
    // /kbeauty: the path does not change and no popstate fires, so the old
    // popstate-only subscription kept the Unmapped tab on a URL without the
    // flag. useSearchParams changes on every navigation Next commits,
    // query-only ones included; the reader reports it in a layout effect.
    const board = read("components/kbeauty/KBeautyBoard.tsx");
    const reader = read("components/kbeauty/MaintFlag.tsx");
    expect(reader).toMatch(/const on = parseMaintFlag\(useSearchParams\(\)\.toString\(\)\);/);
    expect(reader).toMatch(/useLayoutEffect\(\(\) => onRead\(on\), \[on, onRead\]\)/);
    expect(reader).toMatch(/return null;/);
    // Under its own Suspense boundary with no fallback, so only the reader —
    // which renders nothing — is client-rendered, and the board stays in the HTML.
    expect(board).toMatch(/<Suspense fallback=\{null\}>\s*<MaintFlag onRead=\{setMaint\} \/>\s*<\/Suspense>/);
    expect(board).not.toMatch(/useSyncExternalStore/);
    // What the reader reports, the bar shows: no flag in the new query, no tab.
    for (const search of ["", "?node=beauty", "?maint=0"]) expect(visibleTabs(parseMaintFlag(search)).some((t) => t.maintOnly), search).toBe(false);
    expect(visibleTabs(parseMaintFlag("?maint=1")).map((t) => t.id)).toContain("unmapped");
  });

  it("is documented for maintainers in the README's K-Beauty section", () => {
    expect(read("README.md")).toMatch(/\/kbeauty\?maint=1/);
  });
});

describe("the tab strip's scroll cue", () => {
  it("fades the end with more tabs past it, and nothing when every tab fits", () => {
    expect(navFade({ left: false, right: false })).toBeUndefined();
    expect(navFade({ left: false, right: true })!.maskImage).toBe("linear-gradient(to right, #000 0, #000 calc(100% - 28px), transparent 100%)");
    expect(navFade({ left: true, right: false })!.maskImage).toBe("linear-gradient(to right, transparent 0, #000 20px, #000 100%)");
    expect(navFade({ left: true, right: true })!.WebkitMaskImage).toBe("linear-gradient(to right, transparent 0, #000 20px, #000 calc(100% - 28px), transparent 100%)");
    const src = read("components/kbeauty/KBeautyBoard.tsx");
    expect(src).toMatch(/<nav ref=\{navRef\} aria-label="K-Beauty tabs" className="[^"]*overflow-x-auto" style=\{navFade\(navEdges\)\}>/);
  });

  it("scrolls the active tab clear of both fades, so it is never the one fading out", () => {
    // 320px: a 195px strip at x 12–207; Exports at 157–231 before any scroll. It
    // used to stop at its right edge (scrolled 24), its last letters under the
    // end's 28px fade; now it clears the fade, and Companies' first letters show under it.
    const strip = { left: 12, right: 207 };
    expect(navScrollBy(strip, { left: 157, right: 231 })).toBe(52);
    // Overview, scrolled past on the left: back to clear of the start's 20px fade (the browser stops at 0).
    expect(navScrollBy(strip, { left: -40, right: 19 })).toBe(-72);
    // A tab already clear of both fades stays put.
    expect(navScrollBy(strip, { left: 60, right: 120 })).toBe(0);
    expect(read("components/kbeauty/KBeautyBoard.tsx")).toMatch(/nav\.scrollLeft \+= navScrollBy\(nav\.getBoundingClientRect\(\), btn\.getBoundingClientRect\(\)\);/);
  });
});

describe("what the board mounts", () => {
  const src = read("components/kbeauty/KBeautyBoard.tsx");

  it("mounts a panel for every tab and nothing that left the bar", () => {
    for (const p of ["OverviewPanel", "ShelfPanel", "ExportsPanel", "ExportsLongRun", "CompaniesPanel", "UnmappedPanel", "ReferenceDrawer"]) expect(src, p).toContain(`<${p}`);
    expect(src).toMatch(/<ExportsViews view=\{exportsView\} viewLink=\{exportsViewLink\}>/);
    expect(src).toMatch(/<CompaniesPanel view=\{companiesView\} company=\{historyCompany\} viewLink=\{companiesViewLink\} companyLink=\{historyLink\}/);
    expect(src).not.toMatch(/<EquityIndexPanel|<KBeautyUniversePanel/);
  });

  it("keeps the equity-index route and fold the Overview and Companies are built on", () => {
    for (const f of ["app/api/kbeauty/equity-index/route.ts", "lib/kbeauty/equityIndex.ts", "lib/kbeauty/equityBasket.ts", "lib/kbeauty/useEquityIndex.ts"])
      expect(fs.existsSync(path.join(ROOT, f)), f).toBe(true);
  });

  it("has a Reference button in the header that opens the drawer", () => {
    expect(src).toMatch(/dispatch\(\{ type: "open" \}\)[\s\S]{0,600}?>\s*Reference\s*</);
    expect(src).toMatch(/aria-haspopup="dialog"/);
  });
});
