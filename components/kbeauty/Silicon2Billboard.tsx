"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  SILICON2_FIRST_QUARTER,
  SILICON2_LAST_YEAR,
  SILICON2_PERIODS,
  SILICON2_SOURCE,
  allPeriods,
  brandTrajectory,
  silicon2Universe,
  type RankedBrand,
  type Silicon2Period,
} from "@/lib/kbeauty/silicon2Ranking";
import { buildIndex, exposureOf, resolveBrand } from "@/lib/kbeauty/bridge";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import type { BrandResolution, Expression } from "@/lib/kbeauty/types";
import { EXPRESSION_CHIP, ownerEstablished, railShadow } from "@/lib/kbeauty/signal";
import { ExposureTicker } from "./ExposureTicker";
import { BrandName, CompanyName } from "./ReferenceLinks";
import { todayIso } from "@/lib/kbeauty/localDate";

/**
 * Silicon2 "Top 10 Brands by Year" — the same table Silicon2 publishes, with
 * the one thing their slide omits: WHO OWNS EACH BRAND.
 *
 * Presentation is deliberately unified around a single hierarchy —
 * BRAND is the ranked entity, COMPANY is its attribution — and the two are
 * never conflated in a label. The same data is offered through two lenses:
 *   · By brand   — the ranking as published, with a parent chip on every cell.
 *   · By company — the roll-up: how many top-10 slots each parent holds, which
 *                  is what turns a brand table into a position.
 *
 * The measure is Silicon2's distribution scale, NOT an Amazon rank and NOT
 * market share. That is stated in the header so the two never get read as one.
 */

const MOVE: Record<RankedBrand["move"], { glyph: string; cls: string }> = {
  up: { glyph: "▲", cls: "text-up" },
  down: { glyph: "▼", cls: "text-down" },
  flat: { glyph: "–", cls: "text-text-faint" },
  // The first period has nothing to move against: no glyph at all.
  baseline: { glyph: "", cls: "" },
  // Entering the top ten is a move up, as leaving it is a move down.
  new: { glyph: "NEW", cls: "text-up font-semibold" },
  reentry: { glyph: "RE", cls: "text-up" },
};


/** Nothing to subscribe to: the date is read once per mount (see `today`). */
const noSubscription = () => () => {};

