"use client";

import { useMemo } from "react";
import type { ShelfHistory } from "@/lib/kbeauty/history";
import { slots } from "@/lib/kbeauty/overviewText";
import { INCUMBENCY_DAYS, INCUMBENCY_MIN_SPAN, heldLanesNote, shelfConcentration, type LaneConcentration } from "@/lib/kbeauty/shelfConcentration";
import { SHELF_CONCENTRATION_LIMIT, concentrationChangeTone, laneConcentrationText, ownerTone } from "@/lib/kbeauty/signalsText";
import { TICKER_CHIP } from "@/lib/kbeauty/signal";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { AboutLink, CompanyName } from "./ReferenceLinks";
import { CautionChip, ShareBar, TONE_TEXT } from "./SignalBits";

/**
 * Who holds the K-beauty shelf (Release 2, R2.3) — per market on the selected
 * ladder: how many attributed K-brands, owners and owners you can buy chart on
 * the median day of the last 7, who holds the most K-brand slots and how much,
 * its change against the 7 days before, and how much of today's K-shelf has
 * charted for a month or more. lib/kbeauty/shelfConcentration.ts reads it from
 * the history the view already loaded; nothing new is fetched.
 *
 * HUE: the top owner's share bar is blue only when that owner can be bought
 * today (direct or diluted) — The Founders, private, is grey. The change is
 * green/red on the slot band, amber when the two windows are not comparable,
 * neutral when the market was not collected that far back. Counts are floors
 * ("≥") while any slot was untitled. One market per row, never pooled.
 */
