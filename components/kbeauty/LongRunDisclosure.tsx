"use client";

import type { MouseEvent } from "react";
import { useCompanyHistory } from "@/lib/kbeauty/useCompanyHistory";
import type { HistoryCompanyId } from "@/lib/kbeauty/boardTabs";
import {
  basisShort,
  eventDate,
  eventLines,
  eventWindow,
  lflRanges,
  qLabel,
  runSpan,
  sourceParts,
} from "@/lib/kbeauty/companyHistoryView";
import { regionsPhrase } from "@/lib/kbeauty/companiesView";
import type { LinkProps } from "./links";

/**
 * A company profile's "Long-run disclosure" (Reference drawer), for the four
 * names with a 10-year view: every series it files by region, its basis and
 * span, the quarters that are like-for-like, and every declared break with
 * its date, disclosed size and source — the whole register the card's break
 * list shows the newest of. Read from the same lazily fetched payload as the
 * card (one query key), so opening it from the card costs nothing.
 */
export function LongRunDisclosure({ companyId, historyLink, onLeave }: { companyId: HistoryCompanyId; historyLink?: (id: HistoryCompanyId) => LinkProps; onLeave: () => void }) {
  const q = useCompanyHistory(companyId);
  const link = historyLink?.(companyId);
  return (
    <section aria-label="Long-run disclosure" className="mt-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-micro font-semibold uppercase tracking-wider text-text-faint">Long-run disclosure</h3>
        {link && (
          <a
            href={link.href}
            onClick={(e: MouseEvent<HTMLAnchorElement>) => {
              link.onClick(e);
              if (e.defaultPrevented) onLeave();
            }}
            className="rounded-sm text-label text-text-dim underline decoration-dotted underline-offset-2 hover:text-accent-2"
          >
            Open the 10-year view →
          </a>
        )}
      </div>
      {q.isPending ? (
        <p className="mt-1 text-label text-text-faint">Reading the declared history…</p>
      ) : q.isError ? (
        <p className="mt-1 text-label text-caution">The history could not be read: {q.error.message}</p>
      ) : (
        <Body f={q.data.history} />
      )}
    </section>
  );
}

function Body({ f }: { f: NonNullable<ReturnType<typeof useCompanyHistory>["data"]>["history"] }) {
  return (
    <div className="mt-1 space-y-3 text-label leading-snug">
      <p className="text-text-dim">{f.header}</p>
      {f.views.map((v) => (
        <div key={v.basis}>
          <p className="font-semibold text-text">
            {basisShort(v.chip)}
            {v.isDefault && <span className="font-normal text-text-faint"> · the card’s default</span>}
          </p>
          {v.chip !== basisShort(v.chip) && <p className="text-micro text-text-faint">{v.chip.slice(basisShort(v.chip).length + 3)}</p>}
          <ul className="mt-1 space-y-1">
            {v.lines.map((l) => {
              const ranges = lflRanges(l.quarters);
              const c = l.counts.quarter;
              return (
                <li key={l.id} className="text-text-dim">
                  <span className="text-text">{l.label}</span>{" "}
                  <span className="num text-text-faint">
                    {l.runs.map((r) => `${runSpan(r)}${l.runs.length > 1 ? ` (${r.label})` : ""}`).join(" · ")}
                  </span>
                  <span className="block text-micro text-text-faint">
                    {l.comparator.link === "none" ? "No export comparison" : `${l.comparator.link} link, ${l.comparator.mapping} — Korean exports to ${regionsPhrase(l.regions)}`}
                    {c.n > 0 && ` · like-for-like ${c.lfl} of ${c.n} quarters since ${qLabel(c.since!)}`}
                    {ranges.length > 0 && `: ${ranges.join(", ")}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      <div>
        <p className="font-semibold text-text">Declared breaks, in date order</p>
        <ol className="mt-1 space-y-1.5">
          {f.events.map((e) => {
            const src = sourceParts(e.source);
            return (
              <li key={e.id} className="text-text-dim">
                <span className="num text-text-faint">
                  {e.number}. [{e.marker}] {eventDate(e)} ·{" "}
                </span>
                <span className="text-text">{e.label}</span> <span className="text-text-faint">· {eventWindow(e)}</span>
                <span className="block text-micro text-text-faint">{e.text}</span>
                {e.size && <span className="block text-micro text-text-faint">Disclosed size, never netted out: {e.size}</span>}
                <span className="block text-micro text-text-faint">On: {eventLines(f, e)}</span>
                {src.href ? (
                  <a href={src.href} target="_blank" rel="noopener noreferrer" className="text-micro text-text-faint underline decoration-dotted underline-offset-2 hover:text-accent-2">
                    {src.text || "source"}
                  </a>
                ) : (
                  src.text && <span className="block text-micro text-text-faint">{src.text}</span>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {f.windows.length > 0 && (
        <div>
          <p className="font-semibold text-text">Quality windows — quarters never compared</p>
          <ul className="mt-1 space-y-1">
            {f.windows.map((w) => {
              const src = sourceParts(w.source);
              return (
                <li key={w.id} className="text-text-dim">
                  <span className="num text-text-faint">
                    {qLabel(w.from)}–{qLabel(w.to)} ·{" "}
                  </span>
                  {w.why}
                  <span className="block text-micro text-text-faint">On: {eventLines(f, w)}</span>
                  {src.href && (
                    <a href={src.href} target="_blank" rel="noopener noreferrer" className="text-micro text-text-faint underline decoration-dotted underline-offset-2 hover:text-accent-2">
                      source
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="text-micro text-text-faint">Re-derived from the filings {f.reviewed}.</p>
    </div>
  );
}
