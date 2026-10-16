import type { DataSourceId } from "./aboutData";
import { buildIndex, eraCovers, resolveBrand, type UniverseIndex } from "./bridge";
import type { BrandOwnership, Company, ParentLink, Tier } from "./types";

/**
 * The Reference drawer's logic — pure, client-safe, pinned by
 * lib/kbeauty/__tests__/reference.test.ts.
 *
 * WHY A DRAWER. The universe map is a LOOKUP — whose P&L a brand lands in,
 * through which chain, on what evidence — and as a tab it was a 68-row page a
 * reader had to leave the market to consult. The drawer opens over whatever
 * they are reading: from the board header, or by clicking a company or brand
 * NAME anywhere on the board (a ticker still opens the price chart). Closing
 * it returns them exactly where they were.
 *
 * Three sections: a company's profile (the Universe row, fully expanded, plus
 * its owner chain, sources and review date), a search over the whole map with
 * the Universe tab's filters, and "About the data" (aboutData.ts).
 */

/* ── The map, as the Universe tab grouped it ─────────────────────────── */

export type MapFilter = "all" | "listed" | "private" | "unverified";

export interface MapGroup {
  company: Company;
  /** The brands whose ownership era covers today. */
  brands: BrandOwnership[];
}

/**
 * Companies with their currently effective brands attached — the Universe
 * tab's exact rule, moved here so the drawer and its tests share it. A brand
 * owner with no current brand drops out (its brands were all sold); every
 * other tier stays, since an ODM or distributor matters without brands.
 */
export function mapGroups(companies: Company[], today: string): MapGroup[] {
  return companies
    .map((c) => ({ company: c, brands: c.brands.filter((b) => eraCovers(b, today)) }))
    .filter((g) => g.brands.length > 0 || g.company.tier !== "brand_owner");
}

/**
 * The Universe tab's filters, same predicates. "Private" excludes the
 * synthetic unresolved bucket — it is unlisted but is not a company anyone
 * established as private; it is counted under "Needs verify" instead.
 */
export function matchesFilter(g: MapGroup, filter: MapFilter): boolean {
  const c = g.company;
  switch (filter) {
    case "all":
      return true;
    case "listed":
      return c.listed;
    case "private":
      return !c.listed && c.confidence !== "unresolved";
    case "unverified":
      return c.confidence === "unresolved" || c.brands.some((b) => b.confidence === "uncertain" || b.confidence === "unresolved");
  }
}

export function mapTotals(groups: MapGroup[]) {
  return {
    companies: groups.length,
    brands: groups.reduce((n, g) => n + g.brands.length, 0),
    listed: groups.filter((g) => g.company.listed).length,
    // Counted with the SAME predicate the filter applies, so the chip's
    // number always equals the list it produces.
    privateNamed: groups.filter((g) => matchesFilter(g, "private")).length,
  };
}

/**
 * Fold a name for searching: diacritics folded (NFD → strip combining marks
 * → NFC, the recomposition keeping Hangul and katakana intact — see the
 * matcher rules), case dropped, and spacing and punctuation removed, so
 * "rom&nd", "romnd", "Dr. Jart" and "drjart" all meet.
 */
export function foldSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s.\-_'’`&+:·,;()/\\[\]]+/g, "");
}

export interface MapHit extends MapGroup {
  /** Canonical names of the brands the query matched, for highlighting. */
  matchedBrands: string[];
}

/**
 * Search the map: a company matches on its English or Korean name, ticker or
 * id; a brand on its name, Korean or Japanese name, or any alias. A brand hit
 * brings its owner with it. Every match is returned — the list is scrolled,
 * never cut.
 */
