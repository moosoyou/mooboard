"use client";

import { useMemo, useState } from "react";
import { useEarningsCalendar, useIpoCalendar } from "@/lib/hooks";
import { fmtVolume } from "@/lib/format";
import type { EarningsEvent, IpoEvent } from "@/lib/types";

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function prettyDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

const HOUR_LABEL: Record<string, string> = {
  bmo: "Before open",
  amc: "After close",
  dmh: "Mid-day",
};

export function CalendarPanel({ onSelect }: { onSelect: (s: string) => void }) {
  const [tab, setTab] = useState<"earnings" | "ipo">("earnings");
  const { from, to } = useMemo(() => {
    const today = new Date();
    return {
      from: isoDate(today),
      to: isoDate(new Date(today.getTime() + 14 * 86400_000)),
    };
  }, []);

  const earnings = useEarningsCalendar(from, to);
  const ipos = useIpoCalendar(from, to);

  const earningsByDate = useMemo(
    () => groupByDate(earnings.data ?? [], (e) => e.date),
    [earnings.data],
  );
  const iposByDate = useMemo(
    () => groupByDate(ipos.data ?? [], (e) => e.date),
    [ipos.data],
  );

  const loading = tab === "earnings" ? earnings.isLoading : ipos.isLoading;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-border px-4 py-2">
        <span className="mr-auto text-[10px] uppercase tracking-wider text-text-faint">
          Next 14 days
        </span>
        <Tab active={tab === "earnings"} onClick={() => setTab("earnings")}>
          Earnings
        </Tab>
        <Tab active={tab === "ipo"} onClick={() => setTab("ipo")}>
          IPOs
        </Tab>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        {loading && (
          <div className="py-8 text-center text-xs text-text-faint">Loading…</div>
        )}

        {tab === "earnings" &&
          earningsByDate.map(([date, items]) => (
            <DateGroup key={date} date={date}>
              {items.map((e, i) => (
                <button
                  key={`${e.symbol}-${i}`}
                  onClick={() => onSelect(e.symbol)}
                  className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-panel-2/60"
                >
                  <span className="num w-16 text-left font-semibold text-text">
                    {e.symbol}
                  </span>
                  <span className="flex-1 text-left text-[11px] text-text-faint">
                    {HOUR_LABEL[e.hour] ?? "—"}
                  </span>
                  {e.epsEstimate != null && (
                    <span className="num text-xs text-text-dim">
                      EPS est {e.epsEstimate.toFixed(2)}
                    </span>
                  )}
                </button>
              ))}
            </DateGroup>
          ))}

        {tab === "earnings" && !loading && earningsByDate.length === 0 && (
          <Empty>No earnings scheduled in this window.</Empty>
        )}

        {tab === "ipo" &&
          iposByDate.map(([date, items]) => (
            <DateGroup key={date} date={date}>
              {items.map((e, i) => (
                <div
                  key={`${e.symbol}-${i}`}
                  className="flex items-center gap-3 px-2 py-1.5 text-sm"
                >
                  <span className="num w-16 text-left font-semibold text-text">
                    {e.symbol || "—"}
                  </span>
                  <span className="flex-1 truncate text-left text-[11px] text-text-dim">
                    {e.name}
                  </span>
                  <span className="text-[11px] text-text-faint">{e.exchange}</span>
                  {e.priceRange && (
                    <span className="num text-xs text-text-dim">${e.priceRange}</span>
                  )}
                  {e.shares && (
                    <span className="num text-[11px] text-text-faint">
                      {fmtVolume(e.shares)} sh
                    </span>
                  )}
                </div>
              ))}
            </DateGroup>
          ))}

        {tab === "ipo" && !loading && iposByDate.length === 0 && (
          <Empty>No IPOs scheduled in this window.</Empty>
        )}

        <p className="mt-4 text-[10px] leading-relaxed text-text-faint">
          Earnings &amp; IPO data via Finnhub. Economic-calendar events require a
          Finnhub paid tier and are not shown.
        </p>
      </div>
    </div>
  );
}

function groupByDate<T>(items: T[], getDate: (t: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const it of items) {
    const d = getDate(it);
    if (!d) continue;
    if (!map.has(d)) map.set(d, []);
    map.get(d)!.push(it);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function DateGroup({
  date,
  children,
}: {
  date: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-3">
      <div className="sticky top-0 mb-1 bg-panel py-1 text-[11px] font-semibold text-accent-2">
        {prettyDate(date)}
      </div>
      <div className="space-y-0.5">{children}</div>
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
      className={`rounded px-2.5 py-1 text-[11px] font-medium ${
        active ? "bg-panel-2 text-text" : "text-text-faint hover:text-text-dim"
      }`}
    >
      {children}
    </button>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="py-8 text-center text-xs text-text-faint">{children}</div>
  );
}
