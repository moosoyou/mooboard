"use client";

import { useMemo } from "react";
import type { ShelfHistory } from "@/lib/kbeauty/history";
import { spanText, turnoverSentence } from "@/lib/kbeauty/historyText";
import { SHELF_WINDOW_DAYS } from "@/lib/kbeauty/overview";
import { slotChange } from "@/lib/kbeauty/overviewText";
import { atLeast, floorSentence, partOfFloor } from "@/lib/kbeauty/amazonTerms";
import { INCUMBENCY_DAYS, shelfConcentration, type LaneConcentration } from "@/lib/kbeauty/shelfConcentration";
import { SHELF_CONCENTRATION_LIMIT, concentrationChangeTone, laneConcentrationText, ownerTone } from "@/lib/kbeauty/signalsText";
import { TICKER_CHIP } from "@/lib/kbeauty/signal";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { AboutLink, CompanyName, TurnoverTerm } from "./ReferenceLinks";
import { ShareBar, TONE_TEXT } from "./SignalBits";

/** "≥30 days ago", no-break spaces inside: the head wraps "First seen" / "≥30 days ago", never apart from its unit. */
const INCUMBENCY_HEAD = `≥${INCUMBENCY_DAYS}\u00a0days\u00a0ago`;

/**
 * Who holds' floor sentence, naming exactly the counts it prints with ≥: K-brands, owners and slots always; listings
 * only where the incumbency column (its one listing count) is drawn — without it, "listing" named a figure the view
 * leaves out, as the incumbency clause did (Facial skin care, Oct 2026). It prints no count of days present.
 */
const whoHoldsFloors = (incumbency: boolean) => floorSentence(incumbency ? ["K-brand", "owner", "slot", "listing"] : ["K-brand", "owner", "slot"]);

/**
 * Who holds the K-beauty shelf (Release 2, R2.3) — per market on the selected
 * ladder: how many attributed K-brands, owners and owners you can buy chart on
 * the median day of the last 7, who holds the most K-brand slots and how much,
 * its change against the 7 days before, and how many of today's K-brand listings were
 * first seen 30 or more days earlier (a listing's first read, not how many
 * reads it was on the list). lib/kbeauty/shelfConcentration.ts reads it from
 * the history the view already loaded; nothing new is fetched.
 *
 * HUE: the top owner's share bar is blue only when that owner can be bought
 * today (direct or diluted) — The Founders, private, is grey. The change is
 * green/red on the slot band, shown only where the two windows pass the gates
 * (otherwise blank, and the bar has no prior tick). Every K count is a floor
 * ("≥"), whatever the untitled slots. Each window prints its dates and the
 * days read in it, and a 7-day level that spans or follows a market-wide
 * turnover is labelled as well as its change. One market per row, never pooled. A market
 * with too few banked days is not on the block, and with none on it the block
 * is left out; the Reference states the rules.
 */
