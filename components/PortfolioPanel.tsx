"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePortfolio } from "@/lib/usePortfolio";
import { useBiopharmaCatalysts, useBiopharmaEvents, useMarketCaps, useProfiles, useQuotes, useSearch } from "@/lib/hooks";
import { buildPortfolioExposureSummary, type PortfolioRiskFlag } from "@/lib/portfolioExposure";
import type { CompositionAxis } from "@/lib/portfolioComposition";
import { colorClass, fmtMoney, fmtPct, fmtPrice, fmtWeightPct, shortCompanyName } from "@/lib/format";
import { CATEGORICAL_COLORS as ALLOC_COLORS, RESIDUAL_COLOR } from "@/lib/palette";

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$", KRW: "₩", HKD: "HK$", JPY: "¥", CNY: "¥", TWD: "NT$",
  EUR: "€", GBP: "£", SGD: "S$", AUD: "A$",
};
const BASES = ["USD", "KRW", "HKD", "JPY"];

function cur(value: number, code: string): string {
  const sym = CURRENCY_SYMBOL[code] ?? "";
  const sign = value < 0 ? "−" : "";
  return `${sign}${sym}${fmtMoney(Math.abs(value))}${sym ? "" : " " + code}`;
}

function formatBps(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0 bps";
  const sign = value > 0 ? "+" : "−";
  return `${sign}${Math.abs(value).toFixed(0)} bps`;
}

function sizeBucket(capUsd: number | undefined): string {
  if (capUsd == null || !Number.isFinite(capUsd) || capUsd <= 0) return "Unclassified";
  if (capUsd >= 200e9) return "Mega";
  if (capUsd >= 10e9) return "Large";
  if (capUsd >= 2e9) return "Mid";
  return "Small";
}

function weightLabel(value: number, total: number): string {
  return total > 0 ? fmtWeightPct((value / total) * 100) : "—";
}

