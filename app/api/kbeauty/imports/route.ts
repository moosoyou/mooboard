import { NextResponse } from "next/server";
import { IMPORTS_CACHE_CONTROL, IMPORTS_EMPTY_CACHE_CONTROL } from "@/lib/kbeauty/cachePolicy";
import { censusFixtureRows, importFixtureRows, importsFixtureEnabled, importsUsFixtureEnabled, nfdhFixtureQuarters } from "@/lib/kbeauty/fixtures/importFixture";
import { AU_QUARTERS_SHIPPED } from "@/lib/kbeauty/importRules";
import { buildImportPayload, type ImportObs, type ImportPayload, type ImportQtrObs } from "@/lib/kbeauty/importShare";
import { importStoreNotProvisioned, readAllImportObs, readImportQtrs } from "@/lib/kbeauty/importStore.supabase";
import { toWire } from "@/lib/kbeauty/importWire";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** ~34,000 banked rows in four paged reads side by side (Australia's ~3,600 quarters beside them, when shown), then a small fold. */
export const maxDuration = 60;

export type { ImportPayload };

/**
 * Korea's share of Japan's, the EU-27's, the US's and Australia's own HS 3304 imports
 * (Australia's: SITC 553.20, which the UN's HS–SITC correspondence maps to HS 3304), folded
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
 *  · Australia's quarterly history (kb_import_qtr) is NOT read while it is
 *    not shown (importRules.AU_QUARTERS_SHIPPED: five of its quarters fail
 *    the ABS total check): the fold gets no quarter, and Australia's block
 *    stands on its months, its calendar years from 2021. When it is shown, it
 *    is read beside the months and feeds Australia's calendar years only; and
 *    when Australian months are stored but that read fails (a missing table
 *    or a transient schema-cache answer included —
 *    importStore.supabase.readImportQtrs never reads either as empty) or
 *    comes back with no quarter, Australia's block alone is left out (logged,
 *    briefly cached) — Japan, the EU-27 and the US are still served;
 *  · otherwise 200 with every market that has a full 12-month window.
 *
 * Every answer goes out through importWire.toWire: Japan, the EU-27 and the US
 * in `markets`, Australia in `addedMarkets`, so page code that predates
 * Australia — an open tab, or a rollback while the edge holds this answer —
 * never meets a block it would throw on (useImports joins them back).
 */
export async function GET() {
  const now = new Date();
  if (importsFixtureEnabled()) {
    const payload = buildImportPayload({ rows: importFixtureRows(), quarters: AU_QUARTERS_SHIPPED ? nfdhFixtureQuarters() : [], now, source: "fixture", provisioned: false });
    return NextResponse.json(toWire(payload), { headers: { "Cache-Control": "no-store" } });
  }
  let rows: ImportObs[];
  let quarters: ImportQtrObs[] = [];
  let provisioned = true;
  // Australia's quarters, when shown, are read beside the months but apart from them: their failure never takes the other blocks down.
  const qtrRead = AU_QUARTERS_SHIPPED
    ? readImportQtrs().then(
        (q) => ({ ok: true as const, q }),
        (e: unknown) => ({ ok: false as const, message: e instanceof Error ? e.message : String(e) }),
      )
    : null;
  try {
    rows = await readAllImportObs();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!importStoreNotProvisioned(message)) return NextResponse.json({ error: `import share read failed: ${message}`, kind: "failed" }, { status: 500 });
    rows = [];
    provisioned = false;
  }
  const qtr = await qtrRead;
  let auLeftOut = false;
  // Not read (the history not shown): Australia's block stands on its months.
  if (qtr?.ok && qtr.q.length) quarters = qtr.q;
  else if (qtr && rows.some((r) => r.reporter === "AU")) {
    // Fact-only: the whole Australian block is left out rather than drawn with a long run that silently starts later; briefly cached, so it returns soon.
    console.error(`[kbeauty imports] ${qtr.ok ? "kb_import_qtr holds no quarter" : `kb_import_qtr read failed: ${qtr.message}`} — Australia's block left out`);
    rows = rows.filter((r) => r.reporter !== "AU");
    auLeftOut = true;
  }
  if (importsUsFixtureEnabled() && !rows.some((r) => r.reporter === "US")) {
    const payload = buildImportPayload({ rows: [...rows, ...censusFixtureRows()], quarters, now, source: "banked", provisioned, usFixture: true });
    return NextResponse.json(toWire(payload), { headers: { "Cache-Control": "no-store" } });
  }
  if (!provisioned) {
    const payload = buildImportPayload({ rows: [], now, source: "banked", provisioned: false });
    return NextResponse.json(toWire(payload), { headers: { "Cache-Control": IMPORTS_EMPTY_CACHE_CONTROL } });
  }
  const payload = buildImportPayload({ rows, quarters, now, source: "banked", provisioned: true });
  return NextResponse.json(toWire(payload), { headers: { "Cache-Control": payload.markets.length && !auLeftOut ? IMPORTS_CACHE_CONTROL : IMPORTS_EMPTY_CACHE_CONTROL } });
}