export function ShelfConcentration({ data, onSelect }: { data: ShelfHistory; onSelect?: (symbol: string) => void }) {
  const lanes = useMemo(() => shelfConcentration(data), [data]);
  const shown = lanes.filter((l) => l.state === "shown");
  // "First seen ≥30 days ago" only where some market has been collected long enough.
  const incumbency = shown.some((l) => l.incumbency.state === "ok");
  // One sentence for every change shown that spans a market-wide turnover, the date named once.
  const changed = shown.filter((l) => !l.change.why && l.change.delta != null);
  const turnover = turnoverSentence(changed.map((l) => ({ who: l.marketLabel, ...l.turnovers })), changed.length, ["the top owner's change", "the top owners' changes"]);
  // The levels themselves, labelled by their own windows (framing point 4): a 7-day level holding a turnover is read in two halves too.
  const levels = turnoverSentence(shown.map((l) => ({ who: l.marketLabel, ...(l.levelTurnovers ?? { dates: [], after: null }) })), shown.length, ["the 7-day level", "the 7-day levels"]);
  if (!shown.length) return null;
  // The view's prose with its breaks held (keepTogether); TopOwner and Change build their own lines and hold their own.
  return keepTogetherIn(
    <section className="border-b border-border px-4 pb-3 pt-4">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">Who holds the K-beauty shelf</h3>
        <p className="max-w-[110ch] text-label text-text-faint">
          {/* The incumbency clause only where its column is drawn: on a list no market has collected long enough for (Facial skin care, Oct 2026), it promised a figure the view leaves out. */}
          Per market on this list, over the reads in the 7 days to its newest read (dated, with the days read): the median K-brands, owners and owners you can buy on a read day
          {incumbency ? ", the " : " and the "}owner with the most attributed K-brand slots
          {incumbency && <>, and how many of today’s K-brand listings were first seen {INCUMBENCY_DAYS} or more days earlier</>}. {whoHoldsFloors(incumbency)}
        </p>
      </header>
        <>
          {/* lg and up: a table. At md its eight columns need ~750px and overflow the panel by a few pixels, so md keeps the cards. */}
          <div className="hidden lg:block">
            <table className="w-full border-collapse text-left text-data">
              <caption className="sr-only">
                Who holds the K-beauty shelf, per market: counts, top owner and its share{incumbency ? ", change," : " and change"}
                {incumbency && <> and how many of today’s K-brand listings were first seen {INCUMBENCY_DAYS} or more days earlier</>}
              </caption>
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
                      {/* "≥30 days ago" held together: it wrapped "First seen ≥30 days" / "ago" at 1440 and "First seen ≥30" / "days ago" at 1024. */}
                      First seen {INCUMBENCY_HEAD}
                      <small className="block font-normal normal-case tracking-normal">of today’s K-brand listings</small>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => (
                  <tr key={l.market} className="border-b border-border align-top" title={laneConcentrationText(l).text}>
                    <th scope="row" className="py-2 pr-3 font-semibold text-text">
                      {l.marketLabel}
                      <WindowLine l={l} />
                    </th>
                    <td className="num py-2 pr-3 text-right text-text">{count(l.counts.brands)}</td>
                    <td className="num py-2 pr-3 text-right text-text">{count(l.counts.owners)}</td>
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
                  <WindowLine l={l} inline />
                </div>
                <div className="mt-1.5">
                  <TopOwner l={l} card />
                </div>
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-label">
                  {l.change.delta != null && (
                    <>
                      {/* The period is dated under the figure (Change): the Overview's top-owner change is against 30 days earlier. */}
                      <dt className="text-micro uppercase tracking-wider text-text-faint">
                        Change<small className="block font-normal normal-case tracking-normal">slots a day</small>
                      </dt>
                      <dd>
                        <Change l={l} />
                      </dd>
                    </>
                  )}
                  <dt className="text-micro uppercase tracking-wider text-text-faint">K-brands · owners</dt>
                  <dd className="num text-text">
                    {count(l.counts.brands)} · {count(l.counts.owners)} <span className="text-micro text-text-faint">median a day</span>
                  </dd>
                  <dt className="text-micro uppercase tracking-wider text-text-faint">You can buy</dt>
                  <dd>
                    <Buyable l={l} onSelect={onSelect} card />
                  </dd>
                  {l.incumbency.state === "ok" && (
                    <>
                      <dt className="text-micro uppercase tracking-wider text-text-faint">First seen {INCUMBENCY_HEAD}</dt>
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
      {(turnover || levels) && (
        <p className="mt-2 max-w-[120ch] text-label leading-snug text-text-dim">
          {levels && <TurnoverTerm text={levels} />}
          {levels && turnover ? " " : ""}
          {turnover && <TurnoverTerm text={turnover} />}
        </p>
      )}
      <p className="mt-2 max-w-[120ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {SHELF_CONCENTRATION_LIMIT} <AboutLink entry="signals" />
      </p>
    </section>
  );
}

const median1 = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
/** A K count: always a floor (≥) — untitled slots, brands outside the map and matcher misses are never counted (amazonTerms). */
function count(n: number | null): string {
  if (n == null) return "";
  return n > 0 ? `≥${median1(n)}` : median1(n);
}

/** "· 2 of 7 days read" when a window was not read on every day — Korea's share's format; nothing when it was. */
const readOf = (w: { days: number }) => (w.days < SHELF_WINDOW_DAYS ? ` · ${w.days} of ${SHELF_WINDOW_DAYS} days read` : "");

/** A lane's window, dated — "15–21 Oct", with "· 2 of 7 days read" when fewer were read — on one line. */
function WindowLine({ l, inline = false }: { l: LaneConcentration; inline?: boolean }) {
  return keepTogetherIn(
    <span className={`num whitespace-nowrap text-micro font-normal text-text-faint ${inline ? "" : "block"}`}>
      {spanText(l.window.from, l.window.to)}
      {readOf(l.window)}
    </span>
  );
}

/** The owners you can buy: a median a day, beside every ticker seen in the 7 days — two counts, so each is named (the table's header names them; a card says so itself). */
function Buyable({ l, onSelect, card = false }: { l: LaneConcentration; onSelect?: (symbol: string) => void; card?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="num text-text">{count(l.counts.tradable)}</span>
      {card && <span className="text-micro text-text-faint">median a day{l.tradableOwners.some((o) => o.ticker) ? " · seen in the 7 days:" : ""}</span>}
      {/* A ticker that is a listed parent's names the parent first, faint — "via CJ Corp 001040.KS" — as on every shelf row: bare, 001040.KS read as CJ Olive Young's own. */}
      {l.tradableOwners.map((o) =>
        o.ticker ? (
          <span key={o.id} className="inline-flex items-center gap-1 whitespace-nowrap">
            {o.viaName && <span className="text-micro text-text-faint">via {o.viaName}</span>}
            <button
              type="button"
              onClick={() => onSelect?.(o.ticker!)}
              title={`${o.name}${o.viaName ? ` (via ${o.viaName})` : ""} — open the ${o.ticker} chart`}
              className={`num rounded border px-1 text-micro font-semibold hover:underline ${TICKER_CHIP}`}
            >
              {o.ticker}
            </button>
          </span>
        ) : null,
      )}
    </span>
  );
}

function TopOwner({ l, card = false }: { l: LaneConcentration; card?: boolean }) {
  const t = l.top;
  // Fewer than 4 days read: no owner is named, as on the Overview; the cell is blank (the Reference says why).
  if (!t) return l.topUnnamed ? null : <span className="text-text-faint">no K-brand charted</span>;
  const tone = ownerTone(t);
  const pct = (x: number | null | undefined) => (x == null ? "" : `${Math.round(x * 100)}%`);
  // The 7 days before are shown (tick and words) only with a change that passes the gates.
  const prior = l.change.delta != null ? l.prior : null;
  const second = l.second ? ` Second: ${l.second.name}, ${pct(l.second.share)} (${atLeast(l.second.meanSlots, 1)} a day).` : "";
  const label = `${t.name}: ${pct(t.share)} of attributed K-brand slot-days (not a share of sales), ${atLeast(t.meanSlots, 1)} of ${atLeast(t.meanK, 1)} a day over ${spanText(l.window.from, l.window.to)}${prior ? `; ${pct(prior.share)} over ${spanText(l.priorWindow.from, l.priorWindow.to)}` : ""}.${second}`;
  return keepTogetherIn(
    <div title={label} className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <CompanyName id={t.id} className="font-semibold text-text">
          {t.name}
        </CompanyName>
        {l.tiedWith.length > 0 && <span className="text-micro text-text-faint">tied with {l.tiedWith.map((o) => o.name).join(", ")}</span>}
        {!t.tradable && <span className="text-micro text-text-faint">{t.expression === "none_private" ? "private" : t.expression === "ipo_pending" ? "IPO pending" : "not buyable"}</span>}
        <span className="num text-label text-text-dim">
          {pct(t.share)}
          {/* On a phone the column caption is not there: the unit rides with the figure. */}
          {card && (
            <span className="text-text-faint">
              {" "}
              of <span className="whitespace-nowrap">K-brand</span> <span className="whitespace-nowrap">slot-days</span>
            </span>
          )}{" "}
          {/* The pair kept whole, "≥10.4 of ≥23.1 a day": at 390 "day" sat alone on the next line, and then "≥10.4 of" / "≥23.1 a day" split the pair; the line now breaks after "·". */}
          <span className="text-text-faint">
            · <span className="whitespace-nowrap">{atLeast(t.meanSlots, 1)} of {atLeast(t.meanK, 1)} a day</span>
          </span>
        </span>
      </div>
      {card && (
        <span className="block text-micro text-text-faint">
          a share of <span className="whitespace-nowrap">K-brand</span> <span className="whitespace-nowrap">slot-days</span>, not of sales
        </span>
      )}
      <ShareBar share={t.share} prior={prior?.share ?? null} tradable={tone === "tradable"} label={label} className="mt-1 max-w-[16rem]" />
    </div>
  );
}

/** The top owner's change where the windows pass the gates; otherwise a blank cell. */
function Change({ l }: { l: LaneConcentration }) {
  const c = l.change;
  const tone = concentrationChangeTone(l);
  if (c.why || c.delta == null) return null;
  return keepTogetherIn(
    <span className="text-label">
      <span className={`num font-semibold ${TONE_TEXT[tone]}`}>{slotChange(c.delta)}</span>
      {/* "K-brand" and "slot-days" each one unit: at 320 "+8pp of K-" / "brand slots" broke at the hyphen, and at 390 "slot-" / "days". */}
      {c.sharePp != null && (
        <span className="num text-text-faint">
          {" "}
          · {formatPp(c.sharePp, 0)} of <span className="whitespace-nowrap">K-brand</span> <span className="whitespace-nowrap">slot-days</span>
        </span>
      )}
      <span className="num block text-micro text-text-faint">
        vs {spanText(l.priorWindow.from, l.priorWindow.to)}
        {readOf(l.priorWindow)}
      </span>
      {c.previousTop && <span className="block text-micro text-text-faint">top over {spanText(l.priorWindow.from, l.priorWindow.to)}: {c.previousTop.name}</span>}
    </span>
  );
}

/** "≥12 of ≥18" of today's K-brand listings first seen 30 or more days earlier (the first read, however few reads since) — both floors, as every count in Who holds is (its header), and "all ≥17" when every one has; blank while the market is too newly collected. Kept on one line: at 1024–1279 the column's 60–71px split "≥13 of" / "≥14". */
function Incumbency({ l }: { l: LaneConcentration }) {
  const i = l.incumbency;
  if (i.state !== "ok") return null;
  return <span className="num whitespace-nowrap text-label text-text">{partOfFloor(i.charted, i.of, { floorPart: true })}</span>;
}
