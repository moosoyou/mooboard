"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuotesAll } from "@/lib/hooks";
import { KBEAUTY_COMPANIES, UNIVERSE_REVERIFIED, UNIVERSE_REVIEWED_ON } from "@/lib/kbeauty/universe";
import { eraCovers, staleCompanies } from "@/lib/kbeauty/bridge";
import { silicon2Universe } from "@/lib/kbeauty/silicon2Ranking";
import { EXPRESSION_CHIP } from "@/lib/kbeauty/signal";
import { todayIso } from "@/lib/kbeauty/localDate";
import { clickSelectsRow, ROW_NOTE } from "@/lib/kbeauty/rowSelect";
import type {
  BrandOwnership,
  ChannelMateriality,
  Company,
  Confidence,
  IpoState,
  Tier,
} from "@/lib/kbeauty/types";

/**
 * K-Beauty · Universe — the coverage map, organised BY OWNER.
 *
 * Grouping is company-first and brands nest underneath, because the question
 * this map exists to answer is "whose P&L does a brand land in". An
 * alphabetical brand list scatters Amorepacific's fourteen brands across the
 * page and makes the one fact that matters — that they are all one position —
 * invisible.
 *
 * Tradability is rendered, never implied: a listed owner shows its ticker and
 * live price; an unlisted one shows why (private / IPO pending) and, when a
 * listed company manufactures, distributes or holds equity in it, that
 * read-through is labelled separately as the different thing it is.
 */

const EXPRESSION_LABEL = {
  direct: "DIRECT",
  diluted: "DILUTED",
  none_private: "PRIVATE",
  ipo_pending: "IPO PENDING",
  unresolved: "PARENT NOT VERIFIED",
} as const;

/**
 * The unlisted chip, read from the DECLARED state rather than sniffed out of
 * the prose beside it. The panel used to run its own keyword test — and a
 * different one from the bridge's, missing a keyword — so the same company
 * could carry one label here and resolve to another everywhere else.
 */
const LISTING_LABEL: Record<IpoState, string> = {
  none: "PRIVATE",
  exploring: "LISTING REPORTED",
  pending: "IPO PENDING",
  blocked: "PRIVATE · ROUTE SHUT",
};

/** Confidence is an ORDERED ladder, so the strong end is neutral and only the
 *  weak end takes a hue: "verified" is the default a reader should not have to
 *  notice, "uncertain" is the one they must. Unresolved keeps the caution hue
 *  and adds a ring, so it is not mistaken for merely uncertain — a hollow dot
 *  was tried and at 4px its ring rendered as a slightly paler filled dot. */
const CONFIDENCE_DOT: Record<Confidence, string> = {
  verified: "bg-text",
  likely: "bg-text-dim",
  uncertain: "bg-caution-mark",
  unresolved: "bg-caution-mark ring-1 ring-caution-mark ring-offset-1 ring-offset-panel",
};

/**
 * How much of a company the Amazon shelf can see — a DECLARED judgement, so it
 * is rendered for every company including the ones nobody has judged. Absence
 * of a slot is otherwise ambiguous: Olive Young, duty-free and China are the
 * channels much of this sector actually sells through, and none of them are
 * readable here. Without this, a company with no slots reads as losing.
 */
const MATERIALITY: Record<ChannelMateriality, { label: string; cls: string; title: string }> = {
  material: {
    label: "shelf material",
    cls: "border-text-dim/50 text-text",
    title: "Amazon is a channel this company's results can move with.",
  },
  minor: {
    label: "shelf minor",
    cls: "border-border text-text-dim",
    title: "Amazon is real but small for this company — a shelf move is not a P&L move.",
  },
  not_applicable: {
    label: "not this channel",
    cls: "border-border text-text-faint",
    title:
      "This company does not meaningfully sell here, so absence from the ladder says nothing about how it is trading.",
  },
  unassessed: {
    label: "shelf unassessed",
    cls: "border-border/50 text-text-faint/70",
    title: "Nobody has judged this company's Amazon exposure yet — read absence as unknown, not as weak.",
  },
};

const TIER_LABEL: Record<Tier, string> = {
  brand_owner: "Brand owners",
  conglomerate: "Holding companies",
  odm_oem: "ODM / OEM",
  distributor: "Distribution & export",
  retailer: "Retail",
  packaging: "Packaging & components",
};

const TIER_ORDER: Tier[] = [
  "brand_owner",
  "conglomerate",
  "odm_oem",
  "distributor",
  "retailer",
  "packaging",
];