export function PortfolioPanel({
  livePrices,
  onSelect,
}: {
  livePrices: Record<string, number>;
  onSelect: (s: string) => void;
}) {
  const { holdings, add, update, remove, loaded } = usePortfolio();
  const [base, setBase] = useState("USD");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const symbols = useMemo(
    () => [...new Set(holdings.map((h) => h.symbol))],
    [holdings],
  );
  const { data: quotes } = useQuotes(symbols);
  const quoteMap = useMemo(
    () => new Map((quotes ?? []).map((q) => [q.symbol, q])),
    [quotes],
  );

  // FX: rate from each holding currency → base.
  const currencies = useMemo(
    () => [...new Set((quotes ?? []).map((q) => q.currency || "USD"))],
    [quotes],
  );
  const fxSymbols = useMemo(
    () => currencies.filter((c) => c !== base).map((c) => `${c}${base}=X`),
    [currencies, base],
  );
  const { data: fxData } = useQuotes(fxSymbols);
  const { data: biopharmaEventsData } = useBiopharmaEvents();
  const { data: catalystData } = useBiopharmaCatalysts(symbols);
  // Sourced classification for the composition engine (symbols only — weights
  // never leave the browser). Sector via /api/profile, size via market cap.
  const { data: profiles } = useProfiles(symbols);
  const { data: marketCaps } = useMarketCaps(symbols);
  const profileBySymbol = useMemo<Record<string, { sector?: string; name?: string }>>(
    () => profiles ?? {},
    [profiles],
  );
  const sectorBySymbol = useMemo(() => {
    return Object.fromEntries(Object.entries(profileBySymbol).map(([k, v]) => [k, v.sector]));
  }, [profileBySymbol]);
  const fxMap = useMemo(
    () => new Map((fxData ?? []).map((q) => [q.symbol, q.price])),
    [fxData],
  );
  const rateTo = (code: string): number =>
    code === base ? 1 : fxMap.get(`${code}${base}=X`) ?? 0;

  const [sym, setSym] = useState("");
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");
  const [errors, setErrors] = useState<{ sym?: string; shares?: string; cost?: string }>({});

  // Field-level validation (also gates the Add button so the form can't be
  // submitted with missing/invalid values).
  function validate() {
    const e: { sym?: string; shares?: string; cost?: string } = {};
    if (!sym.trim()) e.sym = "Symbol required";
    if (!shares.trim() || !(Number(shares) > 0)) e.shares = "Shares must be > 0";
    if (!cost.trim() || !(Number(cost) >= 0)) e.cost = "Avg cost must be ≥ 0";
    return e;
  }
  const formValid = Object.keys(validate()).length === 0;

  const rows = holdings.map((h) => {
    const q = quoteMap.get(h.symbol);
    const ccy = q?.currency || "USD";
    const live = livePrices[h.symbol];
    const price = live && live > 0 ? live : (q?.price ?? 0);
    const prevClose = q?.prevClose ?? 0;
    const rate = rateTo(ccy);
    const mktValue = price * h.shares * rate;
    const costValue = h.costBasis * h.shares * rate;
    const totalPL = mktValue - costValue;
    const totalPLPct = costValue ? (totalPL / costValue) * 100 : 0;
    const dayPL = prevClose ? (price - prevClose) * h.shares * rate : 0;
    const displayName = shortCompanyName(profileBySymbol[h.symbol]?.name || q?.name) || h.symbol;
    const sector = profileBySymbol[h.symbol]?.sector ?? "Unclassified";
    const size = sizeBucket(marketCaps?.[h.symbol]);
    return { ...h, ccy, price, mktValue, costValue, totalPL, totalPLPct, dayPL, displayName, sector, size };
  });

  const totals = rows.reduce(
    (a, r) => {
      a.mkt += r.mktValue;
      a.cost += r.costValue;
      a.day += r.dayPL;
      return a;
    },
    { mkt: 0, cost: 0, day: 0 },
  );
  const totalPL = totals.mkt - totals.cost;
  const totalPLPct = totals.cost ? (totalPL / totals.cost) * 100 : 0;
  const dayPct =
    totals.mkt - totals.day ? (totals.day / (totals.mkt - totals.day)) * 100 : 0;
  const priorPortfolioValue = totals.mkt - totals.day;
  const exposure = buildPortfolioExposureSummary(rows.map((r) => ({
    id: r.id,
    symbol: r.symbol,
    ccy: r.ccy,
    mktValue: r.mktValue,
    costValue: r.costValue,
    dayPL: r.dayPL,
    totalPL: r.totalPL,
    totalPLPct: r.totalPLPct,
  })), {
    events: biopharmaEventsData?.events ?? [],
    calendarRows: catalystData?.rows ?? [],
    fxConverted: true,
    sectorBySymbol,
    marketCapBySymbol: marketCaps,
  });
  const bioLinkBySymbol = new Map(exposure.biopharmaLinks.holdings.map((item) => [item.symbol, item]));
  const rankById = new Map(rows.slice().sort((a, b) => b.mktValue - a.mktValue).map((row, index) => [row.id, index + 1]));
  const sectorWeightByName = new Map(
    exposure.composition.sector.buckets.map((bucket) => [bucket.label, bucket.weight]),
  );
  const pricedStatus = (row: (typeof rows)[number]) => (row.price > 0 && row.mktValue > 0 ? "Priced" : "Quote pending");
  const profileStatus = (row: (typeof rows)[number]) => (row.sector !== "Unclassified" ? "Exact profile" : "Profile pending");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length) {
      setErrors(errs); // surface inline messages instead of silently no-op'ing
      return;
    }
    if (editingId) {
      update(editingId, sym, Number(shares), Number(cost));
      setEditingId(null);
    } else {
      add(sym, Number(shares), Number(cost));
    }
    setSym("");
    setShares("");
    setCost("");
    setErrors({});
  }

  function startEdit(row: (typeof rows)[number]) {
    setEditingId(row.id);
    setSym(row.symbol);
    setShares(String(row.shares));
    setCost(String(row.costBasis));
    setErrors({});
  }

  function cancelEdit() {
    setEditingId(null);
    setSym("");
    setShares("");
    setCost("");
    setErrors({});
  }

  if (!loaded) return null;

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Base currency */}
      <div className="flex items-center gap-2 border-b border-border px-4 py-1.5">
        <span className="text-[10px] uppercase tracking-wider text-text-faint">
          Base currency
        </span>
        <select
          value={base}
          onChange={(e) => setBase(e.target.value)}
          className="num rounded border border-border bg-panel-2 px-2 py-0.5 text-xs text-text outline-none"
        >
          {BASES.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <span className="text-[10px] text-text-faint">
          holdings converted at live FX
        </span>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-px border-b border-border bg-border sm:grid-cols-4">
        <SummaryCard label="Market Value" value={cur(totals.mkt, base)} />
        <SummaryCard label="Total Cost" value={cur(totals.cost, base)} />
        <SummaryCard
          label="Total P&L"
          value={(totalPL >= 0 ? "+" : "") + cur(totalPL, base)}
          sub={fmtPct(totalPLPct)}
          tone={totalPL}
        />
        <SummaryCard
          label="Day P&L"
          value={(totals.day >= 0 ? "+" : "") + cur(totals.day, base)}
          sub={fmtPct(dayPct)}
          tone={totals.day}
        />
      </div>

      {/* Exposure Lens — real portfolio weights only; never derived from watchlists. */}
      <div className="border-b border-border px-4 py-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-text-faint">Exposure Lens</div>
            <div className="mt-0.5 text-[11px] text-text-dim">
              {exposure.connected
                ? "Computed from entered holdings, live quotes, and selected base-currency FX."
                : "No portfolio weights connected yet — watchlists are not treated as exposure."}
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {exposure.chips.map((chip) => (
              <span key={chip} className="rounded-full border border-border bg-panel-2 px-2 py-0.5 text-[9px] uppercase tracking-wider text-text-faint">
                {chip}
              </span>
            ))}
          </div>
        </div>
        {exposure.connected ? (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <ExposureCard
                label="Concentration"
                value={exposure.concentrationLabel.replace("-", " ")}
                sub={exposure.topPosition ? `Top ${exposure.topPosition.symbol} · ${fmtWeightPct(exposure.topPosition.weight * 100)}` : "—"}
              />
              <ExposureCard
                label="Top 3 weight"
                value={fmtWeightPct(exposure.topThreeWeight * 100)}
                sub={`${exposure.pricedCount}/${exposure.holdingCount} priced holdings`}
              />
              <ExposureCard
                label="Day driver"
                value={exposure.largestDayDriver?.symbol ?? "—"}
                sub={exposure.largestDayDriver ? `${exposure.largestDayDriver.dayPL >= 0 ? "+" : ""}${cur(exposure.largestDayDriver.dayPL, base)} · ${formatBps(exposure.largestDayDriver.dayContributionBps)}` : "Source pending"}
                tone={exposure.largestDayDriver?.dayPL}
              />
              <ExposureCard
                label="Currency lead"
                value={exposure.currencyExposure[0]?.currency ?? "—"}
                sub={exposure.currencyExposure[0] ? `${fmtWeightPct(exposure.currencyExposure[0].weight * 100)} · ${exposure.currencyExposure[0].count} holding${exposure.currencyExposure[0].count === 1 ? "" : "s"}` : "—"}
              />
              <a
                href="/biopharma/catalyst"
                className="block rounded-lg border border-border bg-panel p-2.5 transition hover:border-accent/35 hover:bg-panel-2/40"
              >
                <div className="text-[9px] uppercase tracking-wider text-text-faint">Biopharma links</div>
                <div className="num mt-1 text-sm font-semibold text-text">
                  {exposure.biopharmaLinks.linkedHoldingCount || "—"}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[10px] text-text-faint">
                  {exposure.biopharmaLinks.linkedHoldingCount
                    ? `${fmtWeightPct(exposure.biopharmaLinks.linkedWeight * 100)} weight · ${exposure.biopharmaLinks.catalystCount} catalyst · ${exposure.biopharmaLinks.timingToVerifyCount} verify`
                    : "No exact held-symbol tape/calendar links"}
                </div>
              </a>
            </div>
            <RiskLens flags={exposure.riskFlags} />
            <div className="rounded-lg border border-border/60 bg-panel px-3 py-2 text-[10px] leading-relaxed text-text-faint">
              <span className="font-semibold uppercase tracking-wider text-text-dim">How to read this:</span>{" "}
              Weight is each holding&apos;s share of priced portfolio value; day contribution is the holding&apos;s signed impact on today&apos;s portfolio move in basis points; sector/size labels use exact profile or market-cap data only.
            </div>
            {/* Composition — value-weighted breakdown with day-P&L attribution
                across sourced axes. Unclassifiable holdings stay in an explicit
                bucket; nothing is guessed. */}
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-[9px] uppercase tracking-wider text-text-faint">Composition · by value</div>
                <div className="text-[9px] text-text-faint">{base}-weighted · today&apos;s move per bucket</div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <CompositionAxisView axis={exposure.composition.sector} />
                <CompositionAxisView axis={exposure.composition.size} />
                <CompositionAxisView axis={exposure.composition.geography} />
                <CompositionAxisView axis={exposure.composition.catalyst} />
              </div>
            </div>
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-[9px] uppercase tracking-wider text-text-faint">Classification coverage</div>
                <div className="text-[9px] text-text-faint">Exact profiles only · no fallback matches</div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <CoverageView
                  label="Sector"
                  classified={exposure.classificationCoverage.sectorClassifiedCount}
                  total={exposure.pricedCount}
                  weight={exposure.classificationCoverage.sectorClassifiedWeight}
                  symbols={exposure.classificationCoverage.sectorUnclassifiedSymbols}
                />
                <CoverageView
                  label="Size"
                  classified={exposure.classificationCoverage.sizeClassifiedCount}
                  total={exposure.pricedCount}
                  weight={exposure.classificationCoverage.sizeClassifiedWeight}
                  symbols={exposure.classificationCoverage.sizeUnclassifiedSymbols}
                />
              </div>
            </div>
            {exposure.biopharmaLinks.linkedHoldingCount > 0 && (
              <div className="rounded-lg border border-border bg-panel p-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-[9px] uppercase tracking-wider text-text-faint">Biopharma overlay detail</div>
                  <a href="/biopharma" className="text-[9px] uppercase tracking-wider text-accent hover:underline">Open Biopharma</a>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {exposure.biopharmaLinks.holdings.slice(0, 6).map((item) => (
                    <a
                      key={item.symbol}
                      href={`/biopharma/catalyst?symbol=${encodeURIComponent(item.symbol)}`}
                      title={`Open ${item.symbol} catalysts`}
                      className="block rounded border border-border bg-panel-2/60 px-2 py-1.5 transition hover:border-accent-3/40 hover:bg-panel-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="num text-xs font-semibold text-text">{item.symbol}</span>
                        <span className="num text-[10px] text-text-faint">{fmtWeightPct(item.weight * 100)}</span>
                      </div>
                      <div className="mt-1 text-[10px] text-text-faint">
                        {item.tapeEvents.length} tape · {item.catalystRows.length} catalyst
                        {item.catalystRows.some((row) => row.sourceStatus === "timing-to-verify") ? " · timing verify" : ""}
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-panel px-3 py-3 text-xs text-text-faint">
            Enter shares and average cost above to unlock weighted concentration, currency, and P&L-driver exposure. Empty quotes stay unpriced rather than estimated.
          </div>
        )}
      </div>

      {/* Allocation — categorical colors (deliberately NOT the red/green used
          for P&L, so a large holding never looks like a loss). */}
      {totals.mkt > 0 && (
        <div className="border-b border-border px-4 py-3">
          <div className="mb-1.5 text-[10px] uppercase tracking-wider text-text-faint">
            Allocation
          </div>
          {(() => {
            const alloc = rows
              .slice()
              .sort((a, b) => b.mktValue - a.mktValue)
              .map((r, i) => ({
                ...r,
                pct: (r.mktValue / totals.mkt) * 100,
                color: ALLOC_COLORS[i % ALLOC_COLORS.length],
              }));
            return (
              <>
                <div className="flex h-3 w-full overflow-hidden rounded">
                  {alloc.map((r) => (
                    <div
                      key={r.id}
                      style={{ width: `${r.pct}%`, background: r.color }}
                      title={`${r.displayName} (${r.symbol}) ${r.pct.toFixed(1)}%`}
                    />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {alloc.map((r) => (
                    <span key={r.id} className="flex min-w-0 items-center gap-1.5 text-[10px] text-text-dim">
                      <span className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: r.color }} />
                      <span className="hidden min-w-0 items-center gap-1.5 sm:flex">
                        <span className="max-w-[140px] truncate font-semibold text-text">{r.displayName}</span>
                        <span className="num text-text-faint">{r.symbol}</span>
                      </span>
                      <span className="flex min-w-0 items-baseline gap-1 sm:hidden">
                        <span className="max-w-[112px] truncate font-semibold text-text">{r.displayName}</span>
                        <span className="num shrink-0 text-[9px] text-text-faint">{r.symbol}</span>
                      </span>
                      <span className="num shrink-0">{r.pct.toFixed(1)}%</span>
                    </span>
                  ))}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Add/edit holding (with symbol search) */}
      <form
        onSubmit={submit}
        noValidate
        className="grid grid-cols-2 items-start gap-2 border-b border-border px-4 py-3 sm:flex sm:flex-wrap"
      >
        <div className="col-span-2 flex items-center justify-between gap-2 sm:basis-full">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-text-faint">
              {editingId ? "Edit holding" : "Add holding"}
            </div>
            <div className="text-[10px] text-text-faint">
              {editingId
                ? "Update shares, average cost, or symbol without deleting the row."
                : "Search by ticker/company, then enter shares and average cost."}
            </div>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="rounded border border-border px-2 py-1 text-[10px] text-text-dim hover:border-border-strong hover:text-text"
            >
              Cancel edit
            </button>
          )}
        </div>
        <SymbolField
          value={sym}
          onChange={(v) => {
            setSym(v);
            if (errors.sym) setErrors((e) => ({ ...e, sym: undefined }));
          }}
          error={errors.sym}
        />
        <Field
          label="Shares"
          value={shares}
          onChange={(v) => {
            setShares(v);
            if (errors.shares) setErrors((e) => ({ ...e, shares: undefined }));
          }}
          placeholder="100"
          width="sm:w-24"
          error={errors.shares}
        />
        <Field
          label="Avg Cost (native ccy)"
          value={cost}
          onChange={(v) => {
            setCost(v);
            if (errors.cost) setErrors((e) => ({ ...e, cost: undefined }));
          }}
          placeholder="150.00"
          width="sm:w-32"
          error={errors.cost}
        />
        <button
          type="submit"
          aria-disabled={!formValid}
          className={`col-span-2 mt-1 rounded px-3 py-2 text-xs font-semibold text-black transition-opacity sm:col-auto sm:mt-[18px] sm:py-1.5 ${
            formValid ? "bg-accent hover:bg-accent/90" : "bg-accent/40"
          }`}
        >
          {editingId ? "Save" : "+ Add"}
        </button>
      </form>

      {/* Holdings */}
      <div className="min-w-0">
        <div className="hidden grid-cols-[1.8fr_0.7fr_1fr_1.1fr_1.2fr_120px] gap-2 border-b border-border px-4 py-2 text-[10px] uppercase tracking-wider text-text-faint sm:grid">
          <span>Company</span>
          <span className="text-right">Shares</span>
          <span className="text-right">Last</span>
          <span className="text-right">Value ({base})</span>
          <span className="text-right">P&L ({base})</span>
          <span className="text-right">Actions</span>
        </div>
        {rows.length === 0 && (
          <div className="px-4 py-8 text-center text-xs text-text-faint">
            No holdings yet. Search a ticker above (US or international, e.g.
            2269.HK) to track P&L.
          </div>
        )}
        {rows.map((r) => (
          <div
            key={r.id}
            onClick={() => onSelect(r.symbol)}
            className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-border/40 px-4 py-3 text-sm hover:bg-panel-2/60 sm:grid-cols-[1.8fr_0.7fr_1fr_1.1fr_1.2fr_120px] sm:gap-2 sm:py-2.5 ${
              editingId === r.id ? "bg-accent/10 ring-1 ring-inset ring-accent/40" : ""
            }`}
          >
            <div className="min-w-0">
              <div className="sm:hidden">
                <div className="truncate text-base font-semibold text-text">{r.displayName}</div>
                <div className="num truncate text-[10px] text-text-faint">{r.symbol}</div>
                <div className="num mt-0.5 truncate text-[10px] text-text-faint">
                  {r.shares} sh · avg {fmtPrice(r.costBasis)} {r.ccy}
                </div>
              </div>
              <div className="hidden sm:block">
                <div className="truncate font-semibold text-text">{r.displayName}</div>
                <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-text-faint">
                  <span className="num shrink-0 rounded border border-border bg-panel-2 px-1 py-0.5 text-text-dim">{r.symbol}</span>
                  <span className="num truncate">
                    {r.shares} @ {fmtPrice(r.costBasis)} {r.ccy}
                  </span>
                </div>
              </div>
            </div>
            <span className="num hidden text-right text-text-dim sm:block">{r.shares}</span>
            <span className="num hidden text-right text-text-dim sm:block">
              {fmtPrice(r.price)}
              <span className="ml-1 text-[9px] text-text-faint">{r.ccy}</span>
            </span>
            <span className="num col-start-1 row-start-2 text-left text-xs text-text sm:col-auto sm:row-auto sm:text-right sm:text-sm">{cur(r.mktValue, base)}</span>
            <div className="col-start-2 row-start-2 text-right sm:col-auto sm:row-auto">
              <div className={`num ${colorClass(r.totalPL)}`}>
                {(r.totalPL >= 0 ? "+" : "") + cur(r.totalPL, base)}
              </div>
              <div className={`num text-[10px] ${colorClass(r.totalPL)}`}>
                {fmtPct(r.totalPLPct)}
              </div>
            </div>
            <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 self-start sm:col-auto sm:row-auto sm:self-center">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setDetailId((id) => (id === r.id ? null : r.id));
                }}
                className="rounded px-1.5 py-1 text-[11px] text-text-faint hover:bg-panel-2 hover:text-accent"
                title="Toggle position details"
                aria-expanded={detailId === r.id}
                aria-label={`${detailId === r.id ? "Hide" : "Show"} ${r.symbol} position details`}
              >
                Details
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  startEdit(r);
                }}
                className="rounded px-1.5 py-1 text-[11px] text-text-faint hover:bg-panel-2 hover:text-accent"
                title="Edit holding"
                aria-label={`Edit ${r.symbol} holding`}
              >
                Edit
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  remove(r.id);
                  if (editingId === r.id) cancelEdit();
                }}
                className="rounded px-1.5 py-1 text-text-faint hover:bg-panel-2 hover:text-down"
                title="Remove"
                aria-label={`Remove ${r.symbol} holding`}
              >
                ✕
              </button>
            </div>
            {detailId === r.id && (
              <div className="col-span-2 rounded-lg border border-border/60 bg-panel-2/40 px-2.5 py-2 text-[10px] text-text-faint sm:col-span-6 sm:px-3 sm:py-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="block uppercase tracking-wider">Position detail</span>
                    <span className="mt-0.5 block text-[9px] text-text-faint">Holdings + live quote + FX + exact profile data</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(r.symbol);
                    }}
                    className="rounded border border-border px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-accent hover:border-accent/50"
                  >
                    Open chart
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
                  <DetailMetric label="Rank" value={`#${rankById.get(r.id) ?? "—"} by value`} />
                  <DetailMetric label="Weight" value={weightLabel(r.mktValue, totals.mkt)} />
                  <DetailMetric label="Market value" value={cur(r.mktValue, base)} />
                  <DetailMetric label="Last" value={`${fmtPrice(r.price)} ${r.ccy}`} />
                  <DetailMetric label="Total P&L" value={`${r.totalPL >= 0 ? "+" : ""}${cur(r.totalPL, base)}`} tone={r.totalPL} />
                  <DetailMetric label="Total P&L share" value={totalPL !== 0 ? fmtWeightPct(Math.abs(r.totalPL / totalPL) * 100) : "—"} tone={r.totalPL} />
                  <DetailMetric label="Day P&L" value={`${r.dayPL >= 0 ? "+" : ""}${cur(r.dayPL, base)}`} tone={r.dayPL} />
                  <DetailMetric label="Day contribution" value={formatBps(priorPortfolioValue > 0 ? (r.dayPL / priorPortfolioValue) * 10000 : 0)} tone={r.dayPL} />
                  <DetailMetric label="Cost basis" value={`${fmtPrice(r.costBasis)} ${r.ccy}`} />
                  <DetailMetric label="Total cost" value={cur(r.costValue, base)} />
                  <DetailMetric label="Sector" value={r.sector} muted={r.sector === "Unclassified"} />
                  <DetailMetric label="Sector bucket" value={r.sector !== "Unclassified" ? weightLabel((sectorWeightByName.get(r.sector) ?? 0) * totals.mkt, totals.mkt) : "—"} muted={r.sector === "Unclassified"} />
                  <DetailMetric label="Size" value={r.size} muted={r.size === "Unclassified"} />
                  <DetailMetric label="Currency" value={r.ccy} />
                  <DetailMetric label="Quote status" value={pricedStatus(r)} muted={pricedStatus(r) !== "Priced"} />
                  <DetailMetric label="Profile status" value={profileStatus(r)} muted={profileStatus(r) !== "Exact profile"} />
                  <DetailMetric
                    label="Bio links"
                    value={
                      bioLinkBySymbol.get(r.symbol)
                        ? `${bioLinkBySymbol.get(r.symbol)?.tapeEvents.length ?? 0} tape · ${bioLinkBySymbol.get(r.symbol)?.catalystRows.length ?? 0} cal`
                        : "No exact link"
                    }
                    muted={!bioLinkBySymbol.get(r.symbol)}
                  />
                </div>
                {bioLinkBySymbol.get(r.symbol) && (
                  <a
                    href={`/biopharma/catalyst?symbol=${encodeURIComponent(r.symbol)}`}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2 inline-flex rounded border border-accent-3/30 px-2 py-1 text-[9px] uppercase tracking-wider text-accent-3 hover:bg-accent-3/10"
                  >
                    Open exact catalyst links
                  </a>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function RiskLens({ flags }: { flags: PortfolioRiskFlag[] }) {
  const [expanded, setExpanded] = useState(false);
  if (flags.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-panel p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[9px] uppercase tracking-wider text-text-faint">Risk lens</div>
            <div className="mt-0.5 text-[10px] text-text-faint">No major quantified watch flags from priced holdings.</div>
          </div>
          <span className="rounded-full border border-border px-2 py-0.5 text-[9px] uppercase tracking-wider text-text-faint">NFA</span>
        </div>
      </div>
    );
  }

  const shown = expanded ? flags : flags.slice(0, 3);
  const groups = shown.reduce((acc, flag) => {
    const label = riskCategoryLabel(flag.category);
    const current = acc.get(label) ?? [];
    current.push(flag);
    acc.set(label, current);
    return acc;
  }, new Map<string, PortfolioRiskFlag[]>());
  return (
    <div className="rounded-lg border border-border bg-panel p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <div className="text-[9px] uppercase tracking-wider text-text-faint">Risk lens</div>
          <div className="mt-0.5 text-[10px] text-text-faint">Quantified diagnostics only · not financial advice</div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded border border-border px-2 py-1 text-[9px] uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text"
        >
          {expanded ? "Compact" : "Details"}
        </button>
      </div>
      <div className="space-y-2">
        {[...groups.entries()].map(([group, groupFlags]) => (
          <div key={group}>
            <div className="mb-1 text-[9px] uppercase tracking-wider text-text-faint">{group}</div>
            <div className="grid gap-2 lg:grid-cols-3">
              {groupFlags.map((flag) => (
                <div key={flag.id} className="rounded-lg border border-border bg-panel-2/45 p-2">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] font-semibold text-text">{flag.label}</span>
                    <span className={`rounded-full border px-1.5 py-0.5 text-[8px] uppercase tracking-wider ${riskSeverityClass(flag.severity)}`}>
                      {flag.severity}
                    </span>
                  </div>
                  <div className="num text-sm font-semibold text-text">{flag.metric}</div>
                  <div className="mt-1 text-[10px] text-text-faint">{flag.rationale}</div>
                  {expanded && (
                    <div className="mt-2 space-y-1 border-t border-border/60 pt-2 text-[10px] text-text-faint">
                      <div><span className="text-text-dim">Threshold:</span> {flag.threshold}</div>
                      <div><span className="text-text-dim">Monitoring implication:</span> {flag.implication}</div>
                      <div><span className="text-text-dim">Basis:</span> {flag.basis}</div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!expanded && flags.length > 3 && (
        <div className="mt-2 text-[10px] text-text-faint">+{flags.length - 3} more quantified flag{flags.length - 3 === 1 ? "" : "s"}</div>
      )}
    </div>
  );
}

function riskSeverityClass(severity: PortfolioRiskFlag["severity"]): string {
  if (severity === "elevated") return "border-down/40 text-down";
  if (severity === "watch") return "border-accent-2/40 text-accent-2";
  return "border-border text-text-faint";
}

function riskCategoryLabel(category: PortfolioRiskFlag["category"]): string {
  const labels: Record<PortfolioRiskFlag["category"], string> = {
    concentration: "Concentration",
    data: "Data quality",
    fx: "FX / currency",
    classification: "Classification",
    biopharma: "Biopharma overlap",
  };
  return labels[category];
}

/** One composition axis: a value-weighted stacked bar + legend with each
 * bucket's weight and its own day move (attribution). Residual/Unclassified
 * buckets render grey and de-emphasized. */
function CompositionAxisView({ axis }: { axis: CompositionAxis }) {
  const colorFor = (residual: boolean, i: number) =>
    residual ? RESIDUAL_COLOR : ALLOC_COLORS[i % ALLOC_COLORS.length];

  if (axis.buckets.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-panel-2/40 p-2">
        <div className="text-[9px] uppercase tracking-wider text-text-faint">{axis.label}</div>
        <div className="mt-2 text-[10px] text-text-faint">Source pending</div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-panel-2/40 p-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="text-[9px] uppercase tracking-wider text-text-faint">{axis.label}</div>
        {axis.buckets.some((b) => b.key === "Unclassified") && (
          <div className="text-[9px] text-text-faint">{Math.round(axis.classifiedWeight * 100)}% classified</div>
        )}
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded">
        {axis.buckets.map((b, i) => (
          <div
            key={b.key}
            style={{ width: `${b.weight * 100}%`, background: colorFor(b.residual, i) }}
            title={`${b.label} ${(b.weight * 100).toFixed(1)}%`}
          />
        ))}
      </div>
      <div className="mt-1.5 space-y-0.5">
        {axis.buckets.slice(0, 5).map((b, i) => (
          <div key={b.key} className="flex items-center gap-2 text-[10px]">
            <span className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ background: colorFor(b.residual, i) }} />
            <span className={`min-w-0 flex-1 truncate ${b.residual ? "text-text-faint" : "text-text-dim"}`}>{b.label}</span>
            <span className="num text-text-dim">{fmtWeightPct(b.weight * 100)}</span>
            {b.dayPLPct != null && (
              <span className={`num w-12 shrink-0 text-right ${colorClass(b.dayPL)}`}>
                {b.dayPL >= 0 ? "+" : ""}{b.dayPLPct.toFixed(1)}%
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function CoverageView({
  label,
  classified,
  total,
  weight,
  symbols,
}: {
  label: string;
  classified: number;
  total: number;
  weight: number;
  symbols: string[];
}) {
  const shown = symbols.slice(0, 4).join(", ");
  const extra = symbols.length > 4 ? ` +${symbols.length - 4} more` : "";
  return (
    <div className="rounded-lg border border-border bg-panel-2/40 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] uppercase tracking-wider text-text-faint">{label}</span>
        <span className="num text-[10px] text-text-dim">{classified}/{total} matched</span>
      </div>
      <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-border/60">
        <span className="block h-full rounded-full bg-accent-3/80" style={{ width: `${Math.max(0, Math.min(100, weight * 100))}%` }} />
      </div>
      <div className="mt-1 text-[10px] text-text-faint">
        <span className="num text-text-dim">{fmtWeightPct(weight * 100)}</span> value classified
      </div>
      <div className="mt-0.5 truncate text-[10px] text-text-faint">
        {symbols.length ? `Pending: ${shown}${extra}` : "All priced holdings classified"}
      </div>
    </div>
  );
}

function ExposureCard({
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
    <div className="rounded-lg border border-border bg-panel px-3 py-2">
      <div className="text-[9px] uppercase tracking-wider text-text-faint">{label}</div>
      <div className={`num mt-1 text-sm font-semibold capitalize ${tone != null ? colorClass(tone) : "text-text"}`}>
        {value}
      </div>
      {sub && <div className={`mt-0.5 text-[10px] ${tone != null ? colorClass(tone) : "text-text-faint"}`}>{sub}</div>}
    </div>
  );
}

function DetailMetric({ label, value, tone, muted }: { label: string; value: string; tone?: number; muted?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="uppercase tracking-wider text-text-faint">{label}</div>
      <div className={`num mt-0.5 truncate text-[11px] ${tone != null ? colorClass(tone) : muted ? "text-text-faint" : "text-text-dim"}`}>
        {value}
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
      {sub && (
        <div className={`num text-xs ${tone != null ? colorClass(tone) : "text-text-dim"}`}>
          {sub}
        </div>
      )}
    </div>
  );
}

/** Ticker input with search autocomplete (US + international). */
function SymbolField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const { data: results } = useSearch(debounced);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), 250);
    return () => clearTimeout(id);
  }, [value]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={wrapRef} className="relative col-span-2 flex min-w-0 flex-col gap-1 sm:col-auto">
      <span className="text-[10px] uppercase tracking-wider text-text-faint">
        Symbol
      </span>
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value.toUpperCase());
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="AAPL / 2269.HK"
        aria-invalid={!!error}
        className={`num w-full rounded border bg-input-bg px-2 py-1.5 text-sm text-text placeholder:text-text-faint outline-none sm:w-40 ${
          error ? "border-down focus:border-down" : "border-border focus:border-border-strong"
        }`}
      />
      {error && <span className="text-[10px] text-down">{error}</span>}
      {open && debounced && results && results.length > 0 && (
        <div className="absolute top-full z-50 mt-1 max-h-56 w-64 overflow-y-auto rounded border border-border-strong bg-panel shadow-2xl">
          {results.map((r) => (
            <button
              key={r.symbol}
              type="button"
              onClick={() => {
                onChange(r.symbol.toUpperCase());
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left hover:bg-panel-2"
            >
              <span className="num text-sm font-semibold text-text">
                {r.symbol}
              </span>
              <span className="truncate text-[11px] text-text-dim">
                {r.description}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  width,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  width: string;
  error?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wider text-text-faint">
        {label}
      </span>
      <input
        type="number"
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={!!error}
        className={`num w-full ${width} rounded border bg-input-bg px-2 py-1.5 text-sm text-text placeholder:text-text-faint outline-none ${
          error ? "border-down focus:border-down" : "border-border focus:border-border-strong"
        }`}
      />
      {error && <span className="text-[10px] text-down">{error}</span>}
    </label>
  );
}