export function searchMap(groups: MapGroup[], query: string, filter: MapFilter): MapHit[] {
  const q = foldSearch(query);
  const out: MapHit[] = [];
  for (const g of groups) {
    if (!matchesFilter(g, filter)) continue;
    if (!q) {
      out.push({ ...g, matchedBrands: [] });
      continue;
    }
    const c = g.company;
    const companyHit = [c.nameEn, c.nameKo, c.ticker, c.id].some((f) => f && foldSearch(f).includes(q));
    const matchedBrands = g.brands
      .filter((b) => [b.brand, b.brandKo, b.brandJa, ...(b.aliases ?? [])].some((f) => f && foldSearch(f).includes(q)))
      .map((b) => b.brand);
    if (companyHit || matchedBrands.length) out.push({ ...g, matchedBrands });
  }
  return out;
}

export const TIER_LABEL: Record<Tier, string> = {
  brand_owner: "Brand owners",
  conglomerate: "Holding companies",
  odm_oem: "ODM / OEM",
  distributor: "Distribution & export",
  retailer: "Retail",
  packaging: "Packaging & components",
};

export const TIER_ORDER: Tier[] = ["brand_owner", "conglomerate", "odm_oem", "distributor", "retailer", "packaging"];

/** Grouped by tier in declared order; within a tier, biggest portfolios
 *  first, then listed before private, then by name — the Universe tab's order. */
export function byTier<T extends MapGroup>(groups: T[]): [Tier, T[]][] {
  const m = new Map<Tier, T[]>();
  for (const g of groups) m.set(g.company.tier, [...(m.get(g.company.tier) ?? []), g]);
  return TIER_ORDER.filter((t) => m.has(t)).map((t) => [
    t,
    [...m.get(t)!].sort(
      (a, b) =>
        b.brands.length - a.brands.length ||
        Number(b.company.listed) - Number(a.company.listed) ||
        a.company.nameEn.localeCompare(b.company.nameEn),
    ),
  ]);
}

/* ── A company's profile ─────────────────────────────────────────────── */

export interface ChainStep {
  /** The company this step rolls into. */
  company: Company;
  /** The link from the step below to it. */
  link: ParentLink;
}

/**
 * The owner chain upward, nearest parent first, to the top of the map's
 * declared chain. The Universe row printed one level ("rolls into …"); a
 * reader on an opco needs the whole way up to know which ticker carries it.
 * Cycle-safe and depth-capped, like `listedAncestor` in bridge.ts.
 */
export function ownerChain(company: Company, companies: Company[], maxDepth = 6): ChainStep[] {
  const byId = new Map(companies.map((c) => [c.id, c]));
  const out: ChainStep[] = [];
  const seen = new Set([company.id]);
  let cur = company;
  while (cur.parent && out.length < maxDepth) {
    const up = byId.get(cur.parent.companyId);
    if (!up || seen.has(up.id)) break;
    out.push({ company: up, link: cur.parent });
    seen.add(up.id);
    cur = up;
  }
  return out;
}

/** Companies in the map whose declared parent is this one. */
export function ownedCompanies(companyId: string, companies: Company[]): Company[] {
  return companies.filter((c) => c.parent?.companyId === companyId);
}

export interface SourceRef {
  href: string;
  /** The host, so a reader sees whose document it is before opening it. */
  label: string;
  /** Which facts on the profile rest on it. */
  supports: string[];
}

