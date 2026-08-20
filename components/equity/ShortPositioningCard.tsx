"use client";

import { useShortPositioning } from "@/lib/equity/useShortPositioning";
import type { ConcentrationRow, Crowding } from "@/lib/equity/shortPositioning";

/**
 * Short positioning for the symbol on screen.
 *
 * Reports POSITIONS, never daily short volume — the two are constantly conflated
 * and the second carries almost no signal on its own (the mean short-volume
 * ratio across liquid US names is ~50%, so a "52% short" headline is noise).
 *
 * Every number is stamped with its settlement date because short interest is
 * always weeks old. A crowding measure rendered as if it were live is worse than
 * no crowding measure at all.
 */

const CROWDING_STYLE: Record<Crowding, { label: string; cls: string }> = {
  extreme: { label: "EXTREME", cls: "border-down/60 text-down" },
  high: { label: "HIGH", cls: "border-accent-3/60 text-accent-3" },
  moderate: { label: "MODERATE", cls: "border-border-strong text-text-dim" },
  low: { label: "LOW", cls: "border-border text-text-faint" },
};

const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
const num = (v: number | null, d = 2) => (v == null ? "—" : v.toFixed(d));
const millions = (v: number | null) => (v == null ? "—" : `${(v / 1e6).toFixed(1)}M`);

export function ShortPositioningCard({ symbol }: { symbol: string }) {
  const q = useShortPositioning([symbol]);

  const body = (() => {
    if (q.isPending) return <p className="text-xs text-text-faint">Reading short interest…</p>;
    if (q.isError)
      return (
        <p className="text-xs text-accent-2">
          Couldn’t read short interest — this is a failed load, not an absence of shorts.
        </p>
      );

    const sym = symbol.trim().toUpperCase();
    if (q.data.uncovered.includes(sym))
      return (
        <p className="text-xs text-text-faint">
          Not covered — US short-interest reporting doesn’t include this listing.
        </p>
      );
    if (q.data.unread.includes(sym))
      return <p className="text-xs text-accent-2">Unread this request — not a reading of zero.</p>;
    if (q.data.noData.includes(sym))
      return <p className="text-xs text-text-faint">No short interest reported for this name.</p>;

    const row = q.data.rows.find((r) => r.read.symbol === sym);
    if (!row) return <p className="text-xs text-text-faint">No short interest reported.</p>;
    return <CardBody row={row} />;
  })();

  return (
    <section className="rounded-xl border border-border bg-panel-2/40 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">
          Short positioning
        </h3>
        <span className="text-micro uppercase tracking-wider text-text-faint">Positions · not volume</span>
      </div>
      <div className="mt-2">{body}</div>
    </section>
  );
}

function CardBody({ row }: { row: ConcentrationRow }) {
  const { read, signal } = row;
  const crowd = signal.crowding ? CROWDING_STYLE[signal.crowding] : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {crowd && (
          <span className={`rounded-full border px-2 py-0.5 text-micro font-semibold ${crowd.cls}`}>
            {crowd.label}
          </span>
        )}
        {signal.squeeze && (
          <span
            className="rounded-full border border-down/60 px-2 py-0.5 text-micro font-semibold text-down"
            title="Crowded AND slow to exit — both legs, not just a high short interest"
          >
            SQUEEZE SETUP
          </span>
        )}
        {signal.direction && signal.direction !== "flat" && (
          <span
            className={`num text-data font-semibold ${signal.direction === "build" ? "text-down" : "text-up"}`}
            title={`Shares short vs the prior settlement (${read.priorSettlement ?? "—"})`}
          >
            {signal.direction === "build" ? "▲" : "▼"} {pct(Math.abs(signal.changePct ?? 0))}{" "}
            <span className="font-normal text-text-dim">{signal.direction}</span>
          </span>
        )}
        {signal.direction === "flat" && (
          <span className="text-data text-text-faint" title="Change is below the noise threshold">
            – little changed
          </span>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <Stat label="% of float" value={pct(read.percentOfFloat)} />
        <Stat label="Days to cover" value={num(read.daysToCover)} />
        <Stat label="Shares short" value={millions(read.sharesShort)} />
      </div>

      {/* Staleness is part of the reading, not a footnote. */}
      <p className="mt-2 text-micro text-text-faint">
        {read.settlement ? (
          <>
            As of settlement <span className="num text-text-dim">{read.settlement}</span>
            {signal.staleDays != null && (
              <>
                {" · "}
                <span className={signal.staleDays > 30 ? "text-accent-2" : ""}>
                  {signal.staleDays}d old
                </span>
              </>
            )}
            {read.priorSettlement && (
              <>
                {" · prior "}
                <span className="num">{read.priorSettlement}</span>{" "}
                <span className="num">{millions(read.sharesShortPrior)}</span>
              </>
            )}
          </>
        ) : (
          "Settlement date not reported — treat the age of this reading as unknown."
        )}
      </p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border bg-panel px-2 py-2">
      <div className="text-micro uppercase tracking-wide text-text-faint">{label}</div>
      <div className="num mt-1 text-data font-semibold text-text">{value}</div>
    </div>
  );
}
