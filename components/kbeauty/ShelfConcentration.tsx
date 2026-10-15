"use client";

import { useMemo } from "react";
import type { ShelfHistory } from "@/lib/kbeauty/history";
import { turnoverSentence } from "@/lib/kbeauty/historyText";
import { slots } from "@/lib/kbeauty/overviewText";
import { INCUMBENCY_DAYS, shelfConcentration, type LaneConcentration } from "@/lib/kbeauty/shelfConcentration";
import { SHELF_CONCENTRATION_LIMIT, concentrationChangeTone, laneConcentrationText, ownerTone } from "@/lib/kbeauty/signalsText";
import { TICKER_CHIP } from "@/lib/kbeauty/signal";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { AboutLink, CompanyName, TurnoverTerm } from "./ReferenceLinks";
import { ShareBar, TONE_TEXT } from "./SignalBits";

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
 * green/red on the slot band, shown only where the two windows pass the gates
 * (otherwise blank, and the bar has no prior tick). Counts are floors ("≥")
 * while any slot was untitled. One market per row, never pooled. A market
 * with too few banked days is not on the block, and with none on it the block
 * is left out; the Reference states the rules.
 */
export function ShelfConcentration({ data, onSelect }: { data: ShelfHistory; onSelect?: (symbol: string) => void }) {
  const lanes = useMemo(() => shelfConcentration(data), [data]);
  const shown = lanes.filter((l) => l.state === "shown");
  // "Charted ≥30 days" only where some market has been collected long enough.
  const incumbency = shown.some((l) => l.incumbency.state === "ok");
  // One sentence for every change shown that spans a market-wide turnover, the date named once.
  const changed = shown.filter((l) => !l.change.why && l.change.delta != null);
  const turnover = turnoverSentence(changed.map((l) => ({ who: l.marketLabel, ...l.turnovers })), changed.length, ["the top owner's change", "the top owners' changes"]);
  if (!shown.length) return null;
  return (
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Who holds the K-beauty shelf</h3>
        <p className="max-w-[110ch] text-label text-text-faint">
          Per market on this ladder, over the 7 days to its newest read: the median K-brands, owners and owners you can buy on a day, the owner with the most attributed K-brand
          slots, and how many of today’s listings first charted {INCUMBENCY_DAYS} or more days earlier.
        </p>
      </header>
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
                    <small className="block font-normal normal-case tracking-normal">owners, median a day · tickers seen in the 7 days</small>
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-semibold">
                    Top owner
                    <small className="block font-normal normal-case tracking-normal">share of K-brand slot-days · tick: the 7 days before</small>
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-semibold">
                    Its change
                    <small className="block font-normal normal-case tracking-normal">slots a day, vs the 7 days before</small>
                  </th>
                  {incumbency && (
                    <th scope="col" className="py-1.5 font-semibold">
                      Charted ≥{INCUMBENCY_DAYS} days
                      <small className="block font-normal normal-case tracking-normal">of today’s listings</small>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.market} className="border-b border-border align-top" title={laneConcentrationText(l).text}>
                    <th scope="row" className="py-2 pr-3 font-semibold text-text">
                      {l.marketLabel}
                      <span className="num block whitespace-nowrap text-micro font-normal text-text-faint">to {dayMonthLabel(l.window.to)}</span>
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
                    {incumbency && (
                      <td className="py-2">
                        <Incumbency l={l} />
                      </td>
                    )}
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
                  <span className="num whitespace-nowrap text-micro text-text-faint">to {dayMonthLabel(l.window.to)}</span>
                </div>
                <div className="mt-1.5">
                  <TopOwner l={l} />
                </div>
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-label">
                  {l.change.delta != null && (
                    <>
                      {/* The period, as the table's header gives it: the Overview's top-owner change is against 30 days earlier. */}
                      <dt className="text-micro uppercase tracking-wider text-text-faint">
                        Change<small className="block font-normal normal-case tracking-normal">vs the 7 days before</small>
                      </dt>
                      <dd>
                        <Change l={l} />
                      </dd>
                    </>
                  )}
                  <dt className="text-micro uppercase tracking-wider text-text-faint">K-brands · owners</dt>
                  <dd className="num text-text">
                    {count(l.counts.brands, l.counts.floor)} · {count(l.counts.owners, l.counts.floor)} <span className="text-micro text-text-faint">median a day</span>
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">You can buy</dt>
                  <dd>
                    <Buyable l={l} onSelect={onSelect} card />
                  </dd>
                  {l.incumbency.state === "ok" && (
                    <>
                      <dt className="text-micro uppercase tracking-wider text-text-faint">Charted ≥{INCUMBENCY_DAYS} days</dt>
                      <dd>
                        <Incumbency l={l} />
                      </dd>
                    </>
                  )}
                </dl>
              </li>
            ))}
          </ul>
        </>
      {turnover && (
        <p className="mt-2 max-w-[120ch] text-label leading-snug text-text-dim">
          <TurnoverTerm text={turnover} />
        </p>
      )}
      <p className="mt-2 max-w-[120ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {SHELF_CONCENTRATION_LIMIT} <AboutLink entry="signals" />
      </p>
    </section>
  );
}

const median1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
function count(n: number | null, floor: boolean): string {
  if (n == null) return "";
  return `${floor ? "≥" : ""}${median1(n)}`;
}

/** The owners you can buy: a median a day, beside every ticker seen in the 7 days — two counts, so each is named (the table's header names them; a card says so itself). */
function Buyable({ l, onSelect, card = false }: { l: LaneConcentration; onSelect?: (symbol: string) => void; card?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="num text-text">{count(l.counts.tradable, l.counts.floor)}</span>
      {card && <span className="text-micro text-text-faint">median a day{l.tradableOwners.some((o) => o.ticker) ? " · seen in the 7 days:" : ""}</span>}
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
  const pct = (x: number | null | undefined) => (x == null ? "" : `${Math.round(x * 100)}%`);
  // The 7 days before are shown (tick and words) only with a change that passes the gates.
  const prior = l.change.delta != null ? l.prior : null;
  const second = l.second ? ` Second: ${l.second.name}, ${pct(l.second.share)} (${l.second.meanSlots.toFixed(1)} a day).` : "";
  const label = `${t.name}: ${pct(t.share)} of attributed K-brand slot-days, ${t.meanSlots.toFixed(1)} of ${t.meanK.toFixed(1)} a day${prior ? `; ${pct(prior.share)} over the 7 days before` : ""}.${second}`;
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
      <ShareBar share={t.share} prior={prior?.share ?? null} tradable={tone === "tradable"} label={label} className="mt-1 max-w-[16rem]" />
    </div>
  );
}

/** The top owner's change where the windows pass the gates; otherwise a blank cell. */
function Change({ l }: { l: LaneConcentration }) {
  const c = l.change;
  const tone = concentrationChangeTone(l);
  if (c.why || c.delta == null) return null;
  return (
    <span className="text-label">
      <span className={`num font-semibold ${TONE_TEXT[tone]}`}>{slots(c.delta)}</span>
      {c.sharePp != null && <span className="num text-text-faint"> · {formatPp(c.sharePp, 0)} of K-brand slots</span>}
      {c.previousTop && <span className="block text-micro text-text-faint">top over the 7 days before: {c.previousTop.name}</span>}
    </span>
  );
}

/** "12 of 18" of today's listings first charted 30 or more days earlier; blank while the market is too newly collected. */
function Incumbency({ l }: { l: LaneConcentration }) {
  const i = l.incumbency;
  if (i.state !== "ok") return null;
  return (
    <span className="num text-label text-text">
      {i.charted} of {i.of}
    </span>
  );
}