function hostOf(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

/**
 * The documents a company's own facts rest on — its record, its parent link
 * and its read-throughs — deduplicated by URL with every fact each one
 * supports. Brand-level sources stay on the brand chips they belong to.
 */
export function companySources(company: Company, companies: Company[]): SourceRef[] {
  const byId = new Map(companies.map((c) => [c.id, c]));
  const acc = new Map<string, SourceRef>();
  const add = (href: string | undefined, what: string) => {
    if (!href) return;
    const ref = acc.get(href) ?? { href, label: hostOf(href), supports: [] };
    if (!ref.supports.includes(what)) ref.supports.push(what);
    acc.set(href, ref);
  };
  add(company.source, "company record");
  if (company.parent) add(company.parent.source, `parent link to ${byId.get(company.parent.companyId)?.nameEn ?? company.parent.companyId}`);
  for (const rt of company.readThrough ?? [])
    add(rt.source, `${rt.relation === "equity_stake" ? "equity stake" : rt.relation === "odm" ? "ODM link" : "distribution link"} via ${byId.get(rt.companyId)?.nameEn ?? rt.companyId}`);
  return [...acc.values()];
}

/** Past its review date = its confidence is shown downgraded, as on the map. */
export function reviewPast(company: Company, today: string): boolean {
  return !!company.reviewBy && company.reviewBy < today;
}

/* ── The map's day change ────────────────────────────────────────────── */

/** "KRX" for a Korean listing (.KS, .KQ); "US" for the map's one US listing (EL). */
export function quoteMarket(symbol: string): "KRX" | "US" {
  return /\.(KS|KQ)$/i.test(symbol) ? "KRX" : "US";
}

/**
 * The session a quote's day change belongs to: the date of its last update in
 * its exchange's own time zone (Seoul for KRX, New York for a US listing),
 * as "8 Oct". The map printed a bare "−1.88%" beside each listed company; on
 * a Sunday that was Thursday's KRX close against Wednesday's, and nothing
 * said so. Null when the quote carries no time (no quote was read).
 */
export function quoteSession(symbol: string, t: number | null | undefined): string | null {
  if (!t) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: quoteMarket(symbol) === "KRX" ? "Asia/Seoul" : "America/New_York",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(t * 1000));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")} ${part("month")}`;
}

/**
 * The line over the map's list that says what its percentages are: "Day
 * change, latest session against the one before: KRX 8 Oct · US 9 Oct".
 * One date per market — or each date, where quotes in one market disagree.
 * Null with no dated quote.
 */
export function dayChangeHeader(quotes: readonly { symbol: string; t?: number | null }[]): string | null {
  // market → session label → its latest update, so a market's dates print oldest first.
  const by = new Map<string, Map<string, number>>();
  for (const q of quotes) {
    const s = quoteSession(q.symbol, q.t);
    if (!s) continue;
    const m = by.get(quoteMarket(q.symbol)) ?? new Map<string, number>();
    m.set(s, Math.max(m.get(s) ?? 0, q.t!));
    by.set(quoteMarket(q.symbol), m);
  }
  if (!by.size) return null;
  const order = ["KRX", "US"];
  const parts = [...by.entries()]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([m, s]) => `${m} ${[...s.entries()].sort((a, b) => a[1] - b[1]).map(([d]) => d).join(", ")}`);
  return `Day change, latest session against the one before: ${parts.join(" · ")}. Quotes may be delayed.`;
}

/* ── Opening the drawer ──────────────────────────────────────────────── */

export type ReferenceSection = "profile" | "search" | "about";

/**
 * A place inside a company profile a link can ask for: "breaks" is the
 * Long-run disclosure's numbered break list, where the 10-year card's
 * "+N more in Reference" promises the rest of the breaks are.
 */
export type ProfileAnchor = "breaks";

export const REFERENCE_SECTIONS: readonly { id: ReferenceSection; label: string }[] = [
  { id: "profile", label: "Company profile" },
  { id: "search", label: "Search the map" },
  { id: "about", label: "About the data" },
];

export interface ReferenceState {
  open: boolean;
  section: ReferenceSection;
  companyId: string | null;
  /** A brand to highlight on the profile — the name the reader clicked. */
  brand: string | null;
  query: string;
  filter: MapFilter;
  /**
   * The "About the data" entry a "How this is counted →" link asked for, so
   * the drawer opens scrolled to it and marks it; null when About was opened
   * from its own section button.
   */
  aboutEntry: DataSourceId | null;
  /** The profile section a link asked for, so the drawer opens scrolled to it; null opens the profile at its top. */
  anchor: ProfileAnchor | null;
}

/**
 * Closed, and set to open on the map: a reader pressing "Reference" with
 * nothing picked is looking something up.
 */
export const INITIAL_REFERENCE: ReferenceState = {
  open: false,
  section: "search",
  companyId: null,
  brand: null,
  query: "",
  filter: "all",
  aboutEntry: null,
  anchor: null,
};

export type ReferenceTarget =
  | { section: "profile"; companyId: string; brand?: string; anchor?: ProfileAnchor }
  | { section: "search"; query: string };

