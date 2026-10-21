"use client";

import { useMemo } from "react";
import type { CompanyEntry } from "@/lib/kbeauty/companyFold";
import { COMPANY_SHELF_NODES, COMPANY_SHELF_WINDOW_DAYS, companyShelf, type LaneRead } from "@/lib/kbeauty/companyShelf";
import { spanText, turnoverSentences } from "@/lib/kbeauty/historyText";
import { productUrl } from "@/lib/kbeauty/marketplaces";
import { slotChange } from "@/lib/kbeauty/overviewText";
import { atLeast } from "@/lib/kbeauty/amazonTerms";
import { companyShelfText, laneChangeTone } from "@/lib/kbeauty/signalsText";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { useShelfHistories } from "@/lib/kbeauty/useShelfHistory";
import { keepTogetherIn } from "@/lib/kbeauty/keepTogether";
import { AboutLink, TurnoverTerm } from "./ReferenceLinks";
import { Fold, TONE_TEXT, useDisplayed } from "./SignalBits";

/**
 * On Amazon · last 30 days (Release 2, R2.1) — one listed company's read of
 * the Amazon ladders, lane by lane: its share of attributed K-brand slot-days and
 * the change against the 30 days before, its listings and how many are
 * durable, how much rests on its top listing and top brand, its best rank.
 * lib/kbeauty/companyShelf.ts folds it from the Shelf tab's own histories.
 *
 * LAZY, AND FROM THE SHELF TAB'S CACHE. The two ladders are read only once a
 * driver card is open (this component mounts with it), with the Shelf tab's
 * query keys — so a reader who has been on Shelf · History pays nothing.
 *
 * WHO COUNTS: owners consolidated into the company's own ticker only; an
 * equity-accounted owner is named and never counted. An ODM or a distributor
 * has no brands of its own on the ladder, and says so in one sentence — no
 * read, and never a row of zeros.
 *
 * FACTS ONLY. A lane with too few days read is left out, and so is the whole
 * fold when no lane remains (or a ladder could not be read); a change is shown
 * only where it passes its gates. Share, Durable and "≤" are defined in the
 * Reference, with the gates.
 */

const FOLD_TITLE = "On Amazon · last 30 days";

export function CompanyShelf({ e, wide }: { e: CompanyEntry; wide: boolean }) {
  const kind = e.record.kind;
  if (kind === "odm" || kind === "distributor") {
    const t = companyShelfText(e.fold.name, kind, null);
    return keepTogetherIn(
      <Fold title={FOLD_TITLE} defaultOpen={wide}>
        <p className="max-w-[110ch] text-label leading-snug text-text-dim">{t.text}</p>
        <Notes notes={t.notes} />
      </Fold>
    );
  }
  return <Displayed e={e} wide={wide} />;
}

/** Reads the ladders only where the card is actually on screen (see useDisplayed). */
function Displayed({ e, wide }: { e: CompanyEntry; wide: boolean }) {
  const [ref, shown] = useDisplayed<HTMLDivElement>();
  return <div ref={ref}>{shown && <Loaded e={e} wide={wide} />}</div>;
}

function Loaded({ e, wide }: { e: CompanyEntry; wide: boolean }) {
  const qs = useShelfHistories(COMPANY_SHELF_NODES);
  const pending = qs.some((q) => q.isPending);
  const allRead = qs.every((q) => !q.isError);
  const root = qs[0].data ?? null;
  const face = qs[1].data ?? null;
  const read = useMemo(
    () => (root || face ? companyShelf({ [COMPANY_SHELF_NODES[0]]: root, [COMPANY_SHELF_NODES[1]]: face }, { companyId: e.companyId, ticker: e.record.ticker }) : null),
    [root, face, e.companyId, e.record.ticker],
  );
  if (pending) return null;
  const t = companyShelfText(e.fold.name, e.record.kind, read, { allRead });
  // Only the lanes with enough days read; with none (and no complete sentence), no fold at all.
  const lanes = read?.lanes.filter((l) => l.state === "shown") ?? [];
  if (!t.text && !lanes.length) return null;
  // One sentence for every change shown that spans a market-wide turnover, the date named once.
  const changed = lanes.filter((l) => !l.change.why && l.change.delta != null);
  // The 30-day shares themselves, labelled by their own windows (framing point 4): a month that holds a turnover is read in two halves.
  // Shares first, then changes; where both say the same of the same dates, one sentence ("…, and so do the changes vs the 30 days before").
  const turnover = turnoverSentences(
    [
      lanes.map((l) => ({ who: `${l.marketLabel} · ${l.nodeLabel}`, ...l.levelTurnovers })),
      lanes.length,
      [`the ${COMPANY_SHELF_WINDOW_DAYS}-day share`, `the ${COMPANY_SHELF_WINDOW_DAYS}-day shares`],
    ],
    [
      changed.map((l) => ({ who: `${l.marketLabel} · ${l.nodeLabel}`, ...l.turnovers })),
      changed.length,
      [`the change vs the ${COMPANY_SHELF_WINDOW_DAYS} days before`, `the changes vs the ${COMPANY_SHELF_WINDOW_DAYS} days before`],
    ],
    [`does the change vs the ${COMPANY_SHELF_WINDOW_DAYS} days before`, `do the changes vs the ${COMPANY_SHELF_WINDOW_DAYS} days before`],
  );
  // The fold's prose with its breaks held (keepTogether); the lanes, their labels and changes, and the notes hold their own.
  return keepTogetherIn(
    <Fold title={FOLD_TITLE} defaultOpen={wide}>
      <div className="space-y-2">
        {t.text && <p className="max-w-[110ch] text-data leading-snug text-text">{t.text}</p>}
        {lanes.length > 0 && <Lanes lanes={lanes} />}
        {turnover && (
          <p className="max-w-[110ch] text-label leading-snug text-text-dim">
            <TurnoverTerm text={turnover} />
          </p>
        )}
        <Notes notes={t.notes} />
        <p className="max-w-[110ch] text-label leading-snug text-text-faint">
          <span className="font-semibold text-text-dim">Limit.</span> {t.limit} <AboutLink entry="signals" />
        </p>
      </div>
    </Fold>
  );
}

