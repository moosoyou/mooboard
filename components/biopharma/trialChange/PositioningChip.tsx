import { isPlainUsTicker, formatSiPct, formatSpreadPp, type CompactPositioning } from "@/lib/biopharma/positioningStats";
import { colorClass } from "@/lib/format";

/**
 * Compact inline positioning chip: two facts only — short interest + same-day
 * sector-relative move — for a row's LEAD covered ticker. Renders ONLY for a
 * present, plain-US lead with loaded positioning carrying at least one real fact.
 * Each field independently "—" when its source is null (never a fabricated 0);
 * non-US / unmapped / sponsor-only rows get no chip. Reuses the drawer card's
 * exact SI/spread formatters + colorClass; states facts, no interpretation.
 * Shared by the universe feed and the home "trials in your holdings" tile.
 */
export function PositioningChip({ lead, pos }: { lead: string | undefined; pos: CompactPositioning | undefined }) {
  if (!lead || !isPlainUsTicker(lead) || !pos) return null;
  const si = pos.shortInterest?.percentOfFloat ?? null;
  const spread = pos.sectorRelative?.spreadPp ?? null;
  if (si == null && spread == null) return null; // nothing to state → no chip
  return (
    <span className="flex items-baseline gap-1 whitespace-nowrap text-[10px] text-text-faint">
      <span aria-hidden className="opacity-50">·</span>
      <span className="num">SI {si != null ? formatSiPct(si) : "—"}</span>
      <span aria-hidden className="opacity-50">·</span>
      <span className={`num ${colorClass(spread)}`}>{spread != null ? formatSpreadPp(spread) : "—"}</span>
    </span>
  );
}
