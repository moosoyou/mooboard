"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { formatPctUnits } from "@/lib/kbeauty/tradeFormat";
import { EXPRESSION_CHIP } from "@/lib/kbeauty/signal";
import { clickSelectsRow, ROW_NOTE } from "@/lib/kbeauty/rowSelect";
import type { BrandOwnership, ChannelMateriality, Company, Confidence, IpoState } from "@/lib/kbeauty/types";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { CompanyName } from "./ReferenceLinks";

/**
 * The universe map's owner row — moved here from the Universe tab, which is
 * now the Reference drawer. The rendering is the tab's, unchanged in what it
 * says: grouping is company-first with brands nested underneath, because the
 * question the map answers is "whose P&L does a brand land in". Tradability is
 * rendered, never implied: a listed owner shows its ticker and day change; an
 * unlisted one shows why (private / IPO pending) and, when a listed company
 * manufactures, distributes or holds equity in it, that read-through is
 * labelled separately as the different thing it is.
 *
 * Two modes. In the drawer's search list a row opens its company's profile
 * (it used to open the price chart; the TICKER does that now, as everywhere).
 * In the profile the same row is the profile's head: name as a heading, every
 * brand shown, nothing to click through to.
 */

export const EXPRESSION_LABEL = {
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
export const LISTING_LABEL: Record<IpoState, string> = {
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
export const CONFIDENCE_DOT: Record<Confidence, string> = {
  verified: "bg-text",
  likely: "bg-text-dim",
  uncertain: "bg-caution-mark",
  unresolved: "bg-caution-mark ring-1 ring-caution-mark ring-offset-1 ring-offset-panel",
};

/**
 * How much of a company's business runs through Amazon — a DECLARED judgement, so it
 * is rendered for every company including the ones nobody has judged. Absence
 * of a slot is otherwise ambiguous: Olive Young, duty-free and China are the
 * channels much of this sector actually sells through, and none of them are
 * readable here. Without this, a company with no slots reads as losing.
 */
export const MATERIALITY: Record<ChannelMateriality, { label: string; cls: string; title: string }> = {
  material: {
    label: "shelf material",
    cls: "border-text-dim/50 text-text",
    // Every label is worded as the judgement it is (the Reference: channel materiality "is a declared judgement, not a
    // measurement"); "results can move with" (to 2026-10-22) stated it as fact and, beside slot counts, read as slots tracking results.
    // Shown only where a company has no channelNote; wherever it is shown, MATERIALITY_JUDGEMENT is said beside it.
    title: "Amazon is judged a channel that matters to this company's results.",
  },
  minor: {
    label: "shelf minor",
    cls: "border-border text-text-dim",
    title: "Amazon is judged a real but small channel for this company.",
  },
  not_applicable: {
    label: "not this channel",
    cls: "border-border text-text-faint",
    // A judgement, worded as one: CJ Olive Young carries this label while BIOHEAL BOH holds slots in Japan, so "does not sell here" and "absence" were not facts.
    title: "Amazon is judged not a channel this company relies on: what Amazon's lists show of it, or do not, says little about how it is trading.",
  },
  unassessed: {
    label: "shelf unassessed",
    cls: "border-border/50 text-text-faint",
    title: "Nobody has judged this company's Amazon exposure yet — read absence as unknown, not as weak.",
  },
};

/**
 * What a judged label is, said wherever its words are shown — the profile's
 * Amazon channel row ("shelf material · a declared judgement") and the chip's
 * tooltip (`materialityTitle`). Every assessed company has a channelNote, and
 * the note is what shows, so the marker rides with the note: "A
 * direct-to-Amazon brand." or "Amazon is a primary channel for Anua." alone
 * read as measured facts.
 */
export const MATERIALITY_JUDGEMENT = "a declared judgement";

/** The materiality chip's tooltip: the company's note (or, with none, the label's title), then that the label is a judgement. */
export function materialityTitle(company: Pick<Company, "channelMateriality" | "channelNote">): string {
  const m = MATERIALITY[company.channelMateriality ?? "unassessed"];
  return `${company.channelNote ?? m.title} The label is ${MATERIALITY_JUDGEMENT}, not a measurement.`;
}

/** The listing chip for an unlisted company, or null for a listed one. */
export function listingChip(company: Company): { label: string; cls: string } | null {
  if (company.ticker) return null;
  return {
    label: company.confidence === "unresolved" ? EXPRESSION_LABEL.unresolved : LISTING_LABEL[company.ipoState ?? "none"],
    cls:
      company.confidence === "unresolved"
        ? EXPRESSION_CHIP.unresolved.cls
        : company.ipoState === "pending"
          ? EXPRESSION_CHIP.ipo_pending.cls
          : company.ipoState === "exploring"
            ? // Reported, not filed: dashed like a pending listing, but
              // neutral — it has not earned the tradable hue.
              "border-dashed border-faint-mark text-text-dim"
            : EXPRESSION_CHIP.none_private.cls,
  };
}

/** A ticker is the price chart's door, here as on every other surface. */
export function TickerButton({
  ticker,
  onSelect,
  className = "",
}: {
  ticker: string;
  onSelect?: (symbol: string) => void;
  className?: string;
}) {
  if (!onSelect) return <span className={`num text-tradable ${className}`}>{ticker}</span>;
  return (
    <button
      type="button"
      title="Open the price chart"
      onClick={(e) => {
        e.stopPropagation();
        onSelect(ticker);
      }}
      className={`num cursor-pointer text-tradable hover:underline ${className}`}
    >
      {ticker}
    </button>
  );
}

export function OwnerRow({
  company,
  brands,
  today,
  stale,
  change,
  changeSession,
  coverage,
  onSelect,
  onOpen,
  profile = false,
  highlight = [],
  headingId,
}: {
  company: Company;
  /** Brands whose ownership era covers today. */
  brands: BrandOwnership[];
  today: string;
  /** Past its review date: the dot drops to the caution step. */
  stale: boolean;
  /** Day change in percent, when a quote was read. */
  change?: number;
  /** The session that change belongs to ("8 Oct", reference.quoteSession): the profile prints it, the list names it once above. */
  changeSession?: string | null;
  /** Silicon2's ranked brands, drawn with a slightly stronger chip. */
  coverage: Set<string>;
  onSelect?: (symbol: string) => void;
  /** List mode: open this company's profile. */
  onOpen?: (companyId: string) => void;
  profile?: boolean;
  /** Brands to ring — the one the reader clicked, or the search's matches. */
  highlight?: string[];
  headingId?: string;
}) {
  const [toggled, setToggled] = useState(false);
  const isOpen = profile || toggled || brands.length <= 3 || highlight.length > 0;
  const chip = listingChip(company);
  const dotKey: Confidence = stale ? "uncertain" : company.confidence;

  // The row's prose with its breaks held (keepTogether): "via X 090430.KS — what · window", a date, a "—" or "·".
  return keepTogetherIn(
    // `relative` contains the row's sr-only label. It is absolutely
    // positioned, and with no positioned ancestor it escaped the scroll
    // container: 68 of them stretched the DOCUMENT to ~12,500px on a phone,
    // so tapping a note toggle scrolled the whole page.
    <article className={`relative ${profile ? "" : "border-b border-border/40"}`}>
      {/* ── Owner header ─────────────────────────────────────── */}
      <div
        className={`flex items-start gap-2 ${profile ? "py-1" : "px-4 py-2"} ${onOpen ? "cursor-pointer hover:bg-panel-2/40" : ""}`}
        // Not from a note's text or the end of a drag-select: those are
        // reading, and jumping away loses the reader's place (see rowSelect).
        onClick={
          onOpen
            ? (e) => {
                if (clickSelectsRow(e.target as Element, window.getSelection())) onOpen(company.id);
              }
            : undefined
        }
      >
        <span
          aria-hidden
          className={`mt-1.5 size-1.5 shrink-0 rounded-full ${CONFIDENCE_DOT[dotKey]}`}
          title={stale ? `Past its review date (${company.reviewBy}) — confidence downgraded until re-checked` : `${company.confidence} confidence`}
        />
        <span className="sr-only">{stale ? "past review date, confidence downgraded:" : `${company.confidence} confidence:`}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {profile ? (
              <h3 id={headingId} className="text-base font-semibold text-text">
                {company.nameEn}
              </h3>
            ) : onOpen ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(company.id);
                }}
                title="Open the company profile"
                className="cursor-pointer rounded-sm text-left text-sm font-semibold text-text decoration-dotted underline-offset-2 hover:text-accent-2 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
              >
                {company.nameEn}
              </button>
            ) : (
              <span className="text-sm font-semibold text-text">{company.nameEn}</span>
            )}
            <span className="text-label text-text-faint">{company.nameKo}</span>
            {company.ticker ? (
              <TickerButton ticker={company.ticker} onSelect={onSelect} className="text-data" />
            ) : (
              chip && (
                <span title={company.ipoStatus} className={`rounded-full border px-1.5 py-px text-meta font-semibold ${chip.cls}`}>
                  {chip.label}
                </span>
              )
            )}
            <span className="num text-label text-text-faint">
              {brands.length} brand{brands.length === 1 ? "" : "s"}
            </span>
            {/* Not asked of the synthetic bucket: it is not a company, so
                "how much of its business does this shelf see" has no
                answer to give. */}
            {/* Not asked of an unassessed company either: a chip saying nobody has judged it is not a fact (the Reference's Amazon entry counts them). */}
            {company.confidence !== "unresolved" &&
              (company.channelMateriality ?? "unassessed") !== "unassessed" &&
              (() => {
                const m = MATERIALITY[company.channelMateriality ?? "unassessed"];
                return (
                  <span
                    title={materialityTitle(company)}
                    className={`rounded-full border px-1.5 py-px text-meta uppercase tracking-wider ${m.cls}`}
                  >
                    {m.label}
                  </span>
                );
              })()}
          </div>

          {/* Whose results this company's own results roll into. Without this
              the OPCO→HOLDCO chain lives only in prose, and a reader on the
              holdco silently misses everything the opco owns. */}
          {company.parent &&
            (() => {
              const up = KBEAUTY_COMPANIES.find((x) => x.id === company.parent!.companyId);
              if (!up) return null;
              const p = company.parent!;
              return (
                <NotedLine note={p.note} className="mt-0.5 text-label text-text-dim">
                  <span className="text-text-faint">rolls into</span>{" "}
                  {/* The name and its ticker in one no-wrap unit, as the profile's owner chain holds them: a no-break space does not hold a button. */}
                  <span className="whitespace-nowrap">
                    <CompanyName id={up.id}>{up.nameEn}</CompanyName>
                    {up.ticker && (
                      <>
                        {" "}
                        <TickerButton ticker={up.ticker} onSelect={onSelect} />
                      </>
                    )}
                  </span>
                  <span className="text-text-faint">
                    {" — "}
                    {p.stakePct != null ? `${p.stakePct}% held, ` : ""}
                    {p.consolidated ? "consolidated" : "equity-method — net income only"}
                    {p.lookThroughPct != null && p.lookThroughPct !== p.stakePct ? ` · ${p.lookThroughPct}% look-through` : ""}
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
              // THE SCOPE IS THE POINT. A read-through hangs off the brand
              // OWNER, so an unscoped row silently reads as "makes everything
              // this company sells" — one disclosed SKU becoming a whole
              // portfolio. Printed either way: a row with no disclosed scope
              // says so rather than letting the reader assume either.
              const scope = [rt.brands?.join(", "), rt.skus?.join(", ")].filter(Boolean).join(" — ");
              const window = rt.from || rt.to ? `${rt.from ?? "start of coverage"} → ${rt.to ?? "now"}` : "";
              // A relation that ENDED is kept — banked history before the end
              // date still reads it, and deleting it would collapse an honest
              // state — but it must not sit beside the live one in identical
              // weight, which is how two Silicon2 stakes in the same issuer,
              // one of them dead, first appeared as if both were true.
              const ended = !!rt.to && today >= rt.to;
              return (
                <NotedLine
                  key={`${rt.companyId}-${rt.relation}-${rt.from ?? ""}-${rt.to ?? ""}`}
                  note={rt.note}
                  className={`mt-0.5 text-label ${ended ? "text-text-faint" : "text-text-dim"}`}
                >
                  {ended && (
                    <span className="mr-1 rounded border border-border px-1 text-meta uppercase tracking-wider text-text-faint">ended</span>
                  )}
                  <span className="text-text-faint">via</span> <CompanyName id={via.id}>{via.nameEn}</CompanyName>{" "}
                  {ended ? <span className="num text-text-dim">{via.ticker}</span> : <TickerButton ticker={via.ticker} onSelect={onSelect} />}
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
                  {rt.disclosedIn && <span className="text-text-faint"> · {rt.disclosedIn}</span>}
                  {!rt.disclosed && <span className="text-text-faint"> · reported, not disclosed</span>}
                </NotedLine>
              );
            })}

          {company.revenueNote && <RevenueNote text={company.revenueNote} />}
        </div>

        <div className="shrink-0 text-right">
          {change != null ? (
            <>
              <span
                title={changeSession ? `Day change, ${changeSession} session` : "Day change"}
                className={`num text-data ${formatPctUnits(change).startsWith("+") ? "text-up" : formatPctUnits(change).startsWith("−") ? "text-down" : "text-text-dim"}`}
              >
                <span className="sr-only">Day change{changeSession ? `, ${changeSession} session` : ""}: </span>
                {formatPctUnits(change)}
              </span>
              {/* The list says the session once, above it; a profile stands alone, so it says it here. */}
              {profile && changeSession && <span className="num block text-micro text-text-faint">day · {changeSession}</span>}
            </>
          ) : (
            <span className="text-data text-text-faint">—</span>
          )}
          {!profile && brands.length > 3 && highlight.length === 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setToggled((o) => !o);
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
        <ul className={`flex flex-wrap gap-1 ${profile ? "pb-1 pl-3.5" : "px-4 pb-2 pl-9"}`}>
          {brands.map((b) => (
            <BrandChip key={b.brand} b={b} inCoverage={coverage.has(b.brand)} highlighted={highlight.includes(b.brand)} />
          ))}
        </ul>
      )}
    </article>
  );
}

