"use client";

import { Fragment, useEffect, useId, useMemo, useRef, type Dispatch, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useQuotesAll } from "@/lib/hooks";
import { KBEAUTY_COMPANIES, UNIVERSE_CHANGES, UNIVERSE_REVERIFIED, UNIVERSE_REVIEWED_ON } from "@/lib/kbeauty/universe";
import { eraCovers, staleCompanies } from "@/lib/kbeauty/bridge";
import { silicon2Universe } from "@/lib/kbeauty/silicon2Ranking";
import { todayIso } from "@/lib/kbeauty/localDate";
import { ABOUT_THE_DATA, LEAVES_OUT_HEADING } from "@/lib/kbeauty/aboutData";
import { useCompanies } from "@/lib/kbeauty/useCompanies";
import { useShelfHistories } from "@/lib/kbeauty/useShelfHistory";
import { SHELF_NODE } from "@/lib/kbeauty/overview";
import { COMPANY_SHELF_NODES, COMPANY_SHELF_WINDOW_DAYS, companyShelf, nodeShortLabel, onAmazonLeftOut } from "@/lib/kbeauty/companyShelf";
import { andList } from "@/lib/kbeauty/companiesView";
import { MIN_HISTORY_DAYS } from "@/lib/kbeauty/historyNodes";
import { NODES } from "@/lib/kbeauty/nodes";
import { absentListedOwners, heldLaddersLine, laddersFrom, presenceLine, readFrom, readTo, shelfDay, type LadderHistory } from "@/lib/kbeauty/shelfPresence";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { turnoversWithin } from "@/lib/kbeauty/historyText";
import { atLeast } from "@/lib/kbeauty/amazonTerms";
import {
  byTier,
  companySources,
  dayChangeHeader,
  focusWrap,
  mapGroups,
  mapTotals,
  ownedCompanies,
  ownerChain,
  quoteSession,
  REFERENCE_SECTIONS,
  reviewPast,
  searchMap,
  TIER_LABEL,
  type MapFilter,
  type MapGroup,
  type ReferenceAction,
  type ReferenceState,
} from "@/lib/kbeauty/reference";
import { isHistoryCompany, type HistoryCompanyId } from "@/lib/kbeauty/boardTabs";
import { CompanyName } from "./ReferenceLinks";
import { LISTING_LABEL, MATERIALITY, MATERIALITY_JUDGEMENT, OwnerRow, TickerButton } from "./UniverseRows";
import { LongRunDisclosure, PROFILE_ANCHOR_ID, scrollBodyTo } from "./LongRunDisclosure";
import type { LinkProps } from "./links";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";

/**
 * The Reference drawer — the universe map as a lookup that opens over the
 * board instead of a tab the reader has to leave the market for.
 *
 * Opened from the board header's "Reference" button and from any company or
 * brand NAME on the board (ReferenceLinks.tsx); a TICKER still opens the price
 * chart. Three sections: the company profile, a search over the whole map,
 * and "About the data". State and every rule that decides what opens where
 * live in lib/kbeauty/reference.ts, pinned by its tests.
 *
 * ACCESSIBLE AS A MODAL DIALOG: `role="dialog"` with `aria-modal`, focus moved
 * in on open and returned to the control that opened it on close, Tab and
 * Shift+Tab wrapped inside (`focusWrap`), Escape closes from anywhere, and so
 * do Back and Forward. On a phone it is a full-screen sheet; from `sm` up a
 * right-hand panel.
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ReferenceDrawer({
  state,
  dispatch,
  onSelect,
  historyLink,
}: {
  state: ReferenceState;
  dispatch: Dispatch<ReferenceAction>;
  onSelect?: (symbol: string) => void;
  /** A company's 10-year card, for the profile's Long-run disclosure. */
  historyLink?: (id: HistoryCompanyId) => LinkProps;
}) {
  // Portalled to <body>: a fixed overlay inside the board would be clipped
  // by any ancestor that ever gains a transform. Only ever rendered after a
  // click, so `document` exists.
  if (!state.open || typeof document === "undefined") return null;
  return createPortal(<Dialog state={state} dispatch={dispatch} onSelect={onSelect} historyLink={historyLink} />, document.body);
}

