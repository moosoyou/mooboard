import "server-only";

import { gzipSync } from "node:zlib";
import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";

/**
 * Raw page snapshots — the append-only observation underneath every parse.
 *
 * House rule: banked data is raw observations, derived views are computed at
 * read time. The ladder store honours that for RANKS, but the faceout detail
 * (title, rating, count, image) is a PARSE, and a parse that is wrong on the
 * day stays wrong for that day unless the page it read is kept: the French
 * rating label went unparsed for 55 days and those counts are gone. Keeping the
 * HTML makes every future parser fix — seller of record, coupon badges, a price
 * — retro-applicable to the whole history instead of starting from zero.
 *
 * Storage: the private `kb-raw` bucket, `{node}/{marketplace}/{date}/p{n}.html.gz`.
 * A page gzips from ~430 KB to ~60 KB, so a full day — 13 lanes across three
 * nodes and six marketplaces, two pages each — is ~1.6 MB. Failures here must never block banking the ladder —
 * the cron records them in its summary and moves on.
 */
export const RAW_BUCKET = "kb-raw";

function db() {
  const client = getSupabaseAdmin();
  if (!client)
    throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — refusing to no-op");
  return client;
}

export function rawPagePath(node: string, marketplace: string, date: string, page: number, ok: boolean): string {
  return `${node}/${marketplace}/${date}/p${page}${ok ? "" : ".failed"}.html.gz`;
}

/** Store each page gzipped. `ok` marks whether the capture these pages produced
 *  was banked; a failed capture's pages are kept too — they are the only
 *  evidence of WHY a day is a hole. */
export async function putRawPages(
  node: string,
  marketplace: string,
  date: string,
  pages: { page: number; html: string }[],
  ok: boolean,
): Promise<{ stored: number }> {
  let stored = 0;
  for (const { page, html } of pages) {
    const body = gzipSync(Buffer.from(html, "utf8"));
    const { error } = await db()
      .storage.from(RAW_BUCKET)
      .upload(rawPagePath(node, marketplace, date, page, ok), body, {
        contentType: "application/gzip",
        upsert: true,
      });
    if (error) throw new Error(`raw page upload failed (${marketplace} p${page}): ${error.message}`);
    stored += 1;
  }
  return { stored };
}
