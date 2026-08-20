"use client";

import { useState } from "react";
import { useShortPositioning } from "@/lib/equity/useShortPositioning";
import type { ConcentrationRow, Crowding } from "@/lib/equity/shortPositioning";

/**
 * Where the short positioning in YOUR watchlist is concentrated.
 *
 * Two setups that look alike on a single number and are not the same trade, so
 * they are separated rather than merged into one "high short interest" list:
 *
 *   SQUEEZE   crowded AND slow to exit — the shorts cannot leave quickly.
 *             High short interest alone is not this: a megacap can clear its
 *             entire short interest in an afternoon.
 *   BUILDING  shorts added into the last settlement — direction of travel,
 *             which a level tells you nothing about.
 *
 * THREE KINDS OF ABSENCE are kept apart, because collapsing them would let a
 * failed read look like an all-clear: not covered (non-US listing), unread (the
 * request ran out of time), and genuinely uncrowded.
 */

const CROWDING_STYLE: Record<Crowding, string> = {
  extreme: "text-down",
  high: "text-accent-3",
  moderate: "text-text-dim",
  low: "text-text-faint",
};

const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);

export function ShortConcentration({
  symbols,
  onSelect,
}: {
  symbols: string[];
  onSelect?: (symbol: string) => void;
}) {
  const [squeezeOnly, setSqueezeOnly] = useState(false);
  const q = useShortPositioning(symbols);

  if (!symbols.length) return null;

  return (
    <section className="rounded-xl border border-border bg-panel-2/40 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">
          Short concentration
        </h3>
        <span className="text-micro uppercase tracking-wider text-text-faint">
          Your watchlist · {symbols.length} names
        </span>
      </div>

      {q.isPending ? (
        <p className="mt-2 text-xs text-text-faint">Reading short interest…</p>
      ) : q.isError ? (
        <p className="mt-2 text-xs text-accent-2">
          Couldn’t read short interest — a failed load, not an all-clear on positioning.
        </p>
      ) : (
        <Body
          data={q.data}
          squeezeOnly={squeezeOnly}
          toggle={() => setSqueezeOnly((v) => !v)}
          onSelect={onSelect}
        />
      )}
    </section>
  );
}

function Body({
  data,
  squeezeOnly,
  toggle,
  onSelect,
}: {
  data: ReturnType<typeof useShortPositioning>["data"] & object;
  squeezeOnly: boolean;
  toggle: () => void;
  onSelect?: (symbol: string) => void;
}) {
  const rows = squeezeOnly ? data.rows.filter((r) => r.signal.squeeze) : data.rows;

  return (
    <>
      <p className="mt-1.5 text-xs leading-snug text-text">
        <b className="num">{data.crowded}</b> crowded ·{" "}
        <b className={`num ${data.squeezes ? "text-down" : ""}`}>{data.squeezes}</b> squeeze setup
        {data.squeezes === 1 ? "" : "s"} · <b className="num">{data.builds}</b> building
      </p>
      <p className="mt-0.5 text-micro text-text-faint">
        Crowding is % of float; a squeeze needs slow exit too (days to cover ≥ 5).
        {data.settlement && (
          <>
            {" "}
            All as of settlement <span className="num text-text-dim">{data.settlement}</span>.
          </>
        )}
      </p>

      {data.rows.length > 0 && (
        <button
          type="button"
          onClick={toggle}
          className={`mt-2 rounded border px-2 py-0.5 text-micro uppercase tracking-wider ${
            squeezeOnly
              ? "border-accent-2/50 bg-panel-2 text-text"
              : "border-border text-text-faint hover:text-text-dim"
          }`}
        >
          {squeezeOnly ? "Squeeze setups" : "All names"}
        </button>
      )}

      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-text-faint">
          {data.rows.length === 0
            ? "No name in this watchlist has readable short interest."
            : "No squeeze setups — nothing here is both crowded and slow to exit."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border/30">
          {rows.map((row) => (
            <Row key={row.read.symbol} row={row} onSelect={onSelect} />
          ))}
        </ul>
      )}

      {/* Absences, kept distinct — each means something different. */}
      {(data.uncovered.length > 0 || data.noData.length > 0 || data.unread.length > 0) && (
        <div className="mt-2 space-y-0.5 text-micro">
          {data.unread.length > 0 && (
            <p className="text-accent-2">
              {data.unread.join(", ")} — unread this request, not a reading of zero.
            </p>
          )}
          {data.uncovered.length > 0 && (
            <p className="text-text-faint">
              {data.uncovered.join(", ")} — not covered by US short-interest reporting.
            </p>
          )}
          {data.noData.length > 0 && (
            <p className="text-text-faint">{data.noData.join(", ")} — no short interest reported.</p>
          )}
        </div>
      )}
    </>
  );
}

function Row({ row, onSelect }: { row: ConcentrationRow; onSelect?: (s: string) => void }) {
  const { read, signal } = row;
  return (
    <li
      className={`flex items-center gap-2 py-1.5 ${onSelect ? "cursor-pointer hover:bg-panel-2/40" : ""}`}
      onClick={onSelect ? () => onSelect(read.symbol) : undefined}
    >
      <span className="num w-16 shrink-0 text-data font-semibold text-text">{read.symbol}</span>
      <span className={`num w-14 shrink-0 text-right text-data ${CROWDING_STYLE[signal.crowding ?? "low"]}`}>
        {pct(read.percentOfFloat)}
      </span>
      <span className="num w-12 shrink-0 text-right text-data text-text-dim" title="Days to cover">
        {read.daysToCover == null ? "—" : `${read.daysToCover.toFixed(1)}d`}
      </span>
      <span className="min-w-0 flex-1 truncate text-right text-micro">
        {signal.squeeze && <span className="font-semibold text-down">squeeze</span>}
        {signal.squeeze && signal.direction && signal.direction !== "flat" && " · "}
        {signal.direction === "build" && <span className="text-down">building {pct(signal.changePct)}</span>}
        {signal.direction === "cover" && (
          <span className="text-up">covering {pct(Math.abs(signal.changePct ?? 0))}</span>
        )}
        {!signal.squeeze && signal.direction === "flat" && <span className="text-text-faint">flat</span>}
      </span>
    </li>
  );
}