export function ShelfConcentration({ data, onSelect }: { data: ShelfHistory; onSelect?: (symbol: string) => void }) {
  const lanes = useMemo(() => shelfConcentration(data), [data]);
  const shown = lanes.filter((l) => l.state === "shown");
  const held = heldLanesNote(lanes);
  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Who holds the K-beauty shelf</h3>
        <p className="max-w-[110ch] text-label text-text-faint">
          Per market on this ladder, over the 7 days to its newest read: the median K-brands, owners and owners you can buy on a day, the owner with the most attributed K-brand
          slots, and how many of today’s listings first charted {INCUMBENCY_DAYS} or more days earlier.
        </p>
      </header>
      {shown.length === 0 ? (
        <p className="text-data text-text-dim">No market on this ladder has enough banked days for this block yet.</p>
      ) : (
        <>
          {/* lg and up: a table. At md its eight columns need ~750px and overflow the panel by a few pixels, so md keeps the cards. */}
          <div className="hidden lg:block">
            <table className="w-full border-collapse text-left text-data">
              <caption className="sr-only">Who holds the K-beauty shelf, per market: counts, top owner and its share, change, and listings charted for a month or more</caption>
              <thead>
                <tr className="border-b border-border-strong align-bottom text-micro uppercase tracking-wider text-text-faint">
                  <th scope="col" className="py-1.5 pr-3 font-semibold">Market</th>
                  <th scope="col" className="whitespace-nowrap py-1.5 pr-3 text-right font-semibold">
                    K-brands
                    <small className="block font-normal normal-case tracking-normal">median a day</small>
                  </th>
                  <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Owners</th>
                  <th scope="col" className="py-1.5 pr-3 font-semibold">
                    You can buy
                    <small className="block font-normal normal-case tracking-normal">owners, median · tickers</small>
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-semibold">
                    Top owner
                    <small className="block font-normal normal-case tracking-normal">share of K-brand slot-days · tick: the 7 days before</small>
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-semibold">
                    Its change
                    <small className="block font-normal normal-case tracking-normal">slots a day, vs the 7 days before</small>
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-semibold">
                    Charted ≥{INCUMBENCY_DAYS} days
                    <small className="block font-normal normal-case tracking-normal">of today’s listings</small>
                  </th>
                  <th scope="col" className="py-1.5 font-semibold">Days read</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.market} className="border-b border-border align-top" title={laneConcentrationText(l).text}>
                    <th scope="row" className="py-2 pr-3 font-semibold text-text">
                      {l.marketLabel}
                    </th>
                    <td className="num py-2 pr-3 text-right text-text">{count(l.counts.brands, l.counts.floor)}</td>
                    <td className="num py-2 pr-3 text-right text-text">{count(l.counts.owners, l.counts.floor)}</td>
                    <td className="py-2 pr-3">
                      <Buyable l={l} onSelect={onSelect} />
                    </td>
                    <td className="min-w-[14rem] py-2 pr-3">
                      <TopOwner l={l} />
                    </td>
                    <td className="py-2 pr-3">
                      <Change l={l} />
                    </td>
                    <td className="py-2 pr-3">
                      <Incumbency l={l} />
                    </td>
                    <td className="py-2">
                      <Days l={l} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Below lg: one card per market. */}
          <ul className="space-y-2 md:grid md:grid-cols-2 md:gap-2 md:space-y-0 lg:hidden">
            {shown.map((l) => (
              <li key={l.market} className="rounded-lg border border-border bg-panel p-2.5 text-data">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="font-semibold text-text">{l.marketLabel}</b>
                  <Days l={l} />
                </div>
                <div className="mt-1.5">
                  <TopOwner l={l} />
                </div>
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-label">
                  <dt className="text-micro uppercase tracking-wider text-text-faint">Change</dt>
                  <dd>
                    <Change l={l} />
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">K-brands · owners</dt>
                  <dd className="num text-text">
                    {count(l.counts.brands, l.counts.floor)} · {count(l.counts.owners, l.counts.floor)} <span className="text-micro text-text-faint">median a day</span>
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">You can buy</dt>
                  <dd>
                    <Buyable l={l} onSelect={onSelect} />
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">Charted ≥{INCUMBENCY_DAYS} days</dt>
                  <dd>
                    <Incumbency l={l} />
                  </dd>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
      {/* Neutral: a ladder still accruing days is the collector working as declared. */}
      {held && <p className="mt-2 max-w-[110ch] text-label text-text-faint">{held}</p>}
      <p className="mt-2 max-w-[120ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {SHELF_CONCENTRATION_LIMIT} <AboutLink entry="signals" />
      </p>
    </section>
  );
}

const median1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
function count(n: number | null, floor: boolean): string {
  if (n == null) return "—";
  return `${floor ? "≥" : ""}${median1(n)}`;
}

function Buyable({ l, onSelect }: { l: LaneConcentration; onSelect?: (symbol: string) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="num text-text">{count(l.counts.tradable, l.counts.floor)}</span>
      {l.tradableOwners.map((o) =>
        o.ticker ? (
          <button
            key={o.id}
            type="button"
            onClick={() => onSelect?.(o.ticker!)}
            title={`${o.name} — open the ${o.ticker} chart`}
            className={`num rounded border px-1 text-micro font-semibold hover:underline ${TICKER_CHIP}`}
          >
            {o.ticker}
          </button>
        ) : null,
      )}
    </span>
  );
}

function TopOwner({ l }: { l: LaneConcentration }) {
  const t = l.top;
  if (!t) return <span className="text-text-faint">no K-brand charted</span>;
  const tone = ownerTone(t);
  const pct = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)}%`);
  const second = l.second ? `Second: ${l.second.name}, ${pct(l.second.share)} (${l.second.meanSlots.toFixed(1)} a day)` : "No second owner charted";
  const label = `${t.name}: ${pct(t.share)} of attributed K-brand slot-days, ${t.meanSlots.toFixed(1)} of ${t.meanK.toFixed(1)} a day${l.prior ? `; ${pct(l.prior.share)} over the 7 days before` : ""}. ${second}.`;
  return (
    <div title={label} className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <CompanyName id={t.id} className="font-semibold text-text">
          {t.name}
        </CompanyName>
        {l.tiedWith.length > 0 && <span className="text-micro text-text-faint">tied with {l.tiedWith.map((o) => o.name).join(", ")}</span>}
        {!t.tradable && <span className="text-micro text-text-faint">{t.expression === "none_private" ? "private" : t.expression === "ipo_pending" ? "IPO pending" : "not buyable"}</span>}
        <span className="num text-label text-text-dim">
          {pct(t.share)} <span className="text-text-faint">· {t.meanSlots.toFixed(1)} of {t.meanK.toFixed(1)} a day</span>
        </span>
      </div>
      <ShareBar share={t.share} prior={l.prior?.share ?? null} tradable={tone === "tradable"} label={label} className="mt-1 max-w-[16rem]" />
    </div>
  );
}

function Change({ l }: { l: LaneConcentration }) {
  const c = l.change;
  const tone = concentrationChangeTone(l);
  if (c.why) {
    const word = c.why === "not_collected" ? "not collected" : c.why === "thin" ? "too few days" : "not comparable";
    return (
      <span className={`text-label ${TONE_TEXT[tone]}`} title={c.detail ?? undefined}>
        {word}
        {c.detail && <span className="block text-micro text-text-faint">{c.detail}</span>}
      </span>
    );
  }
  return (
    <span className="text-label">
      <span className={`num font-semibold ${TONE_TEXT[tone]}`}>{c.delta != null ? slots(c.delta) : "—"}</span>
      {c.sharePp != null && <span className="num text-text-faint"> · {formatPp(c.sharePp, 0)} of K slots</span>}
      {c.previousTop && <span className="block text-micro text-text-faint">top over the 7 days before: {c.previousTop.name}</span>}
    </span>
  );
}

function Incumbency({ l }: { l: LaneConcentration }) {
  const i = l.incumbency;
  if (i.state === "too_new") {
    return (
      <span className="text-label text-text-faint" title={`Counted once the ladder has ${INCUMBENCY_MIN_SPAN} days of collection on this market.`}>
        — <span className="whitespace-nowrap text-micro">collected since {dayMonthLabel(i.since)}</span>
      </span>
    );
  }
  return (
    <span
      className="num text-label text-text"
      title={
        i.censored
          ? `${i.censored} of them were already on the ladder on the first banked day: they may have charted earlier, so their time on the ladder is a lower bound. The count is not affected — each has charted at least ${INCUMBENCY_DAYS} days either way.`
          : undefined
      }
    >
      {i.charted} of {i.of}
      {i.censored > 0 && <span className="text-micro text-text-faint"> · {i.censored} since the first banked day</span>}
    </span>
  );
}

function Days({ l }: { l: LaneConcentration }) {
  return (
    <span className="flex flex-wrap items-center gap-1 text-label">
      {/* A date on one line: beside a cell of ticker chips the column narrows, and "to 5" / "Oct" split (Facial, 1440). */}
      <span className="num whitespace-nowrap text-text-dim">
        {l.window.days} of 7 <span className="text-micro text-text-faint">to {dayMonthLabel(l.window.to)}</span>
      </span>
      {l.coverage.low && (
        <CautionChip
          label={`${l.coverage.read} of ${l.coverage.span} days read`}
          title={`Under 80% of the days collected on this market were read${l.coverage.since ? ` (collected since ${dayMonthLabel(l.coverage.since)})` : ""}. A failed read is a gap, never filled in.`}
        />
      )}
    </span>
  );
}
