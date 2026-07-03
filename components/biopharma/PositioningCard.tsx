"use client";

import type { ReactNode } from "react";
import { usePositioning } from "@/lib/hooks";
import { colorClass } from "@/lib/format";
import { isPlainUsTicker } from "@/lib/biopharma/positioningStats";

/** Signed percent, e.g. "+4.2%" / "-3.1%" (ASCII sign, matches the tape). */
function signedPct(n: number): string {
  return `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(n).toFixed(1)}%`;
}

/** One fact row — matches the drawer's Fact grid (label · value, "—" when
 * absent), so positioning reads as more of the same factual sheet. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 py-1.5 text-[12px]">
      <span className="text-text-faint">{label}</span>
      <span className="text-text-dim">{children}</span>
    </div>
  );
}

const Dash = () => <span className="num text-text-dim">—</span>;

/**
 * Market-positioning card for the trial drawer: the sponsor ticker's short
 * interest, analyst estimate-revision direction, and same-day sector-relative
 * move, sitting beside the trial's clinical facts. STATES, never interprets —
 * factual cells only, no bullish/bearish/gap language (mirrors RegimeStrip's
 * discipline). US-market signals: a non-US sponsor and any field a source can't
 * supply render "—", never a fabricated zero.
 */
export function PositioningCard({ symbol }: { symbol: string }) {
  const { data, isLoading, isError } = usePositioning(symbol);
  const usListed = isPlainUsTicker(symbol.toUpperCase());

  const si = data?.shortInterest ?? null;
  const siParts: string[] = [];
  if (si?.percentOfFloat != null) siParts.push(`${(si.percentOfFloat * 100).toFixed(1)}% of float`);
  if (si?.daysToCover != null) siParts.push(`${si.daysToCover.toFixed(1)} days to cover`);

  const rev = data?.revisions ?? null;
  const counts =
    rev && rev.down30d != null && rev.up30d != null
      ? `${rev.down30d} down / ${rev.up30d} up last 30d`
      : null;

  const sr = data?.sectorRelative ?? null;
  const spreadText =
    sr == null ? null : sr.spreadPp === 0 ? "0.0pp" : `${sr.spreadPp > 0 ? "+" : "-"}${Math.abs(sr.spreadPp).toFixed(1)}pp`;

  return (
    <section className="mt-4 border-t border-border/60 pt-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-text-faint">Market positioning</span>
        <span className="num text-[10px] uppercase tracking-wide text-text-faint">{symbol}</span>
      </div>

      {isLoading ? (
        <div className="py-2 text-[11px] text-text-faint">Reading positioning…</div>
      ) : isError ? (
        <div className="py-2 text-[11px] text-text-faint">Couldn&apos;t load positioning right now.</div>
      ) : (
        <div className="divide-y divide-border/50">
          <Row label="Short interest">
            {si && siParts.length ? <span className="num">{siParts.join(" · ")}</span> : <Dash />}
          </Row>

          <Row label="Est. revisions">
            {rev ? (
              <span>
                {counts ? <span className="num">{counts}</span> : null}
                {rev.epsPct30d != null && (
                  <span className={`num ${counts ? "ml-1" : ""} ${colorClass(rev.epsPct30d)}`}>
                    {counts ? "· " : ""}est {signedPct(rev.epsPct30d)} vs 30d
                  </span>
                )}
                {counts == null && rev.epsPct30d == null && rev.epsPct90d != null && (
                  <span className={`num ${colorClass(rev.epsPct90d)}`}>est {signedPct(rev.epsPct90d)} vs 90d</span>
                )}
              </span>
            ) : (
              <Dash />
            )}
          </Row>

          <Row label="Vs sector">
            {sr && spreadText ? (
              <span>
                <span className={`num ${colorClass(sr.spreadPp)}`}>{spreadText} vs biotech</span>
                <span className="ml-1 text-[10px] text-text-faint">
                  ({signedPct(sr.stockPct)} · ^NBI {signedPct(sr.benchPct)} · today)
                </span>
              </span>
            ) : (
              <Dash />
            )}
          </Row>
        </div>
      )}

      <div className="mt-2 text-[10px] leading-snug text-text-faint">
        {usListed
          ? "Point-in-time facts from public filings and market quotes — short interest & estimate revisions via Yahoo; sector move vs the Nasdaq Biotech index (^NBI), same day. Not advice."
          : "Short interest, estimate revisions, and the biotech-relative move are US-market signals — shown as “—” for non-US listings rather than fabricated. Not advice."}
      </div>
    </section>
  );
}