function Dialog({
  state,
  dispatch,
  onSelect,
  historyLink,
}: {
  state: ReferenceState;
  dispatch: Dispatch<ReferenceAction>;
  onSelect?: (symbol: string) => void;
  historyLink?: (id: HistoryCompanyId) => LinkProps;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const close = () => dispatch({ type: "close" });
  const today = todayIso();

  // Focus in on open; back to whatever opened it on close. Read on mount:
  // at that moment the opener still holds focus.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (state.section === "search" ? searchRef.current : closeRef.current)?.focus();
    return () => {
      if (opener && document.contains(opener)) opener.focus();
    };
    // Mount/unmount only: the drawer remounts on every open, and a section
    // change inside it must not pull focus back to the top.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape closes from anywhere; Tab is wrapped inside the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dispatch({ type: "close" });
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const els = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      const i = els.indexOf(document.activeElement as HTMLElement);
      const to = focusWrap(i, els.length, e.shiftKey);
      if (to != null) {
        e.preventDefault();
        els[to].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch]);

  // Back and Forward close it. The tabs are addresses, so Back moves the tab
  // behind the sheet; left open, the sheet hid that move — on a phone, where
  // it is full-width, Back looked like it did nothing.
  useEffect(() => {
    const onPop = () => dispatch({ type: "close" });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [dispatch]);

  // A new profile or section starts at its top, not wherever the last one
  // was scrolled to — except About the data opened from a section's "How
  // this is counted →", which starts at the entry that link asked for, and a
  // profile opened at an anchor (the 10-year card's "+N more in Reference":
  // the break list). The body is the entry's offset parent (it is `relative`).
  // An anchor inside the Long-run disclosure may not be drawn yet (its history
  // is read lazily): the disclosure scrolls to it itself once it is.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    if (state.section === "profile" && state.anchor) {
      const at = body.querySelector<HTMLElement>(`#${PROFILE_ANCHOR_ID[state.anchor]}`);
      if (at) scrollBodyTo(at);
      else body.scrollTo({ top: 0 });
      return;
    }
    const el = state.section === "about" && state.aboutEntry ? body.querySelector<HTMLElement>(`#about-${state.aboutEntry}`) : null;
    if (el) body.scrollTop = Math.max(0, el.offsetTop - 8);
    else body.scrollTo({ top: 0 });
  }, [state.section, state.companyId, state.aboutEntry, state.anchor]);

  const groups = useMemo(() => mapGroups(KBEAUTY_COMPANIES, today), [today]);
  const stale = useMemo(() => new Set(staleCompanies(KBEAUTY_COMPANIES, today).map((c) => c.id)), [today]);
  const coverage = useMemo(() => new Set(silicon2Universe()), []);
  const tickers = useMemo(() => [...new Set(KBEAUTY_COMPANIES.map((c) => c.ticker).filter((t): t is string => !!t))], []);
  // Chunked, not truncated: the map passed the quote endpoint's 30-symbol
  // ceiling the day it reached 34 listed issuers.
  const quotesQ = useQuotesAll(tickers);
  // Only a quote that was read: a failed one comes back as zeros (providers.emptyQuote, t 0), and its "0.00%" sat under
  // the day-change header as if it were a session's change. Unread, the row prints no change.
  const readQuotes = useMemo(() => (quotesQ.data ?? []).filter((q) => q.t > 0 && q.price > 0), [quotesQ.data]);
  const quoteBy = useMemo(() => new Map(readQuotes.map((q) => [q.symbol, q.changePct])), [readQuotes]);
  // The session each day change belongs to ("8 Oct"), printed with it: a bare % on a Sunday was Thursday's.
  const sessionBy = useMemo(() => new Map(readQuotes.map((q) => [q.symbol, quoteSession(q.symbol, q.t)])), [readQuotes]);

  const ctx: SectionCtx = { state, dispatch, onSelect, today, groups, stale, coverage, quoteBy, sessionBy, quotesQ, tickers, historyLink };

  return (
    // data-board: the K-beauty board's own text shades (globals.css) reach the drawer, which is portalled out of the board.
    <div data-board="kbeauty" className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={close} aria-hidden />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex h-full w-full flex-col overflow-hidden bg-panel shadow-2xl sm:max-w-xl sm:border-l sm:border-border-strong"
      >
        <header className="shrink-0 border-b border-border px-4 pb-2 pt-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-sm font-semibold text-text">
                K-Beauty · Reference
              </h2>
              <p className="mt-0.5 text-label text-text-faint">Who owns what, on what evidence — and what each data source can and cannot say.</p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label="Close Reference"
              className="shrink-0 rounded border border-border px-2 py-1 text-text-faint hover:border-border-strong hover:text-text focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
            >
              ✕
            </button>
          </div>
          <div role="group" aria-label="Reference sections" className="mt-2 flex flex-wrap gap-1">
            {REFERENCE_SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={state.section === s.id}
                onClick={() => dispatch({ type: "section", section: s.id })}
                className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider transition-colors ${
                  state.section === s.id ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </header>

        <div ref={bodyRef} data-reference-body className="relative min-h-0 flex-1 overflow-y-auto">
          {state.section === "profile" && <Profile ctx={ctx} />}
          {state.section === "search" && <Search ctx={ctx} searchRef={searchRef} />}
          {state.section === "about" && <About entry={state.aboutEntry} />}
        </div>
      </aside>
    </div>
  );
}

interface SectionCtx {
  state: ReferenceState;
  dispatch: Dispatch<ReferenceAction>;
  onSelect?: (symbol: string) => void;
  today: string;
  groups: MapGroup[];
  stale: Set<string>;
  coverage: Set<string>;
  quoteBy: Map<string, number>;
  sessionBy: Map<string, string | null>;
  quotesQ: ReturnType<typeof useQuotesAll>;
  tickers: string[];
  historyLink?: (id: HistoryCompanyId) => LinkProps;
}

/* ── Company profile ──────────────────────────────────────────────── */

function Profile({ ctx }: { ctx: SectionCtx }) {
  const { state, dispatch, onSelect, today, groups, stale, coverage, quoteBy, sessionBy } = ctx;
  const headingId = useId();
  // From the map's own list, not the search groups: a brand that opened on
  // the owner true when it charted can land on a company with no CURRENT
  // brand, which the search grouping leaves out — it still has a profile.
  const company = KBEAUTY_COMPANIES.find((x) => x.id === state.companyId);
  const g = company
    ? (groups.find((x) => x.company.id === company.id) ?? { company, brands: company.brands.filter((b) => eraCovers(b, today)) })
    : null;
  if (!g) {
    return (
      <div className="px-4 py-6">
        <p className="text-sm font-semibold text-text">No company picked</p>
        <p className="mt-1 max-w-[60ch] text-data text-text-dim">
          Search the map, or click any company or brand name on the board to open its profile here. A ticker opens its price chart instead.
        </p>
        <button
          type="button"
          onClick={() => dispatch({ type: "section", section: "search" })}
          className="mt-3 rounded border border-border px-2 py-0.5 text-label uppercase tracking-wider text-text-dim hover:border-accent-2/50 hover:text-text"
        >
          Search the map
        </button>
      </div>
    );
  }
  const c = g.company;
  const chain = ownerChain(c, KBEAUTY_COMPANIES);
  const owns = ownedCompanies(c.id, KBEAUTY_COMPANIES);
  const sources = companySources(c, KBEAUTY_COMPANIES);
  const past = reviewPast(c, today);
  const materiality = MATERIALITY[c.channelMateriality ?? "unassessed"];
  // The clicked brand, when the drawer was opened from a brand name and the
  // brand is still in this company's current set.
  const highlight = state.brand && g.brands.some((b) => b.brand === state.brand) ? [state.brand] : [];

  // The profile's prose with its breaks held (keepTogether): a ticker to the word before it, a "—" or "·" never starting a line.
  return keepTogetherIn(
    <section aria-labelledby={headingId} className="px-4 py-3">
      {state.brand && (
        <p className="mb-1 text-label text-text-faint">
          Opened from <b className="font-semibold text-text-dim">{state.brand}</b>
          {highlight.length === 0 && " — not among this company's current brands"}
        </p>
      )}
      <OwnerRow
        company={c}
        brands={g.brands}
        today={today}
        stale={stale.has(c.id)}
        change={c.ticker ? quoteBy.get(c.ticker) : undefined}
        changeSession={c.ticker ? sessionBy.get(c.ticker) : undefined}
        coverage={coverage}
        onSelect={onSelect}
        profile
        highlight={highlight}
        headingId={headingId}
      />

      <dl className="mt-3 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 border-t border-border pt-3 text-data">
        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Owner chain</dt>
        <dd className="text-text-dim">
          {chain.length === 0 ? (
            <span>{c.listed ? "Listed itself; no parent in the map." : "No parent in the map."}</span>
          ) : (
            <ol className="space-y-0.5">
              {chain.map((s, i) => (
                <li key={s.company.id}>
                  <span className="text-text-faint">{i === 0 ? "rolls into" : "which rolls into"}</span>{" "}
                  {/* The name and its ticker in one no-wrap unit: a no-break space does not hold a button, and "001040.KS — 51.2% held"
                      began a line at 320 ("rolls into CJ Corp" / "001040.KS"). */}
                  <span className="whitespace-nowrap">
                    <CompanyName id={s.company.id} className="text-text">
                      {s.company.nameEn}
                    </CompanyName>
                    {s.company.ticker && (
                      <>
                        {" "}
                        <TickerButton ticker={s.company.ticker} onSelect={onSelect} />
                      </>
                    )}
                  </span>
                  <span className="text-text-faint">
                    {" — "}
                    {s.link.stakePct != null ? `${s.link.stakePct}% held, ` : ""}
                    {s.link.consolidated ? "consolidated" : "equity-method"}
                    {s.link.lookThroughPct != null && s.link.lookThroughPct !== s.link.stakePct ? ` · ${s.link.lookThroughPct}% look-through` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </dd>

        {owns.length > 0 && (
          <>
            <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Owns, in the map</dt>
            <dd className="text-text-dim">
              {owns.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && " · "}
                  <CompanyName id={o.id} className="text-text">
                    {o.nameEn}
                  </CompanyName>
                  {o.parent?.stakePct != null && <span className="num text-text-faint"> {o.parent.stakePct}%</span>}
                </span>
              ))}
            </dd>
          </>
        )}

        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Listing</dt>
        <dd className="text-text-dim">
          {c.ticker ? (
            <>
              <TickerButton ticker={c.ticker} onSelect={onSelect} /> <span className="text-text-faint">— opens the price chart</span>
            </>
          ) : c.confidence === "unresolved" ? (
            "Not a company — the brands whose parent could not be established."
          ) : (
            <>
              {LISTING_LABEL[c.ipoState ?? "none"].toLowerCase()}
              {c.ipoStatus && <span className="text-text-faint"> — {c.ipoStatus}</span>}
            </>
          )}
        </dd>

        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Confidence</dt>
        <dd className="text-text-dim">
          {c.confidence}
          {past && <span className="text-caution"> — past its review date, shown as uncertain until re-checked</span>}
        </dd>

        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Review by</dt>
        <dd className={`num ${past ? "text-caution" : "text-text-dim"}`}>{c.reviewBy ?? "no date set"}</dd>

        {c.confidence !== "unresolved" && (c.channelMateriality ?? "unassessed") !== "unassessed" && (
          <>
            <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Amazon channel</dt>
            <dd className="text-text-dim">
              {materiality.label}
              {/* The note states the judgement's reason; the marker says it is one ("A direct-to-Amazon brand." alone read as a measured fact). */}
              {/* A no-break space before "·", so a line never starts with it. */}
              <span className="text-text-faint">{"\u00a0· "}{MATERIALITY_JUDGEMENT}</span>
              <span className="block text-label text-text-faint">{c.channelNote ?? materiality.title}</span>
              {/* What the shelf shows, read live — the note above says only why the label was given. */}
              {c.brands.length > 0 && <ShelfPresence companyId={c.id} />}
            </dd>
          </>
        )}

        <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Sources</dt>
        <dd className="text-text-dim">
          {sources.length === 0 ? (
            <span className="text-text-faint">No company-level source linked; brand sources sit on the brand chips above.</span>
          ) : (
            <ul className="space-y-0.5">
              {sources.map((s) => (
                <li key={s.href}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-accent-2">
                    {s.label}
                  </a>
                  <span className="text-text-faint"> — {s.supports.join("; ")}</span>
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>

      {/* The 14 core names: the revenue lines not compared with exports, each with its declared reason. */}
      <NotCompared companyId={c.id} />

      {/* The four names with a 10-year view: their whole filed history, every break and its source. */}
      {isHistoryCompany(c.id) && (
        <LongRunDisclosure companyId={c.id} historyLink={ctx.historyLink} onLeave={() => dispatch({ type: "close" })} anchor={state.anchor === "breaks" ? "breaks" : null} />
      )}
    </section>
  );
}

/* ── Search the map ───────────────────────────────────────────────── */

function Search({ ctx, searchRef }: { ctx: SectionCtx; searchRef: RefObject<HTMLInputElement | null> }) {
  const { state, dispatch, onSelect, today, groups, stale, coverage, quoteBy, sessionBy, quotesQ, tickers } = ctx;
  const totals = useMemo(() => mapTotals(groups), [groups]);
  const dayChange = useMemo(() => dayChangeHeader(quotesQ.data ?? []), [quotesQ.data]);
  const lastChange = UNIVERSE_CHANGES[UNIVERSE_CHANGES.length - 1];
  const hits = useMemo(() => searchMap(groups, state.query, state.filter), [groups, state.query, state.filter]);
  const tiers = useMemo(() => byTier(hits), [hits]);
  const narrowed = state.query.trim() !== "" || state.filter !== "all";
  const filters: [MapFilter, string][] = [
    ["all", `All ${totals.companies}`],
    ["listed", `Listed ${totals.listed}`],
    ["private", `Private ${totals.privateNamed}`],
    ["unverified", "Needs verify"],
  ];

  return (
    <section aria-label="Search the map">
      <div className="border-b border-border px-4 py-3">
        <p
          className="text-label uppercase tracking-wider text-text-faint"
          title={
            `${UNIVERSE_REVERIFIED.reread} rows re-read against primary sources and ${UNIVERSE_REVERIFIED.spotChecked} more corrected on specific facts from primary filings, by ${UNIVERSE_REVERIFIED.on}; the other rows date from the ${UNIVERSE_REVIEWED_ON} full review.` +
            UNIVERSE_CHANGES.map((x) => ` ${x.on}: ${x.what}.`).join("")
          }
        >
          {/* Each dated part keeps its date on one line: at 390px "last change 2026-10-12" broke inside the date. */}
          {totals.companies} companies · {totals.brands} brands · <span className="whitespace-nowrap">full review {UNIVERSE_REVIEWED_ON}</span> ·{" "}
          <span className="whitespace-nowrap">{UNIVERSE_REVERIFIED.reread + UNIVERSE_REVERIFIED.spotChecked} rows updated {UNIVERSE_REVERIFIED.on}</span>
          {lastChange && <> · <span className="whitespace-nowrap">last change {lastChange.on}</span></>}
        </p>
        <label className="mt-2 block">
          <span className="sr-only">Search companies, brands and tickers</span>
          <input
            ref={searchRef}
            type="search"
            value={state.query}
            onChange={(e) => dispatch({ type: "query", query: e.target.value })}
            placeholder="Company, brand, Korean name or ticker"
            className="w-full rounded border border-border bg-bg px-2 py-1 text-data text-text placeholder:text-text-faint focus:border-accent-2/60 focus:outline-none"
          />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={state.filter === id}
              onClick={() => dispatch({ type: "filter", filter: id })}
              className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider transition-colors ${
                state.filter === id ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-label text-text-faint">
          Grouped by <b className="text-text-dim">owner</b>, brands nested underneath. A name opens its profile; a ticker opens its price chart.
        </p>
        {dayChange && <p className="mt-1 text-label text-text-faint">{dayChange}</p>}
        {stale.size > 0 && <p className="mt-1 text-label text-caution">{`${stale.size} mapping${stale.size === 1 ? "" : "s"} past review date — confidence downgraded.`}</p>}
      </div>

      {/* Never a silent cut: the count says how much of the map is on screen. */}
      <p className="px-4 pt-2 text-label text-text-faint" aria-live="polite">
        {hits.length === 0
          ? `No company or brand in the map matches${state.query.trim() ? ` “${state.query.trim()}”` : ""}${state.filter !== "all" ? " under this filter" : ""}.`
          : narrowed
            ? `${hits.length} of ${totals.companies} companies`
            : `All ${totals.companies} companies`}
      </p>

      {tiers.map(([tier, list]) => (
        <section key={tier} className="mt-1">
          <h3 className="sticky top-0 z-[1] border-y border-border bg-panel-2 px-4 py-1 text-label font-semibold uppercase tracking-wider text-text-dim">
            {TIER_LABEL[tier]}
            <span className="num ml-2 font-normal">{list.length}</span>
          </h3>
          {list.map((h) => (
            <OwnerRow
              key={h.company.id}
              company={h.company}
              brands={h.brands}
              today={today}
              stale={stale.has(h.company.id)}
              change={h.company.ticker ? quoteBy.get(h.company.ticker) : undefined}
              changeSession={h.company.ticker ? sessionBy.get(h.company.ticker) : undefined}
              coverage={coverage}
              onSelect={onSelect}
              onOpen={(id) => dispatch({ type: "show_company", companyId: id })}
              highlight={h.matchedBrands}
            />
          ))}
        </section>
      ))}
    </section>
  );
}

/* ── About the data ───────────────────────────────────────────────── */

function About({ entry }: { entry: ReferenceState["aboutEntry"] }) {
  // Every entry's text with its breaks held (keepTogether): "21 Oct 2026", "top-10", "K-brand", a ticker, a "—" or "·".
  return keepTogetherIn(
    <section aria-label="About the data" className="px-4 py-3">
      <p className="max-w-[70ch] text-data text-text-dim">
        One entry per source the board reads: what it measures, how often and how late it arrives, and what it cannot tell you. Where a source is missing or a figure is incomplete, it is left out — never estimated; each entry says what the board leaves out, and why.
      </p>
      <div className="mt-3 space-y-4">
        {ABOUT_THE_DATA.map((s) => (
          // The entry a link asked for is marked in the interface accent — a
          // place in the drawer, not a signal.
          <article key={s.id} id={`about-${s.id}`} aria-current={entry === s.id ? "true" : undefined} className={`rounded border p-3 ${entry === s.id ? "border-accent-2/60" : "border-border"}`}>
            <h3 className="text-sm font-semibold text-text">{s.name}</h3>
            {/* A "—" or "·" never begins a line (keepTogether, over the section): at 390 the Amazon entry's "…; Companies" / "— On Amazon · last 30 days" did. */}
            <p className="mt-0.5 text-label text-text-faint">Read on: {s.feeds}</p>
            <dl className="mt-2 space-y-2 text-data">
              <div>
                <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Measures</dt>
                <dd className="mt-0.5 text-text-dim">
                  {s.measures}
                  {s.readings && (
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                      {s.readings.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Cadence and lag</dt>
                <dd className="mt-0.5 text-text-dim">{s.cadence}</dd>
              </div>
              <div>
                <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">Limits</dt>
                <dd className="mt-0.5">
                  <ul className="list-disc space-y-0.5 pl-4 text-text-dim">
                    {s.limits.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </dd>
              </div>
              {s.leavesOut.length > 0 && (
                <div>
                  <dt className="text-micro font-semibold uppercase tracking-wider text-text-faint">{LEAVES_OUT_HEADING}</dt>
                  <dd className="mt-0.5">
                    <ul className="list-disc space-y-0.5 pl-4 text-text-dim">
                      {s.leavesOut.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                    {s.id === "amazon" && <ShelfCoverage />}
                  </dd>
                </div>
              )}
            </dl>
            {/* A line the source's terms require, on its own, word for word (the Census Bureau's notice). */}
            {s.notice && <p className="mt-2 text-data text-text-dim">{s.notice}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

/**
 * A core company's revenue lines that are exported but NOT compared, each
 * with its declared reason (companyDrivers `notComparedWhy`, the register
 * rule, or the generic one) — read from the Companies payload (the tab's own
 * query), so it is the same record the tab folded. Nothing for a company
 * outside the 14, or while the payload is not loaded.
 */
function NotCompared({ companyId }: { companyId: string }) {
  const q = useCompanies();
  const e = q.data?.companies.find((x) => x.companyId === companyId);
  const lines = e?.fold.lines.filter((l) => l.exportLinked && !l.compared && l.notCompared) ?? [];
  if (!lines.length) return null;
  return (
    <section aria-label="Not compared" className="mt-3 border-t border-border pt-3">
      <h3 className="text-micro font-semibold uppercase tracking-wider text-text-faint">
        Not compared with exports · {e!.fold.current.label} against {e!.fold.prior.label}
      </h3>
      <ul className="mt-1 space-y-1 text-label leading-snug">
        {lines.map((l) => (
          <li key={l.id} className="text-text-dim">
            <span className="text-text">{l.label}</span>
            <span className="block text-micro text-text-faint">{l.notCompared}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every ladder the board reads, in declared order (Beauty, Facial skin care, Makeup). */
const LADDER_KEYS = NODES.map((n) => n.key);

/** The untitled-slot rank bands, in rank order, as the ledger keys them. */
const BLIND_BANDS = ["1-30", "31-50", "51-80", "81-100"] as const;

/**
 * Every ladder's history — the Shelf tab's own queries — named by its short
 * label, once ALL of them are loaded: null before, and null if any read
 * failed, so a line built from them never names an owner absent while
 * another ladder's slots are still missing.
 */
function useLadders(): { ladders: LadderHistory[] | null; queries: ReturnType<typeof useShelfHistories> } {
  const queries = useShelfHistories(LADDER_KEYS);
  const ladders = queries.every((q) => q.data) ? LADDER_KEYS.map((key, i) => ({ label: nodeShortLabel(key), history: queries[i].data! })) : null;
  return { ladders, queries };
}

/**
 * A profile's live shelf line (shelfPresence.presenceLine), across every
 * ladder; nothing until all are read. A subsidiary that is a row of its own
 * holds its slots under its own id, so the line names it as left out.
 */
function ShelfPresence({ companyId }: { companyId: string }) {
  const { ladders } = useLadders();
  const children = useMemo(() => KBEAUTY_COMPANIES.filter((x) => x.parent?.companyId === companyId && x.brands.length > 0).map((x) => x.nameEn), [companyId]);
  const line = ladders ? presenceLine(companyId, ladders, children) : null;
  if (!line) return null;
  return <span className="mt-0.5 block text-label text-text-dim">{keepTogetherIn(line)}</span>;
}

/**
 * The Amazon entry's live coverage facts, which the Shelf · History view no
 * longer prints on its face: the attributed share of banked slot-days and
 * the untitled share by rank band (the Beauty ladder, as soon as it is
 * read); then, once every ladder is read, the listed owners with no
 * attributed slot on ANY of them (a floor, not proof of absence), the
 * ladders History holds back, and the companies whose On Amazon block is
 * left out because their only lanes were read too few days.
 * (Each market-wide turnover is dated on its own card in Shelf · History; the
 * rule is in the Amazon entry, once.)
 */
function ShelfCoverage() {
  const { ladders, queries } = useLadders();
  const companiesQ = useCompanies();
  const at = (key: string) => queries[LADDER_KEYS.indexOf(key)]?.data;
  const h = at(SHELF_NODE);
  if (!h || !h.window.dates.length) return null;
  const absent = ladders ? absentListedOwners(KBEAUTY_COMPANIES, ladders) : [];
  const held = ladders ? heldLaddersLine(ladders) : null;
  // The On Amazon block reads Beauty and Facial skin care only (companyShelf.COMPANY_SHELF_NODES), as the card does.
  const [root, face] = COMPANY_SHELF_NODES.map(at);
  const leftOut =
    root && face && companiesQ.data
      ? companiesQ.data.companies
          .filter((e) => e.record.kind !== "odm" && e.record.kind !== "distributor")
          .filter((e) => onAmazonLeftOut(companyShelf({ [COMPANY_SHELF_NODES[0]]: root, [COMPANY_SHELF_NODES[1]]: face }, { companyId: e.companyId, ticker: e.record.ticker })))
          .map((e) => e.fold.name)
      : [];
  // A floor, printed by atLeast as every floor is: rounded down (6,398 of 38,195 is 16.75%, so "≥16.8%" claimed more than the reads
  // hold), to its first non-zero decimal under 0.1, and a zero bare. No slot-day banked reads as zero, never a division by it.
  const share = `${atLeast(h.totalSlotDays ? (100 * h.attributedSlotDays) / h.totalSlotDays : 0, 1)}%`;
  // Its days are the days READ, as the absent-owner line's below: a window end can be a day every lane failed on.
  const beauty = [{ label: "Beauty", history: h }];
  const [from, to] = [readFrom(beauty), readTo(beauty)];
  if (!from) return null;
  // Both figures count every day read: a market-wide turnover among them is spanned, and said so (framing point 4), as the scorecard says it.
  const spanned = turnoversWithin(h.marketEvents, from, to);
  return keepTogetherIn(
    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-text-dim">
      <li>
        {/* Each band held to its figure, and a no-break space before each "·": at 320 a line began "· 31–50 1.4%", and "K-" / "brands" and "slot-" / "days" split at the hyphen. */}
        On the Beauty list, {shelfDay(from, to)} to {dayMonthLabel(to)}: <span className="whitespace-nowrap">K-brands</span> hold <span className="num">{share}</span> of banked <span className="whitespace-nowrap">slot-days</span>; untitled slots by rank band{" "}
        {BLIND_BANDS.map((b, i) => (
          <Fragment key={b}>
            {i > 0 && " "}
            <span className="whitespace-nowrap">
              {b.replace("-", "–")} <span className="num">{h.blindByBand[b]}%</span>
              {i < BLIND_BANDS.length - 1 && "\u00a0·"}
            </span>
          </Fragment>
        ))}
        .{spanned && ` Both count every day read, so they span ${spanned}.`}
      </li>
      {/* The list says what it is itself; no static sentence above points at it, so nothing points at a list not shown. */}
      {ladders && absent.length > 0 && (
        <li>
          Listed owners with no attributed slot on any list, in any market, on any day read to {dayMonthLabel(readTo(ladders))} ({laddersFrom(ladders)}) — a floor, not proof of absence:{" "}
          {absent.map((c) => `${c.nameEn}${c.ticker ? ` ${c.ticker}` : ""}`).join(" · ")}.
        </li>
      )}
      {held && <li>{held}</li>}
      {leftOut.length > 0 && (
        <li>
          Companies › On Amazon · last {COMPANY_SHELF_WINDOW_DAYS} days is left out for {andList(leftOut)}: their only slots on the {andList(COMPANY_SHELF_NODES.map(nodeShortLabel))} lists in
          that window are on lanes read on fewer than {MIN_HISTORY_DAYS} of its days.
        </li>
      )}
    </ul>
  );
}