function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return keepTogetherIn(
    <ul className="space-y-0.5">
      {notes.map((n) => (
        <li key={n} className="max-w-[110ch] text-micro leading-snug text-text-faint">
          {n}
        </li>
      ))}
    </ul>
  );
}

/** A whole percent; a share that rounds to 0 but is not zero reads "<1%" — "0%" beside a listing on the ladder would read as absent (Amorepacific, Spain · Beauty, 0.1 slots a day). */
const pct0 = (x: number | null | undefined) => (x == null ? "" : x > 0 && x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`);

/** The lane's label with its window — or its own span where it was collected for less — and the days read in it. */
function LaneLabel({ l }: { l: LaneRead }) {
  return keepTogetherIn(
    <>
      {l.marketLabel} <span className="text-text-faint">· {l.nodeLabel}</span>
      <span className="num block text-micro text-text-faint">
        {spanText(l.span.from, l.span.to)}
        {l.days < l.collected ? ` · ${l.days} of ${l.collected} days read` : ""}
      </span>
    </>
  );
}

function Lanes({ lanes }: { lanes: LaneRead[] }) {
  return keepTogetherIn(
    <>
      {/* lg and up: a table. */}
      <table className="hidden w-full border-collapse text-left text-label lg:table">
        <caption className="sr-only">On Amazon, last {COMPANY_SHELF_WINDOW_DAYS} days, by marketplace and list</caption>
        <thead>
          <tr className="border-b border-border align-bottom text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">Market · list</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">
              Share of K-brand slot-days
              <span className="block font-normal normal-case tracking-normal">slots a day</span>
            </th>
            <th scope="col" className="py-1 pr-2 font-semibold">
              vs the {COMPANY_SHELF_WINDOW_DAYS} days before
              <span className="block font-normal normal-case tracking-normal">slots a day · share</span>
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">
              Listings
              <span className="block font-normal normal-case tracking-normal">durable</span>
            </th>
            <th scope="col" className="py-1 pr-2 font-semibold">
              Top listing
              <span className="block font-normal normal-case tracking-normal">of rank-weighted slot-days</span>
            </th>
            <th scope="col" className="py-1 pr-2 font-semibold">Top brand</th>
            <th scope="col" className="py-1 font-semibold">
              Best rank
              <span className="block font-normal normal-case tracking-normal">newest day · top-10 days</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lanes.map((l) => (
            <tr key={`${l.node}|${l.market}`} className="border-b border-border/60 align-top">
              <th scope="row" className="py-1.5 pr-2 font-normal text-text">
                <LaneLabel l={l} />
              </th>
                <>
                  <td className="num py-1.5 pr-2 text-right text-text">
                    {pct0(l.share)} {l.meanSlots != null && <span className="text-text-faint">· {atLeast(l.meanSlots, 1)}</span>}
                  </td>
                  <td className="py-1.5 pr-2">
                    <Change l={l} />
                  </td>
                  <td className="num py-1.5 pr-2 text-right text-text">
                    {atLeast(l.listings)} <span className="text-text-faint">({l.durable})</span>
                  </td>
                  <td className="py-1.5 pr-2">
                    <TopListing l={l} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <TopBrand l={l} />
                  </td>
                  <td className="num py-1.5 text-text-dim">
                    {l.best != null ? `#${l.best} ` : ""}
                    <span className="text-text-faint">· {l.top10Days}</span>
                  </td>
                </>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Below lg: one block per lane. */}
      <ul className="space-y-2 lg:hidden">
        {lanes.map((l) => (
          <li key={`${l.node}|${l.market}`} className="rounded border border-border p-2 text-label">
            <div className="text-text">
              <LaneLabel l={l} />
            </div>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                {/* Breaks only at spaces: at 320 "slot-days" split at its hyphen, and "· ≥15.2 a day" started a line of its own. */}
                <dt className="text-text-faint">
                  Share of <span className="whitespace-nowrap">K-brand</span> <span className="whitespace-nowrap">slot-days</span>
                </dt>
                <dd className="num whitespace-nowrap text-text">
                  {pct0(l.share)} {l.meanSlots != null && <span className="text-text-faint">· {atLeast(l.meanSlots, 1)} a day</span>}
                </dd>
                {l.change.delta != null && (
                  <>
                    <dt className="text-text-faint">vs {COMPANY_SHELF_WINDOW_DAYS} days before</dt>
                    <dd>
                      <Change l={l} />
                    </dd>
                  </>
                )}
                <dt className="text-text-faint">Listings</dt>
                <dd className="num text-text">
                  {atLeast(l.listings)} <span className="whitespace-nowrap text-text-faint">({l.durable} durable)</span>
                </dd>
                <dt className="text-text-faint">Top listing</dt>
                <dd>
                  <TopListing l={l} />
                </dd>
                {l.brands.length > 1 && (
                  <>
                    <dt className="text-text-faint">Top brand</dt>
                    <dd>
                      <TopBrand l={l} />
                    </dd>
                  </>
                )}
                <dt className="text-text-faint">Best rank</dt>
                <dd className="num text-text-dim">
                  {/* The top-10 days on a line of their own, as the change's dates are: at 320 "· 30 top-10 days" wrapped and the "·" began the line. */}
                  {l.best != null && `#${l.best}`}
                  <span className="block whitespace-nowrap text-text-faint">{l.top10Days} top-10 days</span>
                </dd>
              </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The change where it passes its gates; otherwise a blank cell. */
function Change({ l }: { l: LaneRead }) {
  const c = l.change;
  const tone = laneChangeTone(l);
  if (c.why || c.delta == null) return null;
  return keepTogetherIn(
    <span>
      {/* The pair on one line: at 320 "flat (−0.2) ·" ended a line and "−1pp" began the next. */}
      <span className="whitespace-nowrap">
        <span className={`num font-semibold ${TONE_TEXT[tone]}`}>{slotChange(c.delta)}</span>
        {c.sharePp != null && <span className="num text-text-faint"> · {formatPp(c.sharePp, 0)}</span>}
      </span>
      {l.prior && <span className="num block text-micro text-text-faint">vs {spanText(l.prior.from, l.prior.to)}</span>}
    </span>
  );
}

function TopListing({ l }: { l: LaneRead }) {
  const t = l.topListing;
  if (!t) return null;
  const url = productUrl(l.market, t.asin);
  const title = `${t.title ?? t.asin} · ${t.brand} · on ${t.days} of ${l.days} days read${t.censored ? " · on the list since the first banked day" : ""}`;
  // One listing: worded from the floored count beside it ("≥1"), never "the only listing".
  // "listing seen" kept whole: at 390 "seen" sat alone on the last line.
  const value = t.single ? (
    <>
      the one titled <span className="whitespace-nowrap">listing seen</span>
    </>
  ) : t.bound ? (
    `≤${pct0(t.share)}`
  ) : (
    `${pct0(t.share)}`
  );
  const qual = t.single || t.bound ? "" : "among titled";
  const body = (
    <>
      <span className="num text-text">{value}</span>
      {qual && <span className="text-text-faint"> {qual}</span>}
    </>
  );
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer" title={title} className="hover:underline">
      {body}
    </a>
  ) : (
    <span title={title}>{body}</span>
  );
}

function TopBrand({ l }: { l: LaneRead }) {
  if (l.brands.length < 2) return <span className="text-text-faint">one brand</span>;
  if (!l.topBrand) return <span className="text-text-faint" title={l.brands.join(", ")}>two tied at the top</span>;
  return (
    <span title={`Of the company's slot-days on this lane: ${l.brands.join(", ")}`}>
      <span className="text-text">{l.topBrand.brand}</span> <span className="num text-text-dim">{pct0(l.topBrand.share)}</span>
    </span>
  );
}
