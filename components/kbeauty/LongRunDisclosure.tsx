"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { useCompanyHistory } from "@/lib/kbeauty/useCompanyHistory";
import type { HistoryCompanyId } from "@/lib/kbeauty/boardTabs";
import type { ProfileAnchor } from "@/lib/kbeauty/reference";
import {
  basisShort,
  eventDate,
  eventHeadline,
  eventLines,
  eventWindow,
  disclosureComparison,
  disclosureCount,
  listDates,
  qLabel,
  runSpan,
  sourceParts,
} from "@/lib/kbeauty/companyHistoryView";
import type { LinkProps } from "./links";

/**
 * A company profile's "Long-run disclosure" (Reference drawer), for the four
 * names with a 10-year view: every series it files by region, its basis and
 * span, the quarters that are like-for-like, each line's note and export
 * link, what the card does not show and why (a line not compared carries the
 * record's own reason), and every declared break with its date, disclosed
 * size and source — the whole register the card's break list shows the
 * newest of. This is where the 10-year view's omissions are documented; the
 * card itself shows only what it compares. Read from the same lazily fetched payload as the
 * card (one query key), so opening it from the card costs nothing.
 *
 * `anchor="breaks"` — the card's "+N more in Reference" — scrolls the drawer
 * to the numbered break list once it is drawn: the link promises the rest of
 * the breaks, not the top of the profile.
 */

/** Element ids of the profile anchors a link can ask for (reference.ts ProfileAnchor). */
export const PROFILE_ANCHOR_ID: Record<ProfileAnchor, string> = { breaks: "profile-declared-breaks" };

/** Scroll the Reference drawer's body (never the page) so `el` sits at its top. */
export function scrollBodyTo(el: HTMLElement): void {
  const body = el.closest<HTMLElement>("[data-reference-body]");
  if (!body) return;
  body.scrollTop = Math.max(0, body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 8);
}

export function LongRunDisclosure({
  companyId,
  historyLink,
  onLeave,
  anchor = null,
}: {
  companyId: HistoryCompanyId;
  historyLink?: (id: HistoryCompanyId) => LinkProps;
  onLeave: () => void;
  anchor?: ProfileAnchor | null;
}) {
  const q = useCompanyHistory(companyId);
  const link = historyLink?.(companyId);
  // A history that could not be read is left out of the profile, with no shell.
  if (q.isError) return null;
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
      {q.isPending ? <p className="mt-1 text-label text-text-faint">Reading the declared history…</p> : <Body f={q.data.history} anchor={anchor} />}
    </section>
  );
}

function Body({ f, anchor }: { f: NonNullable<ReturnType<typeof useCompanyHistory>["data"]>["history"]; anchor: ProfileAnchor | null }) {
  const breaksRef = useRef<HTMLDivElement>(null);
  // Drawn after the drawer's own scroll effect when the history arrives late; drawn with it when cached. Either way, once.
  useEffect(() => {
    if (anchor === "breaks" && breaksRef.current) scrollBodyTo(breaksRef.current);
  }, [anchor, f.companyId]);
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
              const count = disclosureCount(l);
              return (
                <li key={l.id} className="text-text-dim">
                  <span className="text-text">{l.label}</span>{" "}
                  <span className="num text-text-faint">
                    {l.runs.map((r) => `${runSpan(r)}${l.runs.length > 1 ? ` (${r.label})` : ""}`).join(" · ")}
                  </span>
                  {/* Split as the card splits it (isDrawn): a line the card does not chart reads "Not compared on this basis" here, with the record's reason. */}
                  <span className="block text-micro text-text-faint">
                    {disclosureComparison(l).text}
                    {count && ` · ${count}`}
                  </span>
                  <span className="block text-micro text-text-faint">{l.note}</span>
                  {l.comparator.link !== "none" && <span className="block text-micro text-text-faint">{l.linkNote}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {f.notShown.length > 0 && (
        <div>
          <p className="font-semibold text-text">Not on the 10-year card</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-text-dim">
            {f.notShown.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      <div id={PROFILE_ANCHOR_ID.breaks} ref={breaksRef} className="scroll-mt-2">
        <p className="font-semibold text-text">Declared breaks, in date order</p>
        <p className="text-micro text-text-faint">A letter in brackets is the event’s marker under the 10-year chart — one letter, one event; an event on no charted line has its number only.</p>
        <ol className="mt-1 space-y-1.5">
          {f.events.map((e) => {
            const src = sourceParts(e.source);
            return (
              <li key={e.id} className="text-text-dim">
                <span className="num text-text-faint">
                  {e.number}. {e.marker ? `[${e.marker}] ` : ""}
                  {eventDate(e)} ·{" "}
                </span>
                {/* One date format through the list, and the date said once: eventHeadline drops the label's own date. */}
                <span className="text-text">{eventHeadline(e)}</span> <span className="text-text-faint">· {eventWindow(e)}</span>
                <span className="block text-micro text-text-faint">{listDates(e.text)}</span>
                {e.size && <span className="block text-micro text-text-faint">Disclosed size, never netted out: {listDates(e.size)}</span>}
                <span className="block text-micro text-text-faint">On: {eventLines(f, e)}</span>
                {src.links.length > 1 ? (
                  // Several filings: the words name each one in place, and each gets its own link.
                  <span className="block text-micro text-text-faint">
                    {src.text}
                    {" — "}
                    {src.links.map((l, i) => (
                      <span key={`${l.href}-${i}`}>
                        {i > 0 && " · "}
                        <a href={l.href} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-accent-2">
                          {l.label}
                        </a>
                      </span>
                    ))}
                  </span>
                ) : src.href ? (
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
