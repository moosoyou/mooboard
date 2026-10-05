"use client";

import { useMemo } from "react";
import type { CompanyEntry } from "@/lib/kbeauty/companyFold";
import { COMPANY_SHELF_WINDOW_DAYS, companyShelf, type LaneRead } from "@/lib/kbeauty/companyShelf";
import { DURABLE_RESIDENCY } from "@/lib/kbeauty/history";
import { MIN_HISTORY_DAYS } from "@/lib/kbeauty/historyNodes";
import { productUrl } from "@/lib/kbeauty/marketplaces";
import { ROOT_NODE_KEY } from "@/lib/kbeauty/nodes";
import { slots } from "@/lib/kbeauty/overviewText";
import { companyShelfText, laneChangeTone } from "@/lib/kbeauty/signalsText";
import { formatPp } from "@/lib/kbeauty/tradeFormat";
import { dayMonthLabel } from "@/lib/kbeauty/tradePeriods";
import { useShelfHistories } from "@/lib/kbeauty/useShelfHistory";
import { AboutLink } from "./ReferenceLinks";
import { CautionChip, TONE_TEXT, useDisplayed } from "./SignalBits";

/**
 * On Amazon · last 30 days (Release 2, R2.1) — one listed company's read of
 * the Amazon ladders, lane by lane: its share of attributed K-brand slots and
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
 */

/** The two ladders the read covers (Beauty and Facial skin care), as the limit line says. */
const COMPANY_SHELF_NODES = [ROOT_NODE_KEY, "beauty/face"] as const;

export function CompanyShelf({ e }: { e: CompanyEntry }) {
  const kind = e.record.kind;
  if (kind === "odm" || kind === "distributor") {
    const t = companyShelfText(e.fold.name, kind, null);
    return (
      <div>
        <p className="max-w-[110ch] text-label leading-snug text-text-dim">{t.text}</p>
        <Notes notes={t.notes} />
      </div>
    );
  }
  return <Displayed e={e} />;
}

/** Reads the ladders only where the card is actually on screen (see useDisplayed). */
function Displayed({ e }: { e: CompanyEntry }) {
  const [ref, shown] = useDisplayed<HTMLDivElement>();
  return <div ref={ref}>{shown && <Loaded e={e} />}</div>;
}

function Loaded({ e }: { e: CompanyEntry }) {
  const qs = useShelfHistories(COMPANY_SHELF_NODES);
  const pending = qs.some((q) => q.isPending);
  const failed = COMPANY_SHELF_NODES.filter((_, i) => qs[i].isError);
  const root = qs[0].data ?? null;
  const face = qs[1].data ?? null;
  const read = useMemo(
    () => (root || face ? companyShelf({ [COMPANY_SHELF_NODES[0]]: root, [COMPANY_SHELF_NODES[1]]: face }, { companyId: e.companyId, ticker: e.record.ticker }) : null),
    [root, face, e.companyId, e.record.ticker],
  );
  if (pending) return <p className="text-label text-text-dim">Reading the Amazon ladders…</p>;
  const t = companyShelfText(e.fold.name, e.record.kind, read);
  return (
    <div className="space-y-2">
      {failed.length > 0 && (
        <p className="text-label text-caution">
          Couldn’t read the {failed.map((k) => (k === ROOT_NODE_KEY ? "Beauty" : "Facial skin care")).join(" and ")} ladder — a failed read, not an absence; its lanes are not shown.
        </p>
      )}
      <p className="max-w-[110ch] text-data leading-snug text-text">{t.text}</p>
      {read && read.lanes.length > 0 && (
        <>
          <Lanes lanes={read.lanes} />
          <p className="max-w-[110ch] text-micro leading-snug text-text-faint">
            Share: of attributed K-brand slot-days. Durable: charted on at least {Math.round(DURABLE_RESIDENCY * 100)}% of the days read and on the newest. Top listing: its share of
            the company’s rank-weighted slot-days (weight 101 − rank); “≤” is an upper bound, held because it outranked every untitled slot on every day read, otherwise it is a
            share among titled listings. The change needs {MIN_HISTORY_DAYS} days read in each window, no reshuffle between them and steady untitled slots.
          </p>
        </>
      )}
      <Notes notes={t.notes} />
      <p className="max-w-[110ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {t.limit} <AboutLink entry="signals" />
      </p>
    </div>
  );
}

