"use client";

import { useMemo, useState } from "react";
import { useCompanyHistory, type CompanyHistoryPayload } from "@/lib/kbeauty/useCompanyHistory";
import type { CompanyHistoryFold, HistoryLineFold, HistoryViewFold } from "@/lib/kbeauty/companyHistoryFold";
import { HISTORY_COMPANIES, type HistoryCompanyId } from "@/lib/kbeauty/boardTabs";
import {
  HISTORY_IDENTITY,
  HISTORY_LEDE,
  HISTORY_LEDE_SHORT,
  MEASURES,
  BREAKS_SHOWN,
  basisShort,
  breakListLink,
  chartDomain,
  drawnLines,
  eventDate,
  eventHeadline,
  eventTag,
  lineEvents,
  lineShort,
  listDates,
  mixText,
  regionsShort,
  shareText,
  sourceParts,
  statBoxes,
  type HistoryMeasure,
  type StatBox,
} from "@/lib/kbeauty/companyHistoryView";
import { moveText, TICKER_CHIP } from "@/lib/kbeauty/signal";
import { niceDate } from "@/lib/kbeauty/equityIndex";
import type { EntryMark } from "@/lib/kbeauty/tradeNotes";
import { CompanyName, useReferenceApi } from "./ReferenceLinks";
import { GrowthPairChart } from "./GrowthPairChart";
import { HistoryTable } from "./HistoryTable";
import { Toggle } from "./ExportsBits";
import { historyCardUnavailable } from "@/lib/kbeauty/unavailable";
import type { LinkProps } from "./links";

/**
 * Companies › 10-year view — one company per address
 * (/kbeauty/companies/history[/lg-hnh|cosmax|kolmar-korea]), in the declared
 * order, never sorted. Each card reads the company's disclosed revenue lines,
 * one disclosure basis at a time, against Korea Customs exports to the
 * regions each line maps to, quarter by quarter, and withholds every quarter
 * a declared break touches (lib/kbeauty/companyHistoryFold.ts, served lazily
 * by /api/kbeauty/company-history).
 *
 * THE CARD, top to bottom (judged spec, Release 3 'display'; fact-only,
 * 2026-10-05): the header — name (opens the Reference profile), blue ticker,
 * a neutral basis chip, the clocks — and the sentence that must come before
 * any number; the controls (basis, line, measure — a basis with no charted
 * line is not offered); three stat boxes for the latest COMPARED quarter; the
 * chart; the comparator's own mix; the summary count; the declared breaks;
 * "Reads as" and the limit; "Show the numbers". Which lines are not compared,
 * and why, is the Reference's Long-run disclosure — the one place that says
 * what the board leaves out.
 *
 * HUE: blue only on the ticker; green/red only on a difference; amber only
 * on a composite mapping chip (a caution about a complete comparison). Event
 * markers, the other mapping chips and every standing note are neutral.
 */