type Filter = "all" | "listed" | "private" | "unverified";

export function KBeautyUniversePanel({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const today = todayIso();
  const coverage = useMemo(() => new Set(silicon2Universe()), []);

  /** Companies with their currently-effective brands attached. */
  const companies = useMemo(
    () =>
      KBEAUTY_COMPANIES.map((c) => ({
        company: c,
        brands: c.brands.filter((b) => eraCovers(b, today)),
      })).filter((g) => g.brands.length > 0 || g.company.tier !== "brand_owner"),
    [today],
  );

  const filtered = useMemo(
    () =>
      companies.filter(({ company }) =>
        filter === "all"
          ? true
          : filter === "listed"
            ? company.listed
            : filter === "private"
              ? !company.listed && company.confidence !== "unresolved"
              : company.confidence === "unresolved" ||
                company.brands.some((b) => b.confidence === "uncertain" || b.confidence === "unresolved"),
      ),
    [companies, filter],
  );

  const byTier = useMemo(() => {
    const m = new Map<Tier, typeof filtered>();
    for (const g of filtered) m.set(g.company.tier, [...(m.get(g.company.tier) ?? []), g]);
    // Biggest portfolios first, then listed before private, then by name.
    for (const [t, list] of m)
      m.set(
        t,
        [...list].sort(
          (a, b) =>
            b.brands.length - a.brands.length ||
            Number(b.company.listed) - Number(a.company.listed) ||
            a.company.nameEn.localeCompare(b.company.nameEn),
        ),
      );
    return m;
  }, [filtered]);

  const tickers = useMemo(
    () => [...new Set(KBEAUTY_COMPANIES.map((c) => c.ticker).filter((t): t is string => !!t))],
    [],
  );
  // Chunked, not truncated. The map passed the endpoint's 30-symbol ceiling
  // the day it reached 34 listed issuers, and a `.slice(0, 30)` here dropped
  // exactly the ODM and distributor tickers the read-through rows point at.
  const quotesQ = useQuotesAll(tickers);
  const quoteBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const q of quotesQ.data ?? []) m.set(q.symbol, q.changePct);
    return m;
  }, [quotesQ.data]);

  const stale = useMemo(() => staleCompanies(KBEAUTY_COMPANIES, today), [today]);
  // The banner says stale mappings are "downgraded"; this is where a reader
  // can actually find them — their dot drops to the caution step.
  const staleIds = useMemo(() => new Set(stale.map((c) => c.id)), [stale]);
  const totals = useMemo(
    () => ({
      companies: companies.length,
      brands: companies.reduce((n, g) => n + g.brands.length, 0),
      listed: companies.filter((g) => g.company.listed).length,
      privateNamed: companies.filter(
        (g) => !g.company.listed && g.company.confidence !== "unresolved",
      ).length,
    }),
    [companies],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-sm font-semibold text-text">K-Beauty · Universe</h2>
          <span
            className="text-label uppercase tracking-wider text-text-faint"
            title={`${UNIVERSE_REVERIFIED.reread} rows re-read against primary sources and ${UNIVERSE_REVERIFIED.spotChecked} more corrected on specific facts from primary filings, by ${UNIVERSE_REVERIFIED.on}; the other rows date from the ${UNIVERSE_REVIEWED_ON} full review.`}
          >
            {totals.companies} companies · {totals.brands} brands · full review {UNIVERSE_REVIEWED_ON} ·{" "}
            {UNIVERSE_REVERIFIED.reread + UNIVERSE_REVERIFIED.spotChecked} rows updated {UNIVERSE_REVERIFIED.on}
          </span>
        </div>
        <p className="mt-1 text-data leading-snug text-text-dim">
          Grouped by <b className="text-text">owner</b>, brands nested underneath — a brand only
          matters to a position once you know whose P&amp;L it lands in, or that it lands in none you
          can buy.
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {(
            [
              ["all", `All ${totals.companies}`],
              ["listed", `Listed ${totals.listed}`],
              // Counted with the SAME predicate the filter applies — the label
              // used to read one higher than the list it produced, because the
              // synthetic unresolved bucket is unlisted but is not "private".
              ["private", `Private ${totals.privateNamed}`],
              ["unverified", "Needs verify"],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider transition-colors ${
                filter === id
                  ? "border-accent-2/50 bg-panel-2 text-text"
                  : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(stale.length > 0 || quotesQ.isError || quotesQ.isPartial) && (
          <p className="mt-2 text-label text-caution">
            {stale.length > 0 &&
              `${stale.length} mapping${stale.length === 1 ? "" : "s"} past review date — confidence downgraded. `}
            {quotesQ.isError && "Quotes unavailable — prices not shown (the map itself is unaffected)."}
            {quotesQ.isPartial &&
              `Prices unavailable for ${quotesQ.missing.length} of ${tickers.length} names — those rows show no change (the map itself is unaffected).`}
          </p>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {TIER_ORDER.filter((t) => byTier.has(t)).map((tier) => (
          <section key={tier}>
            <h3 className="sticky top-0 z-[1] border-y border-border bg-panel-2 px-4 py-1 text-label font-semibold uppercase tracking-wider text-text-dim">
              {TIER_LABEL[tier]}
              <span className="ml-2 num font-normal text-text-faint">
                {byTier.get(tier)!.length}
              </span>
            </h3>

            {byTier.get(tier)!.map(({ company, brands }) => {
              const isOpen = open.has(company.id) || brands.length <= 3;
              const chg = company.ticker ? quoteBy.get(company.ticker) : undefined;
              return (
                // `relative` contains the row's sr-only label. It is absolutely
                // positioned, and with no positioned ancestor it escaped the
                // scroll container: 68 of them stretched the DOCUMENT to ~12,500px
                // on a phone, so tapping a note toggle scrolled the whole page.
                <article key={company.id} className="relative border-b border-border/40">
                  {/* ── Owner header ─────────────────────────────────────── */}
                  <div
                    className={`flex items-start gap-2 px-4 py-2 ${company.ticker && onSelect ? "cursor-pointer hover:bg-panel-2/40" : ""}`}
                    // Not from a note's text or the end of a drag-select:
                    // those are reading, and leaving the board loses the
                    // reader's place (see rowSelect).
                    onClick={
                      company.ticker && onSelect
                        ? (e) => {
                            if (clickSelectsRow(e.target as Element, window.getSelection())) onSelect(company.ticker!);
                          }
                        : undefined
                    }
                  >
                    <span
                      aria-hidden
                      className={`mt-1.5 size-1.5 shrink-0 rounded-full ${CONFIDENCE_DOT[staleIds.has(company.id) ? "uncertain" : company.confidence]}`}
                      title={staleIds.has(company.id) ? `Past its review date (${company.reviewBy}) — confidence downgraded until re-checked` : `${company.confidence} confidence`}
                    />
                    <span className="sr-only">
                      {staleIds.has(company.id) ? "past review date, confidence downgraded:" : `${company.confidence} confidence:`}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-text">{company.nameEn}</span>
                        <span className="text-label text-text-faint">{company.nameKo}</span>
                        {company.ticker ? (
                          <span className="num text-data text-tradable">{company.ticker}</span>
                        ) : (
                          <span
                            title={company.ipoStatus}
                            className={`rounded-full border px-1.5 py-px text-meta font-semibold ${
                              company.confidence === "unresolved"
                                ? EXPRESSION_CHIP.unresolved.cls
                                : company.ipoState === "pending"
                                  ? EXPRESSION_CHIP.ipo_pending.cls
                                  : company.ipoState === "exploring"
                                    ? // Reported, not filed: dashed like a pending
                                      // listing, but neutral — it has not earned
                                      // the tradable hue.
                                      "border-dashed border-text-faint text-text-dim"
                                    : EXPRESSION_CHIP.none_private.cls
                            }`}
                          >
                            {company.confidence === "unresolved"
                              ? EXPRESSION_LABEL.unresolved
                              : LISTING_LABEL[company.ipoState ?? "none"]}
                          </span>
                        )}
                        <span className="num text-label text-text-faint">
                          {brands.length} brand{brands.length === 1 ? "" : "s"}
                        </span>
                        {/* Not asked of the synthetic bucket: it is not a
                            company, so "how much of its business does this
                            shelf see" has no answer to give. */}
                        {company.confidence !== "unresolved" &&
                          (() => {
                            const m = MATERIALITY[company.channelMateriality ?? "unassessed"];
                            return (
                              <span
                                title={company.channelNote ?? m.title}
                                className={`rounded-full border px-1.5 py-px text-meta uppercase tracking-wider ${m.cls}`}
                              >
                                {m.label}
                              </span>
                            );
                          })()}
                      </div>

                      {/* Whose results this company's own results roll into.
                          Without this the OPCO→HOLDCO chain lives only in
                          prose, and a reader on the holdco silently misses
                          everything the opco owns. */}
                      {company.parent &&
                        (() => {
                          const up = KBEAUTY_COMPANIES.find((x) => x.id === company.parent!.companyId);
                          if (!up) return null;
                          const p = company.parent!;
                          return (
                            <NotedLine note={p.note} className="mt-0.5 text-label text-text-dim">
                              <span className="text-text-faint">rolls into</span> {up.nameEn}
                              {up.ticker && <span className="num text-tradable"> {up.ticker}</span>}
                              <span className="text-text-faint">
                                {" — "}
                                {p.stakePct != null ? `${p.stakePct}% held, ` : ""}
                                {p.consolidated ? "consolidated" : "equity-method — net income only"}
                                {p.lookThroughPct != null && p.lookThroughPct !== p.stakePct
                                  ? ` · ${p.lookThroughPct}% look-through`
                                  : ""}
                                {p.from ? ` · since ${p.from}` : ""}
                              </span>
                            </NotedLine>
                          );
                        })()}

                      {/* Read-through, labelled by what it actually is. */}
                      {!company.listed &&
                        company.readThrough?.map((rt) => {
                          const via = KBEAUTY_COMPANIES.find((x) => x.id === rt.companyId);
                          if (!via?.ticker) return null;
                          const what =
                            rt.relation === "equity_stake"
                              ? `equity stake ${rt.stakePct}%${rt.consolidated === false ? " (equity-method — net income only)" : ""}`
                              : rt.relation === "odm"
                                ? "manufactures for it"
                                : "distributes it";
                          // THE SCOPE IS THE POINT. A read-through hangs off
                          // the brand OWNER, so an unscoped row silently reads
                          // as "makes everything this company sells" — one
                          // disclosed SKU becoming a whole portfolio. Printed
                          // either way: a row with no disclosed scope says so
                          // rather than letting the reader assume either.
                          const scope = [rt.brands?.join(", "), rt.skus?.join(", ")]
                            .filter(Boolean)
                            .join(" — ");
                          const window =
                            rt.from || rt.to
                              ? `${rt.from ?? "start of coverage"} → ${rt.to ?? "now"}`
                              : "";
                          // A relation that ENDED is kept — banked history
                          // before the end date still reads it, and deleting it
                          // would collapse an honest state — but it must not
                          // sit beside the live one in identical weight, which
                          // is how two Silicon2 stakes in the same issuer, one
                          // of them dead, first appeared as if both were true.
                          const ended = !!rt.to && today >= rt.to;
                          return (
                            <NotedLine
                              key={`${rt.companyId}-${rt.relation}-${rt.from ?? ""}-${rt.to ?? ""}`}
                              note={rt.note}
                              className={`mt-0.5 text-label ${ended ? "text-text-faint/80" : "text-text-dim"}`}
                            >
                              {ended && (
                                <span className="mr-1 rounded border border-border px-1 text-meta uppercase tracking-wider text-text-faint">
                                  ended
                                </span>
                              )}
                              <span className="text-text-faint">via</span> {via.nameEn}{" "}
                              <span className={`num ${ended ? "text-text-dim" : "text-tradable"}`}>
                                {via.ticker}
                              </span>
                              <span className="text-text-faint"> — {what}</span>
                              {scope ? (
                                <span className="text-text-faint">
                                  {" · "}
                                  <span className="text-text-dim">{scope}</span>
                                  {" only"}
                                </span>
                              ) : (
                                <span
                                  className="text-text-faint"
                                  title="No per-brand scope was disclosed, so this relation is carried at company level and must not be read onto any single brand."
                                >
                                  {" · scope not disclosed"}
                                </span>
                              )}
                              {window && <span className="text-text-faint"> · {window}</span>}
                              {rt.disclosedIn && (
                                <span className="text-text-faint"> · {rt.disclosedIn}</span>
                              )}
                              {!rt.disclosed && (
                                <span className="text-caution"> · reported, not disclosed</span>
                              )}
                            </NotedLine>
                          );
                        })}

                      {company.revenueNote && <RevenueNote text={company.revenueNote} />}
                    </div>

                    <div className="shrink-0 text-right">
                      {chg != null ? (
                        <span
                          className={`num text-data ${chg > 0 ? "text-up" : chg < 0 ? "text-down" : "text-text-dim"}`}
                        >
                          {chg > 0 ? "+" : ""}
                          {chg.toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-data text-text-faint">—</span>
                      )}
                      {brands.length > 3 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen((s) => {
                              const n = new Set(s);
                              n.has(company.id) ? n.delete(company.id) : n.add(company.id);
                              return n;
                            });
                          }}
                          aria-expanded={isOpen}
                          className="mt-0.5 block text-meta uppercase tracking-wider text-text-faint hover:text-text-dim"
                        >
                          {isOpen ? "collapse" : `show ${brands.length}`}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* ── Its brands ───────────────────────────────────────── */}
                  {isOpen && brands.length > 0 && (
                    <ul className="flex flex-wrap gap-1 px-4 pb-2 pl-9">
                      {brands.map((b) => (
                        <BrandChip key={b.brand} b={b} inCoverage={coverage.has(b.brand)} />
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

/**
 * The disclosure toggles below are INTERFACE STATE, so they take accent-2 when
 * hovered or open, like the filter chips — never a signal hue. They are real
 * buttons rather than `title` tooltips: a tooltip cannot be read on a phone,
 * and these notes carry the corrections the rows exist for (a share basis, a
 * control date, which filing a link rests on). Each one stops propagation,
 * because a listed owner's header row selects its ticker on click — and the
 * note bodies they open carry ROW_NOTE for the same reason: a tap on the text,
 * or a drag to copy a filing number out of it, must not leave the board.
 */
const TOGGLE_CLS =
  "rounded-sm px-1 text-meta uppercase tracking-wider text-text-faint transition-colors " +
  "hover:text-accent-2 aria-expanded:text-accent-2 " +
  "focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2";

/**
 * A company's revenue note, clamped to two lines with a "more" control when —
 * and only when — the text actually runs past them. Measured rather than
 * guessed from a character count: the cut moves with the panel's width, and a
 * row whose note fits must not carry a control that expands nothing.
 */
function RevenueNote({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);

  return (
    <div {...ROW_NOTE} className="mt-0.5">
      <p
        ref={ref}
        id={id}
        className={`cursor-auto text-label leading-snug text-text-faint ${open ? "" : "line-clamp-2"}`}
      >
        {text}
      </p>
      {(overflows || open) && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
          className={`-ml-1 mt-px ${TOGGLE_CLS}`}
        >
          {open ? "less" : "more"}
        </button>
      )}
    </div>
  );
}

/**
 * A parent or read-through line with its note one tap away, on the line it
 * explains. The line keeps its one-row density; the note opens beneath it,
 * indented under a rule so it reads as that line's footnote.
 */
function NotedLine({
  note,
  className,
  children,
}: {
  note?: string;
  className: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <p>
        {children}
        {/* A real space, not a margin, so copied text does not run the line
            into the control's label. */}
        {note && " "}
        {note && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
            className={TOGGLE_CLS}
          >
            {open ? "hide note" : "note"}
          </button>
        )}
      </p>
      {note && (
        <p
          {...ROW_NOTE}
          id={id}
          hidden={!open}
          className="mb-1 mt-0.5 cursor-auto border-l border-border pl-2 leading-snug text-text-faint"
        >
          {note}
        </p>
      )}
    </div>
  );
}

function BrandChip({ b, inCoverage }: { b: BrandOwnership; inCoverage: boolean }) {
  const detail = [
    b.stakePct != null ? `${b.stakePct}%` : null,
    b.consolidated === false ? "equity-method" : null,
    b.from ? `since ${b.from}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      title={[b.note, detail].filter(Boolean).join(" — ") || undefined}
      className={`flex items-baseline gap-1 rounded border px-1.5 py-0.5 text-label ${
        inCoverage ? "border-text-dim/40 bg-text/[0.05]" : "border-border/60"
      }`}
    >
      <span aria-hidden className={`size-1 rounded-full ${CONFIDENCE_DOT[b.confidence]}`} />
      <span className="font-semibold text-text">{b.brand}</span>
      {b.brandKo && <span className="text-text-faint">{b.brandKo}</span>}
      {detail && <span className="num text-text-faint">{detail}</span>}
      {b.source && (
        <a
          href={b.source}
          target="_blank"
          rel="noreferrer noopener"
          onClick={(e) => e.stopPropagation()}
          className="underline decoration-dotted text-text-faint hover:text-text-dim"
        >
          src
        </a>
      )}
    </li>
  );
}