function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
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
const pct0 = (x: number | null | undefined) => (x == null ? "—" : x > 0 && x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`);

function Lanes({ lanes }: { lanes: LaneRead[] }) {
  return (
    <>
      {/* lg and up: a table. */}
      <table className="hidden w-full border-collapse text-left text-label lg:table">
        <caption className="sr-only">On Amazon, last {COMPANY_SHELF_WINDOW_DAYS} days, by marketplace and ladder</caption>
        <thead>
          <tr className="border-b border-border align-bottom text-micro uppercase tracking-wider text-text-faint">
            <th scope="col" className="py-1 pr-2 font-semibold">Market · ladder</th>
            <th scope="col" className="py-1 pr-2 text-right font-semibold">
              Share of K-brand slots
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
              <span className="block font-normal normal-case tracking-normal">of rank-weighted presence</span>
            </th>
            <th scope="col" className="py-1 pr-2 font-semibold">Top brand</th>
            <th scope="col" className="py-1 pr-2 font-semibold">
              Best rank
              <span className="block font-normal normal-case tracking-normal">newest day · top-10 days</span>
            </th>
            <th scope="col" className="py-1 font-semibold">Days read</th>
          </tr>
        </thead>
        <tbody>
          {lanes.map((l) => (
            <tr key={`${l.node}|${l.market}`} className="border-b border-border/60 align-top">
              <th scope="row" className="py-1.5 pr-2 font-normal text-text">
                {l.marketLabel} <span className="text-text-faint">· {l.nodeLabel}</span>
              </th>
              {l.state === "held" ? (
                <td colSpan={6} className="py-1.5 pr-2 text-text-faint">
                  held: {l.days} {l.days === 1 ? "day" : "days"} read — a lane is read from {MIN_HISTORY_DAYS}
                </td>
              ) : (
                <>
                  <td className="num py-1.5 pr-2 text-right text-text">
                    {pct0(l.share)} <span className="text-text-faint">· {l.meanSlots?.toFixed(1) ?? "—"}</span>
                  </td>
                  <td className="py-1.5 pr-2">
                    <Change l={l} />
                  </td>
                  <td className="num py-1.5 pr-2 text-right text-text">
                    {l.listings} <span className="text-text-faint">({l.durable})</span>
                  </td>
                  <td className="py-1.5 pr-2">
                    <TopListing l={l} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <TopBrand l={l} />
                  </td>
                  <td className="num py-1.5 pr-2 text-text-dim">
                    {l.best != null ? `#${l.best}` : "—"} <span className="text-text-faint">· {l.top10Days}</span>
                  </td>
                </>
              )}
              <td className="py-1.5">
                <Days l={l} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Below lg: one block per lane. */}
      <ul className="space-y-2 lg:hidden">
        {lanes.map((l) => (
          <li key={`${l.node}|${l.market}`} className="rounded border border-border p-2 text-label">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-text">
                {l.marketLabel} <span className="text-text-faint">· {l.nodeLabel}</span>
              </span>
              <Days l={l} />
            </div>
            {l.state === "held" ? (
              <p className="mt-0.5 text-text-faint">
                held: {l.days} {l.days === 1 ? "day" : "days"} read — a lane is read from {MIN_HISTORY_DAYS}
              </p>
            ) : (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <dt className="text-text-faint">Share of K slots</dt>
                <dd className="num text-text">
                  {pct0(l.share)} <span className="text-text-faint">· {l.meanSlots?.toFixed(1) ?? "—"} a day</span>
                </dd>
                <dt className="text-text-faint">vs {COMPANY_SHELF_WINDOW_DAYS} days before</dt>
                <dd>
                  <Change l={l} />
                </dd>
                <dt className="text-text-faint">Listings</dt>
                <dd className="num text-text">
                  {l.listings} <span className="text-text-faint">({l.durable} durable)</span>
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
                  {l.best != null ? `#${l.best}` : "—"} <span className="text-text-faint">· {l.top10Days} top-10 days</span>
                </dd>
              </dl>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Change({ l }: { l: LaneRead }) {
  const c = l.change;
  const tone = laneChangeTone(l);
  if (c.why) {
    const word = c.why === "not_collected" ? "not collected" : "not comparable";
    return (
      <span className={TONE_TEXT[tone]} title={c.detail ?? undefined}>
        {word}
        {c.detail && <span className="block text-micro text-text-faint">{c.detail}</span>}
      </span>
    );
  }
  return (
    <span>
      <span className={`num font-semibold ${TONE_TEXT[tone]}`}>{c.delta != null ? slots(c.delta) : "—"}</span>
      {c.sharePp != null && <span className="num text-text-faint"> · {formatPp(c.sharePp, 0)}</span>}
    </span>
  );
}

function TopListing({ l }: { l: LaneRead }) {
  const t = l.topListing;
  if (!t) return <span className="text-text-faint">—</span>;
  const url = productUrl(l.market, t.asin);
  const title = `${t.title ?? t.asin} · ${t.brand} · on ${t.days} of ${l.days} days read${t.censored ? " · on the ladder since the first banked day" : ""}`;
  const value = t.single ? "the only listing" : t.bound ? `≤${pct0(t.share)}` : `${pct0(t.share)}`;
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

function Days({ l }: { l: LaneRead }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="num text-text-dim" title={`${l.days} days read of ${l.collected} collected, ${dayMonthLabel(l.window.from)} – ${dayMonthLabel(l.window.to)}`}>
        {/* Under the coverage bar the count is the amber chip itself; printed twice it would read as two facts. */}
        {!l.cautions.some((c) => c.kind === "coverage") && `${l.days} of ${l.collected} `}
        <span className="text-text-faint">to {dayMonthLabel(l.window.to)}</span>
      </span>
      {l.cautions.map((c) => (
        <CautionChip key={c.kind} label={c.label} title={c.title} />
      ))}
    </span>
  );
}
