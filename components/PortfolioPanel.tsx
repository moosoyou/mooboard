"use client";

import { useMemo, useState } from "react";
import { usePortfolio } from "@/lib/usePortfolio";
import { useQuotes } from "@/lib/hooks";
import { colorClass, fmtMoney, fmtPct, fmtPrice } from "@/lib/format";

export function PortfolioPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const { holdings, add, remove, loaded } = usePortfolio();
  const symbols = useMemo(
    () => [...new Set(holdings.map((h) => h.symbol))],
    [holdings],
  );
  const { data: quotes } = useQuotes(symbols);
  const quoteMap = useMemo(
    () => new Map((quotes ?? []).map((q) => [q.symbol, q])),
    [quotes],
  );

  const [sym, setSym] = useState("");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");

  const rows = holdings.map((h) => {
    const q = quoteMap.get(h.symbol);
    const live = livePrices[h.symbol];
    const price = live && live > 0 ? live : (q?.price ?? 0);
    const prevClose = q?.prevClose ?? 0;
    const mktValue = price * h.shares;
    const costValue = h.costBasis * h.shares;
    const totalPL = mktValue - costValue;
    const totalPLPct = costValue ? (totalPL / costValue) * 100 : 0;
    const dayPL = prevClose ? (price - prevClose) * h.shares : 0;
    return { ...h, price, mktValue, costValue, totalPL, totalPLPct, dayPL };
  });

  const totals = rows.reduce(
    (acc, r) => {
      acc.mkt += r.mktValue;
      acc.cost += r.costValue;
      acc.day += r.dayPL;
      return acc;
    },
    { mkt: 0, cost: 0, day: 0 },
  );
  const totalPL = totals.mkt - totals.cost;
  const totalPLPct = totals.cost ? (totalPL / totals.cost) * 100 : 0;
  const dayPct = totals.mkt - totals.day ? (totals.day / (totals.mkt - totals.day)) * 100 : 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const s = Number(shares);
    const c = Number(cost);
    if (!sym.trim() || !(s > 0) || !(c >= 0)) return;
    add(sym, s, c);
    setSym("");
    setShares("");
    setCost("");
  }

  if (!loaded) return null;

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-px border-b border-border bg-border sm:grid-cols-4">
        <SummaryCard label="Market Value" value={`$${fmtMoney(totals.mkt)}`} />
        <SummaryCard label="Total Cost" value={`$${fmtMoney(totals.cost)}`} />
        <SummaryCard
          label="Total P&L"
          value={`${totalPL >= 0 ? "+" : "−"}$${fmtMoney(Math.abs(totalPL))}`}
          sub={fmtPct(totalPLPct)}
          tone={totalPL}
        />
        <SummaryCard
          label="Day P&L"
          value={`${totals.day >= 0 ? "+" : "−"}$${fmtMoney(Math.abs(totals.day))}`}
          sub={fmtPct(dayPct)}
          tone={totals.day}
        />
      </div>

      {/* Allocation bar */}
      {totals.mkt > 0 && (
        <div className="border-b border-border px-4 py-3">
          <div className="mb-1.5 text-[10px] uppercase tracking-wider text-text-faint">
            Allocation
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded">
            {rows
              .slice()
              .sort((a, b) => b.mktValue - a.mktValue)
              .map((r, i) => {
                const pct = (r.mktValue / totals.mkt) * 100;
                const hue = (i * 47) % 360;
                return (
                  <div
                    key={r.id}
                    style={{ width: `${pct}%`, background: `hsl(${hue} 55% 45%)` }}
                    title={`${r.symbol} ${pct.toFixed(1)}%`}
                  />
                );
              })}
          </div>
        </div>
      )}

      {/* Add holding */}
      <form
        onSubmit={submit}
        className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-3"
      >
        <Field label="Symbol" value={sym} onChange={setSym} placeholder="AAPL" width="w-24" />
        <Field label="Shares" value={shares} onChange={setShares} placeholder="100" width="w-24" type="number" />
        <Field label="Avg Cost" value={cost} onChange={setCost} placeholder="150.00" width="w-28" type="number" />
        <button
          type="submit"
          className="rounded bg-accent px-3 py-1.5 text-xs font-semibold text-black hover:bg-accent/90"
        >
          + Add
        </button>
      </form>

      {/* Holdings table */}
      <div className="min-w-0">
        <div className="grid grid-cols-[1.4fr_0.8fr_1fr_1.2fr_1.2fr_24px] gap-2 border-b border-border px-4 py-2 text-[10px] uppercase tracking-wider text-text-faint">
          <span>Symbol</span>
          <span className="text-right">Shares</span>
          <span className="text-right">Last</span>
          <span className="text-right">Mkt Value</span>
          <span className="text-right">Total P&L</span>
          <span />
        </div>
        {rows.length === 0 && (
          <div className="px-4 py-8 text-center text-xs text-text-faint">
            No holdings yet. Add one above to track P&L.
          </div>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            onClick={() => onSelect(r.symbol)}
            className="grid cursor-pointer grid-cols-[1.4fr_0.8fr_1fr_1.2fr_1.2fr_24px] items-center gap-2 border-b border-border/40 px-4 py-2.5 text-sm hover:bg-panel-2/60"
          >
            <div className="min-w-0">
              <div className="num font-semibold text-text">{r.symbol}</div>
              <div className="num text-[10px] text-text-faint">
                @ {fmtPrice(r.costBasis)}
              </div>
            </div>
            <span className="num text-right text-text-dim">{r.shares}</span>
            <span className="num text-right text-text-dim">{fmtPrice(r.price)}</span>
            <span className="num text-right text-text">${fmtMoney(r.mktValue)}</span>
            <div className="text-right">
              <div className={`num ${colorClass(r.totalPL)}`}>
                {r.totalPL >= 0 ? "+" : "−"}${fmtMoney(Math.abs(r.totalPL))}
              </div>
              <div className={`num text-[10px] ${colorClass(r.totalPL)}`}>
                {fmtPct(r.totalPLPct)}
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                remove(r.id);
              }}
              className="text-text-faint hover:text-down"
              title="Remove"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: number;
}) {
  return (
    <div className="bg-panel px-4 py-3">
      <div className="text-[10px] uppercase tracking-wider text-text-faint">
        {label}
      </div>
      <div className={`num mt-1 text-lg font-semibold ${tone != null ? colorClass(tone) : "text-text"}`}>
        {value}
      </div>
      {sub && <div className={`num text-xs ${tone != null ? colorClass(tone) : "text-text-dim"}`}>{sub}</div>}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  width,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  width: string;
  type?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-text-faint">
        {label}
      </span>
      <input
        type={type}
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`num ${width} rounded border border-border bg-panel-2 px-2 py-1.5 text-sm text-text placeholder:text-text-faint outline-none focus:border-border-strong`}
      />
    </label>
  );
}