export function CompanyHistoryView({
  company,
  companyLink,
  onSelect,
}: {
  company: HistoryCompanyId;
  companyLink: (id: HistoryCompanyId) => LinkProps;
  onSelect?: (symbol: string) => void;
}) {
  const q = useCompanyHistory(company);
  const name = HISTORY_COMPANIES.find((c) => c.id === company)?.label ?? company;
  return (
    <div className="relative h-full overflow-y-auto">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text">10-year view</h2>
        <p className="mt-1 text-data font-semibold text-text">{HISTORY_IDENTITY}</p>
        <p className="mt-1 hidden max-w-[110ch] text-label leading-snug text-text-dim sm:block">{HISTORY_LEDE}</p>
        <p className="mt-1 text-label leading-snug text-text-dim sm:hidden">{HISTORY_LEDE_SHORT}</p>
        <nav aria-label="Company" className="mt-2 flex gap-1 overflow-x-auto pb-0.5">
          {HISTORY_COMPANIES.map((c) => (
            <a
              key={c.id}
              {...companyLink(c.id)}
              aria-current={company === c.id ? "page" : undefined}
              className={`shrink-0 rounded border px-2 py-0.5 text-label transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 ${
                company === c.id ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {c.label}
            </a>
          ))}
        </nav>
      </header>
      {q.isPending ? (
        <p className="px-4 py-6 text-xs text-text-dim">Reading {name}’s filings, Korea Customs exports and USD/KRW, quarter by quarter…</p>
      ) : q.isError ? (
        <p className="px-4 py-6 text-data text-text-dim">{name}’s 10-year view could not be loaded.</p>
      ) : (
        <HistoryCard key={company} data={q.data} onSelect={onSelect} />
      )}
    </div>
  );
}

/* ── the card ───────────────────────────────────────────────────────── */

function HistoryCard({ data, onSelect }: { data: CompanyHistoryPayload; onSelect?: (symbol: string) => void }) {
  const f = data.history;
  const [basis, setBasis] = useState(f.defaultBasis);
  // Only the bases with a charted line are offered: a basis whose lines have no compared quarter has nothing to draw.
  const offered = useMemo(() => f.views.filter((v) => drawnLines(v).length > 0 && chartDomain(v, "quarter").length > 0), [f]);
  const view = offered.find((v) => v.basis === basis) ?? offered.find((v) => v.isDefault) ?? offered[0] ?? f.views.find((v) => v.isDefault) ?? f.views[0];
  const drawn = offered.includes(view) ? drawnLines(view) : [];
  const [lineId, setLineId] = useState<string | null>(drawn[0]?.id ?? null);
  const line = drawn.find((l) => l.id === lineId) ?? drawn[0] ?? null;
  const [measure, setMeasure] = useState<HistoryMeasure>("quarter");
  const domain = useMemo(() => chartDomain(view, measure), [view, measure]);
  const api = useReferenceApi();

  return (
    <div className="space-y-4 px-3 py-3 sm:px-4">
      {data.exports.banner && (
        <div role="note" className="rounded border-2 border-caution-mark px-3 py-2">
          <p className="text-sm font-bold uppercase tracking-wider text-caution">{data.exports.banner}</p>
        </div>
      )}

      <article className="rounded-lg border border-border bg-panel p-3">
        <CardHeader f={f} view={view} data={data} onSelect={onSelect} />

        {/* controls: basis, line, measure — interface state keeps the app accent */}
        <div className="mt-3 space-y-2">
          {offered.length > 1 && (
            <Toggle
              label="Basis"
              value={view.basis}
              onChange={(b) => setBasis(b)}
              options={offered.map((v) => ({ key: v.basis, label: `${basisShort(v.chip)}${v.isDefault ? " · default" : ""}`, title: v.chip }))}
            />
          )}
          {drawn.length > 0 && (
            <div className="flex min-w-0 items-center gap-1">
              <span className="mr-1 shrink-0 text-micro uppercase tracking-wider text-text-faint">Line</span>
              <div role="group" aria-label="Line" className="flex min-w-0 gap-1 overflow-x-auto pb-0.5">
                {drawn.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={line?.id === l.id}
                    title={l.label}
                    onClick={() => setLineId(l.id)}
                    className={`shrink-0 rounded border px-2 py-0.5 text-label ${line?.id === l.id ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
                  >
                    {lineShort(l.label)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {line && (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-label text-text-faint">
              <span>compared with Korean exports to {regionsShort(line)}</span>
              <MappingChip line={line} />
              {shareText(line) && <span className="text-text-dim">· {shareText(line)}</span>}
            </p>
          )}
          {drawn.length > 0 && <Toggle label="Measure" value={measure} onChange={setMeasure} options={MEASURES.map((m) => ({ key: m.id, label: m.label, title: m.title }))} />}
        </div>

        {line && <LineBody f={f} view={view} line={line} measure={measure} domain={domain} entries={data.entries ?? []} />}
        {offered.length === 0 && <NotDrawn data={data} f={f} view={view} />}

        <section className="mt-4 border-t border-border pt-3">
          {f.notes.length > 0 && (
            <>
              <h4 className="mb-1 text-micro font-semibold uppercase tracking-wider text-text-faint">Standing notes</h4>
              <ul className="mb-3 list-disc space-y-0.5 pl-4 text-label leading-snug text-text-dim">
                {f.notes.map((n) => (
                  <li key={n} className="max-w-[110ch]">
                    {n}
                  </li>
                ))}
              </ul>
            </>
          )}
          <h4 className=" text-micro font-semibold uppercase tracking-wider text-text-faint">Sources</h4>
          <ul className="mt-1 space-y-0.5 text-label leading-snug">
            {f.sources.map((s) => (
              <li key={`${s.url}|${s.what}`}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-text-dim underline decoration-dotted underline-offset-2 hover:text-accent-2">
                  {s.what}
                </a>
                {s.where && <span className="text-text-faint"> — {s.where}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-micro text-text-faint">
            Figures re-derived from the filings {niceDate(f.reviewed)} · every point carries its source in “Show the numbers”
            {api && (
              <>
                {" · "}
                <button type="button" onClick={() => api.openAbout("history")} className="rounded-sm text-text-dim underline decoration-dotted underline-offset-2 hover:text-accent-2">
                  How this is counted →
                </button>
              </>
            )}
          </p>
        </section>
      </article>
    </div>
  );
}

function CardHeader({ f, view, onSelect }: { f: CompanyHistoryFold; view: HistoryViewFold; data: CompanyHistoryPayload; onSelect?: (symbol: string) => void }) {
  return (
    <header>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <CompanyName id={f.companyId} className="text-sm font-semibold text-text">
          {f.name}
        </CompanyName>
        <button type="button" onClick={() => onSelect?.(f.ticker)} title={`Open the ${f.ticker} chart`} className={`num rounded border px-1 text-label font-semibold hover:underline ${TICKER_CHIP}`}>
          {f.ticker}
        </button>
        <span className="rounded border border-border px-1 text-micro text-text-dim" title={view.note}>
          {view.chip}
        </span>
        <span className="num text-micro text-text-faint sm:ml-auto">{view.header}</span>
      </div>
      <p className="mt-2 max-w-[110ch] text-data leading-snug text-text">{f.header}</p>
      {view.coverage && <p className="mt-1 max-w-[110ch] text-data leading-snug text-text-dim">{view.coverage}</p>}
      {/* The basis in full: a paragraph from sm up; one tap away on a phone, where it ran to ten lines before the first number. */}
      <p className="mt-1 hidden max-w-[110ch] text-label leading-snug text-text-faint sm:block">{view.note}</p>
      <details className="mt-1 sm:hidden">
        <summary className="cursor-pointer text-label text-text-faint">About this basis</summary>
        <p className="mt-0.5 text-label leading-snug text-text-faint">{view.note}</p>
      </details>
    </header>
  );
}

/**
 * The mapping word as a chip, Release 1's vocabulary, as on the Companies
 * driver card; the definition is the title. A composite comparator wears
 * amber — a caution about a complete comparison (several regions summed in
 * undisclosed proportions); every other mapping is a neutral outline.
 */
function MappingChip({ line }: { line: HistoryLineFold }) {
  if (line.comparator.link === "none") return null;
  const composite = line.comparator.mapping === "composite";
  return (
    <span
      title={line.mappingNote ?? undefined}
      className={`inline-block rounded border px-1 text-micro ${composite ? "border-caution-mark bg-caution-tint font-semibold text-caution" : "border-border text-text-faint"}`}
    >
      {line.comparator.mapping}
    </span>
  );
}

function LineBody({
  f,
  view,
  line,
  measure,
  domain,
  entries,
}: {
  f: CompanyHistoryFold;
  view: HistoryViewFold;
  line: HistoryLineFold;
  measure: HistoryMeasure;
  domain: string[];
  /** The payload's entries inside Rest of world (a payload cached before the field: none). */
  entries: readonly EntryMark[];
}) {
  const stats = statBoxes(f, line, measure);
  const mix = mixText(line);
  const summary = measure === "quarter" ? line.text.summary : line.text.trailingSummary;
  // The sentence reads the same comparison as the stat boxes beside it: the newest single quarter, or the newest trailing year.
  const readsAs = measure === "quarter" ? line.text.readsAs : line.text.trailingReadsAs;
  const outside = line.comparator.link !== "none" && line.comparator.outside ? ` Outside the comparison: ${line.comparator.outside}.` : "";
  return (
    <div className="mt-3 space-y-3">
      {stats && (
        <div>
          <p className="text-micro uppercase tracking-wider text-text-faint">{stats.period}</p>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {stats.boxes.map((b) => (
              <Stat key={b.label} b={b} />
            ))}
          </div>
        </div>
      )}

      {domain.length > 0 && <GrowthPairChart fold={f} line={line} measure={measure} domain={domain} entries={entries} />}

      {mix && <p className="max-w-[110ch] text-label leading-snug text-text-dim">{mix.text}</p>}
      {summary && <p className="max-w-[110ch] text-data leading-snug text-text">{summary}</p>}

      <Breaks f={f} line={line} />

      <div className="space-y-1">
        {readsAs && (
          <p className="max-w-[110ch] text-data leading-snug text-text">
            <span className="text-micro font-semibold uppercase tracking-wider text-text-faint">Reads as </span>
            {readsAs}
          </p>
        )}
        <p className="max-w-[110ch] text-label leading-snug text-text-dim">
          <span className="text-micro font-semibold uppercase tracking-wider text-text-faint">Limit </span>
          {line.text.limit}
          {outside}
        </p>
      </div>

      <details className="rounded border border-border px-3 py-2">
        <summary className="cursor-pointer text-micro font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">Show the numbers</summary>
        <HistoryTable fold={f} line={line} measure={measure} caption={`${f.name}, ${line.label}: ${measure === "quarter" ? "quarter" : "trailing four quarters"} by quarter, as filed and against exports`} />
      </details>
    </div>
  );
}

/**
 * No line can be drawn. When that is because a feed did not load (the export
 * series, or USD/KRW), the card says so in one neutral line — never an empty
 * shell — and keeps each comparable line's revenue AS FILED, which needs
 * neither feed's comparison: complete facts from the filings.
 */
function NotDrawn({ data, f, view }: { data: CompanyHistoryPayload; f: CompanyHistoryFold; view: HistoryViewFold }) {
  const why = historyCardUnavailable(data);
  if (!why) return null;
  const lines = view.lines.filter((l) => l.comparator.link !== "none" && !l.listedOnly && l.quarters.some((p) => p.krwMn != null));
  return (
    <div className="mt-3 space-y-2">
      <p className="text-data text-text-dim">{why}</p>
      {lines.map((l) => (
        <details key={l.id} className="rounded border border-border px-3 py-2">
          <summary className="cursor-pointer text-micro font-semibold uppercase tracking-wider text-text-faint hover:text-text-dim">
            {lineShort(l.label)} · revenue as filed
          </summary>
          <HistoryTable fold={f} line={l} measure="quarter" companyOnly caption={`${f.name}, ${l.label}: quarter by quarter, as filed`} />
        </details>
      ))}
    </div>
  );
}

function Stat({ b }: { b: StatBox }) {
  return (
    <div className="min-w-0 rounded border border-border px-2 py-1.5">
      <span className="block text-micro leading-tight text-text-faint">{b.label}</span>
      <span className={`block text-base font-semibold leading-tight sm:text-lg ${b.diffPp !== undefined ? moveText(b.diffPp == null ? null : b.diffPp / 100) : "text-text"}`}>{b.value}</span>
      {b.sub && <span className="block text-micro leading-snug text-text-faint">{b.sub}</span>}
    </div>
  );
}

/** The declared breaks on this line, newest first with their numbers; 4 shown on a desktop, 2 on a phone, the rest in Reference. */
function Breaks({ f, line }: { f: CompanyHistoryFold; line: HistoryLineFold }) {
  const events = lineEvents(f, line);
  const api = useReferenceApi();
  const more = breakListLink(f.name, events.length);
  if (!events.length) return null;
  return (
    <section>
      <h4 className="text-micro font-semibold uppercase tracking-wider text-text-faint">Declared breaks on this line</h4>
      <ol className="mt-1 space-y-1">
        {events.slice(0, BREAKS_SHOWN.wide).map((e, i) => {
          const src = sourceParts(e.source);
          return (
            <li key={e.id} className={`${i >= BREAKS_SHOWN.phone ? "hidden md:flex" : "flex"} gap-2 text-label leading-snug`}>
              {/* Every event on a drawn line has a letter of its own (eventLetters); the guard is for the type. */}
              <span className="num mt-px inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded border border-border px-0.5 text-micro font-semibold text-text-dim" title={e.marker ? `Marker ${e.marker} under the chart` : undefined}>
                {e.marker ?? ""}
              </span>
              <span className="min-w-0 text-text-dim">
                <span className="num text-text-faint">{e.number}. </span>
                <span className="num">{eventDate(e)}</span> · <span className="text-text">{eventHeadline(e)}</span>
                {eventTag(e) && <span className="text-text-faint"> · {eventTag(e)}</span>}
                {src.href && (
                  <>
                    {" · "}
                    <a href={src.href} target="_blank" rel="noopener noreferrer" className="text-micro text-text-faint underline decoration-dotted underline-offset-2 hover:text-accent-2" title={src.text}>
                      source
                    </a>
                  </>
                )}
                {e.size && <span className="block text-micro text-text-faint">Disclosed size, never netted out: {listDates(e.size)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {/* Opens the profile AT its numbered break list (Long-run disclosure), the place the words promise. No
          aria-label: the name is the visible label at that width (the other span is display:none, so out of the
          name too), then screen-reader words saying whose breaks — label in name, for voice control. */}
      {more && api && (
        <button
          type="button"
          onClick={() => api.openCompany(f.companyId, "breaks")}
          className="mt-1 rounded-sm text-label text-text-dim underline decoration-dotted underline-offset-2 hover:text-accent-2"
        >
          <span className="md:hidden">
            {more.phone.label}
            <span className="sr-only">{more.phone.context}</span>
          </span>
          <span className="hidden md:inline">
            {more.wide.label}
            <span className="sr-only">{more.wide.context}</span>
          </span>
        </button>
      )}
    </section>
  );
}