/**
 * The disclosure toggles below are INTERFACE STATE, so they take accent-2 when
 * hovered or open, like the filter chips — never a signal hue. They are real
 * buttons rather than `title` tooltips: a tooltip cannot be read on a phone,
 * and these notes carry the corrections the rows exist for (a share basis, a
 * control date, which filing a link rests on). Each one stops propagation,
 * because a row in the search list opens its profile on click — and the note
 * bodies they open carry ROW_NOTE for the same reason: a tap on the text, or a
 * drag to copy a filing number out of it, must not navigate.
 */
export const TOGGLE_CLS =
  "rounded-sm px-1 text-meta uppercase tracking-wider text-text-faint transition-colors " +
  "hover:text-accent-2 aria-expanded:text-accent-2 " +
  "focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2";

/**
 * A company's revenue note, clamped to two lines with a "more" control when —
 * and only when — the text actually runs past them. Measured rather than
 * guessed from a character count: the cut moves with the panel's width, and a
 * row whose note fits must not carry a control that expands nothing.
 */
export function RevenueNote({ text }: { text: string }) {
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

  // The note's breaks held (keepTogether): at 1440 a line began "— yet 100% of opco" (Amorepacific Holdings).
  return (
    <div {...ROW_NOTE} className="mt-0.5">
      <p ref={ref} id={id} className={`cursor-auto text-label leading-snug text-text-faint ${open ? "" : "line-clamp-2"}`}>
        {keepTogetherIn(text)}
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
export function NotedLine({ note, className, children }: { note?: string; className: string; children: ReactNode }) {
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
        <p {...ROW_NOTE} id={id} hidden={!open} className="mb-1 mt-0.5 cursor-auto border-l border-border pl-2 leading-snug text-text-faint">
          {note}
        </p>
      )}
    </div>
  );
}

