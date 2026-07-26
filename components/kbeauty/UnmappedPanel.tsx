"use client";

import { useState } from "react";
import { useCandidates } from "@/lib/kbeauty/useCandidates";
import { MARKET_LABEL, productUrl } from "@/lib/kbeauty/marketplaces";
import type { Candidate } from "@/lib/kbeauty/candidates";

/**
 * Unmapped SKUs — the one thing the pipeline could not tell you on its own.
 *
 * The collector banks every rank regardless of brand, but the board can only
 * name what `universe.ts` contains. So the failure mode this panel exists for is
 * a board that looks complete while quietly missing a brand: nothing is broken,
 * no count is wrong, a name is simply absent. This is the view that makes that
 * absence visible.
 *
 * It is a REVIEW QUEUE, not a classifier. Rows are ordered by how likely they
 * are to be worth a human's attention and every claim is labelled with the
 * evidence behind it — "Korea" in the title is evidence, "centella" is a hint,
 * and the two are never rendered as the same thing. The panel proposes; the
 * universe map is still edited by hand.
 *
 * Signalled-only is the default because the browse node is all of Beauty, not
 * K-beauty: most unrecognised titles are Maybelline and Nivea and are correctly
 * unrecognised. Showing all of them first would bury the finds.
 */

const WINDOWS = [7, 14, 30];