/** A company name → its profile (at `anchor`, when a link asks for one). An id
 *  the map does not hold searches for it instead, so the drawer says "no
 *  match" rather than opening on nothing. */
export function targetForCompany(companyId: string, companies: Company[], anchor?: ProfileAnchor): ReferenceTarget {
  return companies.some((c) => c.id === companyId)
    ? { section: "profile", companyId, ...(anchor ? { anchor } : {}) }
    : { section: "search", query: companyId };
}

/**
 * A brand name → its owner's profile, with the brand highlighted.
 *
 * Resolved through the same bridge every other surface uses, so the drawer
 * can never name a different owner than the row the reader clicked. Tried at
 * each date given, in order — today first (the drawer is the CURRENT map),
 * then the date the row was read on, so a brand that has since changed hands
 * still opens on the owner that was true when it charted. A brand the map
 * does not carry opens the search with its name, which then says so.
 */
export function targetForBrand(brand: string, dates: string[], index: UniverseIndex): ReferenceTarget {
  for (const d of dates) {
    const r = resolveBrand(index, brand, d);
    if (r) return { section: "profile", companyId: r.company.id, brand: r.ownership.brand };
  }
  return { section: "search", query: brand };
}

export type ReferenceAction =
  | { type: "open" }
  | { type: "open_target"; target: ReferenceTarget }
  | { type: "section"; section: ReferenceSection }
  | { type: "query"; query: string }
  | { type: "filter"; filter: MapFilter }
  | { type: "show_company"; companyId: string }
  | { type: "open_about"; entry: DataSourceId }
  | { type: "close" };

/**
 * The drawer's state machine. Closing keeps the section, company and search,
 * so reopening from the header returns the reader to where they were. It
 * forgets a profile anchor: the anchor is where a link ASKED to land, not
 * where the reader left off — kept, the header's Reference reopened LG H&H at
 * its break list after the reader had scrolled back to the top and closed.
 */
export function referenceReducer(state: ReferenceState, action: ReferenceAction): ReferenceState {
  switch (action.type) {
    case "open":
      return { ...state, open: true };
    case "open_target": {
      const t = action.target;
      if (t.section === "profile") return { ...state, open: true, section: "profile", companyId: t.companyId, brand: t.brand ?? null, anchor: t.anchor ?? null };
      // A search opened for a specific name clears the filter, or a brand
      // hidden by "Listed" would read as missing from the map.
      return { ...state, open: true, section: "search", query: t.query, filter: "all" };
    }
    case "show_company":
      return { ...state, section: "profile", companyId: action.companyId, brand: null, anchor: null };
    case "open_about":
      // A section's "How this is counted →" link: About, at the entry that
      // defines the section's numbers.
      return { ...state, open: true, section: "about", aboutEntry: action.entry, anchor: null };
    case "section":
      // Picked from the drawer's own buttons: no entry or anchor was asked for.
      return { ...state, section: action.section, aboutEntry: null, anchor: null };
    case "query":
      return { ...state, query: action.query };
    case "filter":
      return { ...state, filter: action.filter };
    case "close":
      return { ...state, open: false, anchor: null };
  }
}

/* ── Focus trap ──────────────────────────────────────────────────────── */

/**
 * Where Tab must send focus to keep it inside the dialog: the index of the
 * focusable element to move to, or null to let the browser move it normally.
 * Wraps at both ends, and pulls focus back in when it is somewhere else.
 */
export function focusWrap(current: number, count: number, shift: boolean): number | null {
  if (count <= 0) return null;
  if (current < 0) return shift ? count - 1 : 0;
  if (shift && current === 0) return count - 1;
  if (!shift && current === count - 1) return 0;
  return null;
}

/** One index per page load is plenty: the map is a constant. */
let cachedIndex: { companies: Company[]; index: UniverseIndex } | null = null;
export function universeIndex(companies: Company[]): UniverseIndex {
  if (cachedIndex?.companies !== companies) cachedIndex = { companies, index: buildIndex(companies) };
  return cachedIndex.index;
}