export function BrandChip({ b, inCoverage, highlighted = false }: { b: BrandOwnership; inCoverage: boolean; highlighted?: boolean }) {
  const detail = [b.stakePct != null ? `${b.stakePct}%` : null, b.consolidated === false ? "equity-method" : null, b.from ? `since ${b.from}` : null]
    .filter(Boolean)
    .join(" · ");
  // Faint text clears 4.5:1 on the panel, not on a chip's own fill: 4.07:1 on the highlighted chip's
  // panel-2 and 4.43:1 on the in-coverage tint in light mode. On either, the secondary text reads in dim.
  const sub = highlighted || inCoverage ? "text-text-dim" : "text-text-faint";

  return (
    <li
      title={[b.note, detail].filter(Boolean).join(" — ") || undefined}
      // The highlight is the reader's own pick (the name they clicked, or a
      // search match) — interface state, so accent-2, never a signal hue.
      className={`flex items-baseline gap-1 rounded border px-1.5 py-0.5 text-label ${
        highlighted ? "border-accent-2 bg-panel-2" : inCoverage ? "border-text-dim/40 bg-text/[0.05]" : "border-border/60"
      }`}
    >
      <span aria-hidden className={`size-1 rounded-full ${CONFIDENCE_DOT[b.confidence]}`} />
      <span className="font-semibold text-text">{b.brand}</span>
      {b.brandKo && <span className={sub}>{b.brandKo}</span>}
      {detail && <span className={`num ${sub}`}>{detail}</span>}
      {b.source && (
        <a
          href={b.source}
          target="_blank"
          rel="noreferrer noopener"
          onClick={(e) => e.stopPropagation()}
          className={`${sub} underline decoration-dotted hover:text-text-dim`}
        >
          src
        </a>
      )}
    </li>
  );
}