export function Silicon2Billboard({ onSelect }: { onSelect?: (symbol: string) => void }) {
  const [lens, setLens] = useState<"brand" | "company">("brand");

  const idx = useMemo(() => buildIndex(KBEAUTY_COMPANIES), []);
  // Ownership as of TODAY, exactly as the Universe panel resolves it. This
  // was a dead ternary pinned to 2026-07-25, the date the map's Silicon2 rows
  // were verified: every mark here would have kept that day's owner through
  // any sale or listing after it, while a blue ticker claims the brand can be
  // bought today. The ranking itself does not move with this date — it is
  // Silicon2's own table through 2Q26 — only who owns each brand does.
  //
  // Read in the browser only (null on the server and through hydration):
  // this view's page is prerendered at build time, so a date read during
  // render baked the BUILD date's owners — a blue ticker among them — into
  // the HTML, to be served as today's until the next deploy and then
  // corrected only after hydration. Until the date is known, no owner is
  // shown at all.
  const today = useSyncExternalStore(noSubscription, todayIso, () => null);

  // Open on the LATEST period. Six columns run ~1,780px inside a horizontal
  // scroller, so at 1280 the newest column — the one a reader came for — began
  // off-screen and needed a scroll to find, while 2022 sat in view. Scroll to
  // the right edge once per lens change, and again once the date is known: on
  // a direct load (refresh, a shared link) the owners resolve only after
  // hydration (`today`, above), and their chips widen the table after the
  // first scroll had measured it narrower — the page opened on 2022. History
  // then scrolls back. Layout effect so it lands before paint, with the
  // SSR-safe fallback since this component can render on the server.
  const scroller = useRef<HTMLDivElement>(null);
  const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
  useIsoLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth - el.clientWidth;
  }, [lens, today]);

  /** brand → resolution, computed once the date is known; null until then. */
  const resolved = useMemo(() => {
    if (today === null) return null;
    const m = new Map<string, BrandResolution | null>();
    for (const b of silicon2Universe()) m.set(b, resolveBrand(idx, b, today));
    return m;
  }, [idx, today]);

  const periods = useMemo(() => allPeriods(), []);

  /** Company roll-up across all periods (none until owners are resolved). */
  const companies = useMemo(() => {
    if (resolved === null) return [];
    const acc = new Map<
      string,
      {
        key: string;
        name: string;
        ticker?: string;
        expression: Expression | null;
        /** Named when `expression` is ipo_pending because an ANCESTOR filed. */
        pendingViaName?: string;
        readThrough?: NonNullable<BrandResolution["readThrough"]>;
        brands: Set<string>;
      }
    >();
    for (const b of silicon2Universe()) {
      const r = resolved.get(b) ?? null;
      const key = r?.company.id ?? "__unmapped";
      const e = acc.get(key) ?? {
        key,
        name: r?.company.nameEn ?? "Parent not established",
        // Own ticker only — see the note in the matrix cell.
        ticker: exposureOf(r).ticker,
        // No resolution = the "Parent not established" group, which is a
        // state with a meaning, not an absence of one.
        expression: r ? r.expression : "unresolved",
        pendingViaName: r?.pendingVia?.nameEn,
        readThrough: [] as NonNullable<BrandResolution["readThrough"]>,
        brands: new Set<string>(),
      };
      e.brands.add(b);
      // UNION across the company's brands, not "whichever brand sorted first".
      // Read-throughs are now scoped per brand, so keeping the first brand's
      // set put Kolmar's Beauty-of-Joseon row on a company row listing TIRTIR
      // and Round Lab too — reassembling at the company level exactly the
      // fan-out the scoping removed one layer down.
      for (const rt of r?.readThrough ?? []) {
        const k = `${rt.companyId}|${rt.relation}|${rt.from ?? ""}|${rt.to ?? ""}`;
        if (!e.readThrough!.some((x) => `${x.companyId}|${x.relation}|${x.from ?? ""}|${x.to ?? ""}` === k))
          e.readThrough!.push(rt);
      }
      acc.set(key, e);
    }
    return [...acc.values()]
      .map((c) => {
        const perPeriod = SILICON2_PERIODS.map((p) => {
          const ranks = periods
            .find((x) => x.period === p)!
            .brands.filter((rb) => c.brands.has(rb.brand))
            .map((rb) => rb.rank)
            .sort((a, b) => a - b);
          return { period: p, ranks };
        });
        const latest = perPeriod[perPeriod.length - 1].ranks;
        return { ...c, perPeriod, latestSlots: latest.length, best: latest[0] ?? 99 };
      })
      // An owner that is not established is not a company row: its brands keep their ranks in the brand lens.
      .filter((c) => c.key !== "__unmapped" && c.expression !== "unresolved")
      .sort((a, b) => b.latestSlots - a.latestSlots || a.best - b.best);
  }, [resolved, periods]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-sm font-semibold text-text">Top 10 Brands by Year</h2>
          <span className="text-label uppercase tracking-wider text-text-faint">
            Source · {SILICON2_SOURCE.company} {SILICON2_SOURCE.ticker} IR
          </span>
        </div>
        <p className="mt-0.5 text-data leading-snug text-text-dim">
          Ranked by <b className="text-text">Silicon2 distribution scale</b> — not an Amazon rank and
          not market share. {silicon2Universe().length} brands · full years {SILICON2_PERIODS[0]}–{SILICON2_LAST_YEAR}, then quarters
          to {SILICON2_PERIODS[SILICON2_PERIODS.length - 1]}; an arrow into {SILICON2_FIRST_QUARTER} sets a quarter’s rank against{" "}
          {SILICON2_LAST_YEAR}’s. Movement is derived from the ranks themselves, so an arrow can never disagree with the table it
          describes.
        </p>

        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setLens("brand")}
            className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider ${lens === "brand" ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
          >
            By brand
          </button>
          <button
            type="button"
            onClick={() => setLens("company")}
            className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider ${lens === "company" ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"}`}
          >
            By company{resolved && ` · ${companies.length}`}
          </button>
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
        {lens === "brand" ? (
          <table className="w-full border-collapse text-data">
            <thead className="sticky top-0 z-[1] bg-panel-2">
              {/* Dim, not faint: faint falls under 4.5:1 on a full panel-2 (globals.css). */}
              <tr className="border-b border-border text-meta uppercase tracking-wider text-text-dim">
                <th className="w-8 px-2 py-1.5 text-right">#</th>
                {SILICON2_PERIODS.map((p) => (
                  <th key={p} className="px-2 py-1.5 text-left">
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((rank) => (
                <tr key={rank} className="border-b border-border/30">
                  <td className="num px-2 py-1 text-right text-xs font-semibold text-text-dim">
                    {rank}
                  </td>
                  {periods.map(({ period, brands }) => {
                    const rb = brands[rank - 1];
                    const known = resolved !== null;
                    const res = resolved?.get(rb.brand) ?? null;
                    // ONLY the company's OWN ticker. `res.tickers` also carries
                    // read-through (ODM/distributor) tickers, and rendering one
                    // here would show an unlisted owner as though it were
                    // listed — under its manufacturer's code. ODM links are
                    // manufacturing margin, never ownership.
                    const { ticker, via } = known ? exposureOf(res) : { ticker: undefined, via: undefined };
                    const owned = known && ownerEstablished(res);
                    const rail = owned && res ? railShadow(res.expression) : undefined;
                    return (
                      <td
                        key={period}
                        className={`px-2 py-1 align-top ${ticker && onSelect ? "cursor-pointer hover:bg-panel-2/60" : ""}`}
                        style={{ boxShadow: rail }}
                        onClick={ticker && onSelect ? () => onSelect(ticker) : undefined}
                      >
                        <div className="flex items-baseline gap-1">
                          <BrandName brand={rb.brand} className="font-semibold text-text" />
                          <span className={`num text-label ${MOVE[rb.move].cls}`}>
                            {MOVE[rb.move].glyph}
                            {rb.delta != null && rb.delta !== 0 && Math.abs(rb.delta)}
                          </span>
                        </div>
                        <div className="mt-px flex items-baseline gap-1 text-meta">
                          {!known ? (
                            // Owner not resolved yet (see `today`): hold the
                            // line's height, claim nothing.
                            <span aria-hidden>&nbsp;</span>
                          ) : owned && res ? (
                            <>
                              <CompanyName id={res.company.id} className="truncate text-text-faint">
                                {res.company.nameEn}
                              </CompanyName>
                              {ticker ? (
                                <ExposureTicker ticker={ticker} via={via} />
                              ) : (
                                <span
                                  className={`rounded-full border px-1 ${EXPRESSION_CHIP[res.expression].cls}`}
                                  // An inherited pending state names its filer:
                                  // Craver's own declared state is "listing
                                  // reported", and a bare chip here reads as
                                  // though Craver were the one that filed.
                                  title={
                                    res.pendingVia
                                      ? `${res.pendingVia.nameEn} is the entity preparing to list, not ${res.company.nameEn}.`
                                      : EXPRESSION_CHIP[res.expression].title
                                  }
                                >
                                  {EXPRESSION_CHIP[res.expression].short}
                                  {res.pendingVia && ` · via ${res.pendingVia.nameEn}`}
                                </span>
                              )}
                            </>
                          ) : (
                            // No established owner: the brand and its rank only.
                            <span aria-hidden>&nbsp;</span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <ul>
            {companies.map((c) => {
              const rail = railShadow(c.expression);
              return (
                <li
                  key={c.key}
                  className={`border-b border-border/50 px-4 py-2 ${c.ticker && onSelect ? "cursor-pointer hover:bg-panel-2/50" : ""}`}
                  style={{ boxShadow: rail }}
                  onClick={c.ticker && onSelect ? () => onSelect(c.ticker!) : undefined}
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="num w-6 text-right text-sm font-semibold text-text">
                      {c.latestSlots}
                    </span>
                    <span className="text-meta uppercase tracking-wider text-text-faint">
                      of top 10
                    </span>
                    {c.key === "__unmapped" ? (
                      <span className="text-sm font-semibold text-text">{c.name}</span>
                    ) : (
                      <CompanyName id={c.key} className="text-sm font-semibold text-text">
                        {c.name}
                      </CompanyName>
                    )}
                    {c.ticker && <span className="num text-data text-tradable">{c.ticker}</span>}
                    {c.expression && (
                      <span
                        className={`rounded-full border px-1.5 py-px text-meta font-semibold ${EXPRESSION_CHIP[c.expression].cls}`}
                        title={
                          c.pendingViaName
                            ? `${c.pendingViaName} is the entity preparing to list, not ${c.name}.`
                            : EXPRESSION_CHIP[c.expression].title
                        }
                      >
                        {EXPRESSION_CHIP[c.expression].label}
                        {c.pendingViaName && ` · via ${c.pendingViaName}`}
                      </span>
                    )}
                  </div>
                  {/* Read-through is shown SEPARATELY and labelled, never as the
                      company's own ticker — it is manufacturing/distribution
                      margin, not brand ownership. */}
                  {!c.ticker && c.readThrough?.length ? (
                    <div className="mt-0.5 flex flex-col gap-px">
                      {c.readThrough.map((rt) => {
                        // Only a disclosed relation with a stated scope is a filed fact; the others are in the Reference.
                        if (!rt.disclosed || !(rt.brands?.length || rt.skus?.length)) return null;
                        const via = KBEAUTY_COMPANIES.find((x) => x.id === rt.companyId);
                        if (!via?.ticker) return null;
                        const label =
                          rt.relation === "equity_stake"
                            ? `equity stake ${rt.stakePct}%${rt.consolidated === false ? " · equity-method (net income only, not revenue)" : ""}`
                            : rt.relation === "odm"
                              ? "manufactures for it (manufacturing margin)"
                              : "distributes it (distribution margin)";
                        // This row lists ALL of the owner's ranked brands, so a
                        // relation disclosed for one of them must print which —
                        // otherwise the scope is lost at exactly the level
                        // where the reader is most likely to generalise it.
                        const scope = [rt.brands?.join(", "), rt.skus?.join(", ")]
                          .filter(Boolean)
                          .join(" — ");
                        return (
                          <p key={`${rt.companyId}-${rt.relation}-${rt.from ?? ""}-${rt.to ?? ""}`} className="text-label text-text-dim">
                            <span className="text-text-faint">via</span> <CompanyName id={via.id}>{via.nameEn}</CompanyName>{" "}
                            <span className="num text-tradable">{via.ticker}</span>
                            <span className="text-text-faint"> — {label}</span>
                            <span className="text-text-faint">
                              {" · "}
                              <span className="text-text-dim">{scope}</span>
                              {" only"}
                            </span>
                          </p>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Slots held per period — the trajectory Silicon2's slide doesn't show. */}
                  <div className="mt-1.5 grid grid-cols-5 gap-1">
                    {c.perPeriod.map(({ period, ranks }) => (
                      <div key={period} className="rounded border border-border/60 bg-panel-2/40 px-1.5 py-1">
                        <div className="text-micro uppercase tracking-wider text-text-faint">
                          {period}
                        </div>
                        <div className="num text-xs font-semibold text-text">{ranks.length}</div>
                        <div className="num text-meta text-text-dim">
                          {ranks.length ? ranks.map((r) => `#${r}`).join(" ") : " "}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-label text-text-dim">
                    {[...c.brands].sort().map((b) => (
                      <span key={b}>
                        <BrandName brand={b} />
                        <span className="num text-text-faint">
                          {" "}
                          {brandTrajectory(b)
                            .map((r) => (r ? `${r}` : "·"))
                            .join("→")}
                        </span>
                      </span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
