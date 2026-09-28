"use client";

import { useMemo, useState } from "react";
import { useEarningsCalendar, useIpoCalendar, useProfiles, useQuotes } from "@/lib/hooks";
import { usePortfolio } from "@/lib/usePortfolio";
import { buildEarningsDisplayMeta } from "@/lib/calendarDisplay";
import { shortCompanyName } from "@/lib/format";
import type { EarningsEvent, IpoEvent } from "@/lib/types";

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type CalendarDayEvent = {
  symbol: string;
  meta: string;
  timingLabel?: string;
  estimateLabel?: string;
  sourceLabel?: string;
  confidenceLabel?: string;
};

export function CalendarPanel({ onSelect }: { onSelect: (s: string) => void }) {
  const [tab, setTab] = useState<"earnings" | "ipo">("earnings");
  const [offset, setOffset] = useState(0); // months from current
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const grid = useMemo(() => {
    const base = new Date();
    base.setDate(1);
    base.setMonth(base.getMonth() + offset);
    const year = base.getFullYear();
    const month = base.getMonth();
    const startDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const weeks = Math.ceil((startDow + daysInMonth) / 7);
    const start = new Date(year, month, 1 - startDow);
    const cells: Date[] = [];
    for (let i = 0; i < weeks * 7; i++)
      cells.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    return { base, month, cells, from: iso(cells[0]), to: iso(cells[cells.length - 1]) };
  }, [offset]);

  const earnings = useEarningsCalendar(grid.from, grid.to);
  const ipos = useIpoCalendar(grid.from, grid.to);
  const activeQuery = tab === "earnings" ? earnings : ipos;
  const loading = activeQuery.isLoading;
  // /api/calendar 500s rather than serve mock or silently truncated rows, so
  // an error must read as "couldn't load" — an empty grid would read as a
  // quiet month. Errored data (even a stale earlier success) is not shown.
  const failed = activeQuery.isError;

  // `meta` is the per-row detail WITHOUT the leading ticker (the ticker is shown
  // separately). Earnings carries timing/EPS only — the company name is resolved
  // lazily per open day (Finnhub's earnings feed has no name); IPOs already carry
  // a name in `meta`.
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDayEvent[]>();
    const seen = new Set<string>(); // dedupe Finnhub's occasional repeat rows
    const push = (date: string, event: CalendarDayEvent) => {
      if (!date || !event.symbol) return;
      const dedupeKey = `${date}|${event.symbol}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      if (!map.has(date)) map.set(date, []);
      map.get(date)!.push(event);
    };
    if (tab === "earnings") {
      (earnings.data ?? []).forEach((e: EarningsEvent) => {
        const meta = buildEarningsDisplayMeta(e);
        push(e.date, {
          symbol: e.symbol,
          meta: meta.summary,
          timingLabel: meta.timingLabel,
          estimateLabel: meta.estimateLabel,
          sourceLabel: meta.sourceLabel,
          confidenceLabel: meta.confidenceLabel,
        });
      });
    } else {
      (ipos.data ?? []).forEach((e: IpoEvent) =>
        push(e.date, {
          symbol: e.symbol || e.name.slice(0, 6),
          meta: `${e.name} · ${e.exchange}${e.priceRange ? ` · $${e.priceRange}` : ""}`,
        }),
      );
    }
    return map;
  }, [tab, earnings.data, ipos.data]);

  // Resolve company names only for the open day's earnings tickers (cached).
  const daySymbols = useMemo(
    () => (selectedDate && tab === "earnings" ? (byDate.get(selectedDate) ?? []).map((ev) => ev.symbol) : []),
    [selectedDate, tab, byDate],
  );
  const dayProfiles = useProfiles(daySymbols);
  const portfolio = usePortfolio();
  const portfolioSymbols = useMemo(
    () => [...new Set(portfolio.holdings.map((h) => h.symbol))],
    [portfolio.holdings],
  );
  const portfolioQuotes = useQuotes(portfolioSymbols);
  const heldWeightBySymbol = useMemo(() => {
    const quotes = new Map((portfolioQuotes.data ?? []).map((q) => [q.symbol, q]));
    const rows = portfolio.holdings.map((holding) => {
      const q = quotes.get(holding.symbol);
      const price = q && q.price > 0 ? q.price : 0;
      return { symbol: holding.symbol, value: price * holding.shares };
    });
    const total = rows.reduce((sum, row) => sum + row.value, 0);
    return new Map(rows.map((row) => [row.symbol, total > 0 && row.value > 0 ? row.value / total : 0]));
  }, [portfolio.holdings, portfolioQuotes.data]);

  const todayIso = iso(new Date());

  return (
    <div className="relative flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-2">
        <button
          onClick={() => setOffset((o) => o - 1)}
          className="rounded border border-border px-2 py-0.5 text-xs text-text-dim hover:border-border-strong hover:text-text"
        >
          ◀
        </button>
        <span className="num min-w-[150px] text-center text-sm font-semibold text-text">
          {grid.base.toLocaleString("en-US", { month: "long", year: "numeric" })}
        </span>
        <button
          onClick={() => setOffset((o) => o + 1)}
          className="rounded border border-border px-2 py-0.5 text-xs text-text-dim hover:border-border-strong hover:text-text"
        >
          ▶
        </button>
        {offset !== 0 && (
          <button
            onClick={() => setOffset(0)}
            className="rounded px-2 py-0.5 text-data text-accent hover:text-accent/80"
          >
            Today
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Tab active={tab === "earnings"} onClick={() => setTab("earnings")}>
            Earnings
          </Tab>
          <Tab active={tab === "ipo"} onClick={() => setTab("ipo")}>
            IPOs
          </Tab>
          {loading && <span className="ml-2 text-label text-text-faint">loading…</span>}
        </div>
      </div>

      {failed ? (
        // Couldn't load ≠ nothing scheduled: the grid is replaced, not left
        // empty, so a failed month can never pass for a quiet one (same
        // discipline as the pipeline and universe-change panes).
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
          <p className="text-xs text-text-dim">
            Couldn&apos;t load the {tab === "earnings" ? "earnings" : "IPO"} calendar right now.
          </p>
          <p className="mt-1 text-data text-text-faint">
            {/* One template string: split across JSX text + entities, the
                space before "this month" was dropped at compile time. */}
            {`The Finnhub feed failed or came back incomplete — this isn’t “no ${
              tab === "earnings" ? "reports" : "IPOs"
            } this month”.`}
          </p>
          <button
            onClick={() => activeQuery.refetch()}
            disabled={activeQuery.isFetching}
            className="mt-3 rounded border border-border px-2.5 py-1 text-label uppercase tracking-wider text-text-dim hover:border-border-strong hover:text-text disabled:opacity-50"
          >
            {activeQuery.isFetching ? "Retrying…" : "↻ Retry"}
          </button>
        </div>
      ) : (
        <>
          {/* Weekday header */}
          <div className="grid grid-cols-7 border-b border-border">
            {WEEKDAYS.map((w) => (
              <div key={w} className="px-2 py-1 text-label uppercase tracking-wider text-text-faint">
                {w}
              </div>
            ))}
          </div>

          {/* Grid */}
          <div
            className="grid flex-1 grid-cols-7 gap-px overflow-y-auto bg-border"
            style={{ gridAutoRows: "minmax(0, 1fr)" }}
          >
            {grid.cells.map((d) => {
              const key = iso(d);
              const inMonth = d.getMonth() === grid.month;
              const isToday = key === todayIso;
              const events = byDate.get(key) ?? [];
              const hasEvents = events.length > 0;
              return (
                <div
                  key={key}
                  onClick={() => hasEvents && setSelectedDate(key)}
                  aria-current={isToday ? "date" : undefined}
                  className={`relative flex min-h-[84px] flex-col gap-0.5 overflow-hidden p-1.5 ${
                    isToday
                      ? "bg-accent/10 ring-1 ring-inset ring-accent/50"
                      : inMonth
                        ? "bg-panel"
                        : "bg-panel/40"
                  } ${hasEvents ? "cursor-pointer hover:bg-panel-2/60" : ""}`}
                >
                  <div
                    className={`num text-data ${
                      isToday
                        ? "inline-flex h-5 w-5 items-center justify-center self-start rounded-full bg-accent font-bold text-black"
                        : inMonth
                          ? "text-text-dim"
                          : "text-text-faint"
                    }`}
                  >
                    {d.getDate()}
                  </div>
                  <div className="flex flex-col gap-0.5 overflow-hidden">
                    {events.slice(0, 4).map((ev, i) => (
                      <button
                        key={`${ev.symbol}-${i}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(ev.symbol);
                        }}
                        title={`${ev.symbol}${ev.meta ? ` · ${ev.meta}` : ""}`}
                        aria-label={`${ev.symbol}${ev.meta ? ` · ${ev.meta}` : ""}`}
                        className={`num truncate rounded border-l-2 px-1 py-0.5 text-left text-label font-semibold hover:brightness-110 ${
                          tab === "ipo"
                            ? "border-accent bg-accent/15 text-accent"
                            : "border-accent-2 bg-accent-2/15 text-accent-2"
                        }`}
                      >
                        {ev.symbol}
                      </button>
                    ))}
                    {events.length > 4 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(key);
                        }}
                        className="px-1 text-left text-label font-medium text-text-dim hover:text-text"
                      >
                        +{events.length - 4} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Day detail overlay */}
      {selectedDate && !failed && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setSelectedDate(null)}
        >
          <div
            className="flex max-h-[80%] w-full max-w-md flex-col overflow-hidden rounded-lg border border-border-strong bg-panel shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-sm font-semibold text-text">
                {new Date(selectedDate + "T00:00:00").toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
                <span className="num ml-2 text-data text-text-faint">
                  {(byDate.get(selectedDate) ?? []).length} {tab === "ipo" ? "IPOs" : "earnings"}
                </span>
              </span>
              <button
                onClick={() => setSelectedDate(null)}
                className="text-text-faint hover:text-text"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {(byDate.get(selectedDate) ?? []).map((ev, i) => {
                // Earnings: concise company name (truncates) + the estimate in a
                // protected span so timing/EPS is never cut off. IPOs already
                // carry their detail in `meta`.
                const name = tab === "earnings" ? shortCompanyName(dayProfiles.data?.[ev.symbol]?.name) : "";
                const heldWeight = heldWeightBySymbol.get(ev.symbol) ?? 0;
                const heldLabel = heldWeight > 0 ? `${Math.round(heldWeight * 100)}% held weight` : "";
                return (
                  <button
                    key={`${ev.symbol}-${i}`}
                    onClick={() => {
                      onSelect(ev.symbol);
                      setSelectedDate(null);
                    }}
                    className="flex w-full flex-col gap-1 border-b border-border/40 px-4 py-2.5 text-left hover:bg-panel-2/60 sm:flex-row sm:items-baseline sm:gap-3 sm:py-2"
                  >
                    <span className="num shrink-0 font-semibold text-accent-2">
                      {ev.symbol}
                    </span>
                    {tab === "earnings" ? (
                      <>
                        <span className="min-w-0 text-xs text-text-dim sm:flex-1 sm:truncate">
                          {name || "Name to verify"}
                        </span>
                        <span className="flex shrink-0 flex-wrap items-center justify-end gap-1 text-label text-text-faint">
                          {heldLabel && (
                            <span className="rounded border border-accent-3/30 bg-accent-3/10 px-1.5 py-0.5 text-accent-3">
                              {heldLabel}
                            </span>
                          )}
                          {ev.timingLabel && (
                            <span className="rounded border border-border bg-panel-2/70 px-1.5 py-0.5 text-text-dim">
                              {ev.timingLabel}
                            </span>
                          )}
                          {ev.estimateLabel && (
                            <span className="rounded border border-border bg-panel-2/70 px-1.5 py-0.5 text-text-dim">
                              {ev.estimateLabel}
                            </span>
                          )}
                          {ev.confidenceLabel && <span className="hidden sm:inline">{ev.confidenceLabel}</span>}
                          {ev.sourceLabel && <span className="hidden lg:inline text-text-faint">{ev.sourceLabel}</span>}
                        </span>
                      </>
                    ) : (
                      <span className="truncate text-xs text-text-dim">{ev.meta}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <p className="border-t border-border px-4 py-1.5 text-label text-text-faint">
        Earnings/IPO data via Finnhub; company names resolve via exact symbol profiles. Held-weight chips appear only for exact portfolio symbol matches and use live quote-derived local holdings. Unknown timing or estimates stay marked TBA.
        Economic-calendar events require a Finnhub paid tier.
      </p>
    </div>
  );
}

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded px-2.5 py-1 text-data font-medium ${
        active ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
      }`}
    >
      {children}
    </button>
  );
}