export function UnmappedPanel() {
  const [days, setDays] = useState(7);
  const [signalledOnly, setSignalledOnly] = useState(true);
  const q = useCandidates(days);

  if (q.isPending)
    return <p className="px-4 py-6 text-[12px] text-text-dim">Scanning banked captures…</p>;

  if (q.isError)
    return (
      <div className="px-4 py-6">
        <p className="text-[13px] font-semibold text-text">Couldn’t scan for unmapped SKUs</p>
        <p className="mt-1 text-[11px] text-accent-2">
          This is a failed read, not an empty queue — an empty queue would mean nothing is
          unrecognised, which is the opposite of what happened.
        </p>
      </div>
    );

  const r = q.data;
  const rows = signalledOnly ? r.candidates.filter((c) => c.tier >= 1) : r.candidates;

  // Three distinct empty-ish states that must never share a rendering:
  //   nothing banked  — the collector has not produced a capture yet
  //   banked but bare — captures exist and NOT ONE slot carried a title, which
  //                     is a detail/hydration failure, not an empty shelf
  //   scanned clean   — everything titled resolved to a mapped brand
  const nothingBanked = r.dates.length === 0;
  const allBare = !nothingBanked && r.scannedSlots === 0;
  // Truncation only ever drops the lowest tier, so in signalled-only mode it
  // matters exactly when the signalled set itself was clipped — which is the
  // one case the earlier `!signalledOnly` condition hid.
  const hiddenSignalled = Math.max(0, r.signalled - r.candidates.filter((c) => c.tier >= 1).length);
  const hiddenHere = signalledOnly ? hiddenSignalled : r.truncated;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-sm font-semibold text-text">Unmapped SKUs</h2>
          <span className="text-[10px] uppercase tracking-wider text-text-faint">
            {r.dates.length === 0
              ? "no captures banked"
              : `${r.dates.length} capture${r.dates.length === 1 ? "" : "s"} · ${r.dates[r.dates.length - 1]} → ${r.dates[0]}`}
          </span>
        </div>

        {nothingBanked ? (
          <p className="mt-1 text-[11px] text-text-dim">
            Nothing has been banked yet, so there is nothing to scan. The collector runs daily at
            07:00 KST.
          </p>
        ) : allBare ? (
          <p className="mt-1 text-[11px] text-down">
            {r.bareSlots} slot{r.bareSlots === 1 ? "" : "s"} were banked across{" "}
            {r.dates.length} capture{r.dates.length === 1 ? "" : "s"}, but not one carried product
            detail — so nothing could be checked. This is a detail-hydration failure, not an empty
            shelf.
          </p>
        ) : (
          <>
            {/* Both numbers are SKU counts (distinct ASINs). Mixing in a slot
                count would have inflated the denominator by the number of
                marketplace-days each product charted in — a 30-day window turns
                ~300 SKUs into ~8,000 slots. */}
            <p className="mt-1 text-[12px] leading-snug text-text">
              <b className="num">{r.signalled}</b> of <b className="num">{r.unmappedSkus}</b>{" "}
              unrecognised SKUs carry a K-beauty signal.{" "}
              <span className="text-text-dim">
                All of these charted in a Top 100 but match no brand in the universe map.
              </span>
            </p>
            <p className="mt-0.5 text-[10px] text-text-faint">
              The browse node is all of Beauty, so most unrecognised titles are legitimately not
              K-beauty. <b className="text-text-dim">Korea</b> or Hangul in a title is evidence; an
              ingredient like <b className="text-text-dim">centella</b> is only a hint — they are
              scored differently and never merged.
            </p>
            {r.bareSlots > 0 && (
              <p className="mt-0.5 text-[10px] text-accent-2">
                {r.bareSlots} slot{r.bareSlots === 1 ? "" : "s"} arrived without product detail and
                could not be checked at all — this queue is a lower bound.
              </p>
            )}
          </>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1">
          {WINDOWS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              aria-current={d === days ? "true" : undefined}
              className={`rounded border px-2 py-0.5 text-[10px] uppercase tracking-wider ${
                d === days
                  ? "border-accent-2/50 bg-panel-2 text-text"
                  : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {d}d
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSignalledOnly((v) => !v)}
            className={`ml-2 rounded border px-2 py-0.5 text-[10px] uppercase tracking-wider ${
              signalledOnly
                ? "border-accent-2/50 bg-panel-2 text-text"
                : "border-border text-text-faint hover:text-text-dim"
            }`}
          >
            {signalledOnly ? "Signalled only" : "All unrecognised"}
          </button>
          {hiddenHere > 0 && (
            <span className={`ml-2 text-[10px] ${signalledOnly ? "text-accent-2" : "text-text-faint"}`}>
              +{hiddenHere} more not shown
            </span>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-[12px] text-text-dim">
            {nothingBanked
              ? "Nothing scanned yet."
              : allBare
                ? "Nothing could be checked — no slot in this window carried product detail."
                : signalledOnly
                  ? "No unrecognised SKU carries a K-beauty signal in this window — the map looks complete for what could be checked."
                  : "Every titled SKU in this window resolves to a mapped brand."}
          </p>
        ) : (
          <ul className="divide-y divide-border/30">
            {rows.map((c) => (
              <CandidateRow key={c.asin} c={c} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CandidateRow({ c }: { c: Candidate }) {
  // Link the locale whose TITLE is on screen, not the best-ranked one. The same
  // ASIN is worded differently per marketplace, so linking bestMarket while
  // showing another market's wording sent the reader to a page that did not
  // match the text — and the evidence chips are derived from the shown title.
  const href = productUrl(c.titleMarket, c.asin);
  return (
    <li className="flex items-start gap-3 px-4 py-2.5">
      <span className="num mt-0.5 w-14 shrink-0 text-right">
        <span className="block text-[13px] font-semibold text-text">#{c.bestRank}</span>
        <span className="block text-[9px] uppercase text-text-faint">{c.bestMarket}</span>
      </span>

      {c.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={c.image}
          alt=""
          loading="lazy"
          className="h-12 w-12 shrink-0 rounded bg-white object-contain p-0.5"
        />
      ) : (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-panel-2 text-[9px] text-text-faint">
          no image
        </span>
      )}

      <div className="min-w-0 flex-1">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open on ${MARKET_LABEL[c.titleMarket] ?? c.titleMarket}`}
            className="line-clamp-2 text-[12px] leading-snug text-text underline-offset-2 hover:text-accent-2 hover:underline"
          >
            {c.title}
            {/* Name the marketplace on the link. The rank badge shows where this
                SKU ranks BEST, which is not always the locale whose wording is
                displayed — so without this the badge could read FR while the
                link opened ES. */}
            <span aria-hidden className="ml-1 whitespace-nowrap text-[9px] text-text-faint">
              ↗ {c.titleMarket}
            </span>
          </a>
        ) : (
          <p className="line-clamp-2 text-[12px] leading-snug text-text">{c.title}</p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-1 text-[9px]">
          {c.strong.map((s) => (
            <span
              key={s}
              className="rounded-full border border-accent-2/50 px-1.5 text-accent-2"
              title="Evidence the product is Korean"
            >
              {s}
            </span>
          ))}
          {c.weak.map((s) => (
            <span
              key={s}
              className="rounded-full border border-border px-1.5 text-text-faint"
              title="Formulation hint — common in K-beauty but not exclusive to it"
            >
              {s}
            </span>
          ))}
          {c.tier === 0 && <span className="text-text-faint">no signal</span>}
        </div>

        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[10px] text-text-faint">
          <span className="num">{c.asin}</span>
          <span>{c.markets.join(" · ")}</span>
          <span className="num">
            {c.days} day{c.days === 1 ? "" : "s"}
          </span>
        </div>
      </div>
    </li>
  );
}
