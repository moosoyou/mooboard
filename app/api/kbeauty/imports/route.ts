import { NextResponse } from "next/server";
import { IMPORTS_CACHE_CONTROL, IMPORTS_EMPTY_CACHE_CONTROL } from "@/lib/kbeauty/cachePolicy";
import { censusFixtureRows, importFixtureRows, importsFixtureEnabled, importsUsFixtureEnabled } from "@/lib/kbeauty/fixtures/importFixture";
import { buildImportPayload, type ImportObs, type ImportPayload } from "@/lib/kbeauty/importShare";
import { importStoreNotProvisioned, readAllImportObs } from "@/lib/kbeauty/importStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** ~30,000 banked rows in three paged reads side by side, then a small fold. */
export const maxDuration = 60;

export type { ImportPayload };

/**
 * Korea's share of Japan's, the EU-27's and the US's own HS 3304 imports, folded
 * server-side (lib/kbeauty/importShare.ts) into the view's payload: per
 * market, the latest full 12 months, the same window a year earlier when like
 * for like, the calendar years, the ranks and every sentence the view prints.
 *
 * States:
 *  · the dev fixture (KB_IMPORTS_FIXTURE=1, never in production): the real
 *    public files captured under the test fixtures, through the real parsers —
 *    marked `source: "fixture"` with a banner the view shows unmissably;
 *  · the US preview (KB_IMPORTS_US_FIXTURE=1, never on Vercel — see
 *    importsUsFixtureEnabled): while the store holds no US row, the captured
 *    Census answers are added to the stored rows, through the real parser,
 *    under a banner naming the US block — uncached;
 *  · tables not provisioned (no Supabase config, or scripts/kbeauty-imports.sql
 *    not run): a 200 with `provisioned: false` and no markets — the view says
 *    nothing is banked yet; it never falls back to the fixture (but for the US
 *    preview above);
 *  · a store failure: an UNCACHED 500 — but never the kg column missing:
 *    before scripts/kbeauty-imports-koreas-share.sql the store reads without
 *    it (importStore.supabase.ts), and the blocks simply have no Value and
 *    weight row;
 *  · otherwise 200 with every market that has a full 12-month window.
 */
export async function GET() {
  const now = new Date();
  if (importsFixtureEnabled()) {
    const payload = buildImportPayload({ rows: importFixtureRows(), now, source: "fixture", provisioned: false });
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  }
  let rows: ImportObs[];
  let provisioned = true;
  try {
    rows = await readAllImportObs();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!importStoreNotProvisioned(message)) return NextResponse.json({ error: `import share read failed: ${message}`, kind: "failed" }, { status: 500 });
    rows = [];
    provisioned = false;
  }
  if (importsUsFixtureEnabled() && !rows.some((r) => r.reporter === "US")) {
    const payload = buildImportPayload({ rows: [...rows, ...censusFixtureRows()], now, source: "banked", provisioned, usFixture: true });
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  }
  if (!provisioned) {
    const payload = buildImportPayload({ rows: [], now, source: "banked", provisioned: false });
    return NextResponse.json(payload, { headers: { "Cache-Control": IMPORTS_EMPTY_CACHE_CONTROL } });
  }
  const payload = buildImportPayload({ rows, now, source: "banked", provisioned: true });
  return NextResponse.json(payload, { headers: { "Cache-Control": payload.markets.length ? IMPORTS_CACHE_CONTROL : IMPORTS_EMPTY_CACHE_CONTROL } });
}
