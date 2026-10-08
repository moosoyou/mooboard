import type { PooledReadStats } from "./tradeStore.supabase";

/**
 * The Server-Timing header the trade read routes send, so a cold read can be
 * measured in production (browser devtools, or `curl -sI`) without logs:
 * `read;dur=812.4;desc="17760 rows, 20 groups", fold;dur=143.0`.
 */
export function tradeServerTiming(readMs: number, foldMs: number, stats: PooledReadStats): string {
  return `read;dur=${readMs.toFixed(1)};desc="${stats.rows} rows, ${stats.groups} groups", fold;dur=${foldMs.toFixed(1)}`;
}
