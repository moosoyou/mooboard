import "server-only";
import { getYahooQuoteSummary } from "@/lib/providers";
import { isPlainUsTicker } from "@/lib/format";
import { parseShortRead, type ShortRead } from "./shortPositioning";

/**
 * Fetch short positioning for a watchlist.
 *
 * BOUNDED IN TIME, not just in count. Short interest is per-symbol — Yahoo has
 * no batch form for quoteSummary — so a 40-name watchlist is 40 requests, and a
 * slow upstream turns an optional panel into a dead route. That exact failure
 * took /api/biopharma/pipeline down when EMBL-EBI degraded: a cap on how MANY
 * calls ran, none on how LONG. Past the deadline the remaining names come back
 * as unread rather than the request dying around them.
 *
 * The modules requested here MATCH the biopharma positioning batch, so both
 * share Yahoo's 6h server cache instead of each paying for the same symbol.
 */
const MODULES = ["defaultKeyStatistics", "earningsTrend"];
const CONCURRENCY = 6;
const DEADLINE_MS = 12_000;

export interface ShortBatch {
  reads: ShortRead[];
  /** US names the deadline was hit before reaching — unread, NOT uncrowded. */
  unread: string[];
}

export async function getShortReads(symbols: string[]): Promise<ShortBatch> {
  const all = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
  const reads: ShortRead[] = [];
  const unread: string[] = [];

  // Non-US listings cost ZERO network — they are not covered by the US short
  // interest regime, and that is an answer, not a lookup.
  const us: string[] = [];
  for (const sym of all) {
    if (isPlainUsTicker(sym)) us.push(sym);
    else reads.push(parseShortRead(sym, null));
  }

  const deadline = Date.now() + DEADLINE_MS;
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, us.length) }, async () => {
      while (i < us.length) {
        const sym = us[i++];
        if (Date.now() >= deadline) {
          unread.push(sym);
          continue;
        }
        const qs = await getYahooQuoteSummary(sym, MODULES).catch(() => null);
        // A failed fetch yields a covered read with null legs, which the ranker
        // reports as `noData` — distinct from "not covered" and from "low".
        reads.push(parseShortRead(sym, qs?.defaultKeyStatistics ?? null));
      }
    }),
  );

  return { reads, unread: unread.sort() };
}
