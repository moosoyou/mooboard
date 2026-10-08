import { NextResponse } from "next/server";
import { LADDERS_5MK, LADDERS_PRIOR, ladderFixtureEnabled } from "@/lib/kbeauty/fixtures/ladders5mk";
import { aliasesFrom, attributeTitle } from "@/lib/kbeauty/attribution";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { getLatestPair, hasBankedData } from "@/lib/kbeauty/shelfStore.supabase";
import { SHELF_CACHE_CONTROL } from "@/lib/kbeauty/cachePolicy";
import type { ShelfCapture } from "@/lib/kbeauty/shelf";

// Node runtime: both the store and the ladder fixture are server-only, so none
// of this data enters the client bundle.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

/**
 * Amazon Top-100 ladders for the K-beauty board — latest capture plus the prior
 * one, so the client can diff them.
 *
 * Reads BANKED rows. The committed two-day fixture is served only in local
 * development with KB_LADDER_FIXTURE=1 (ladderFixtureEnabled — the trade
 * fixture's gate): fixture numbers are not facts, so a deployed build with an
 * empty store answers with no ladders at all rather than a demo snapshot.
 * `source` says which.
 *
 * Brand attribution runs HERE, at read time, against the live universe map —
 * never pre-baked into stored rows. A ladder with brands frozen in cannot pick
 * up a brand added to universe.ts later, and that exact staleness once hid 10
 * charting SKUs whose brands were already mapped. Re-attributing on every read
 * makes the map the single source of truth and retro-fits the whole history.
 *
 * Cached at the edge like the history route (see SHELF_CACHE_CONTROL): the
 * rows change once a day, and uncached every load paid the full store read.
 * The fixture carries the same policy; the 500 carries none, so a failed read
 * cannot outlive the failure. That is only safe because the fixture now means
 * an EMPTY store and nothing else: `hasBankedData` throws on a store error
 * (it used to answer "nothing banked"), so a blip lands in the uncached 500
 * below rather than in a cached "demo snapshot" for every viewer.
 */
function attribute(
  captures: Record<string, ShelfCapture>,
  aliases: ReturnType<typeof aliasesFrom>,
): Record<string, ShelfCapture> {
  const out: Record<string, ShelfCapture> = {};
  for (const [market, cap] of Object.entries(captures)) {
    out[market] = {
      ...cap,
      slots: cap.slots.map((s) => {
        if (!s.title) return { ...s, brand: undefined };
        const hit = attributeTitle(s.title, aliases, market);
        return hit ? { ...s, brand: hit.brand } : { ...s, brand: undefined };
      }),
    };
  }
  return out;
}

export async function GET() {
  const aliases = aliasesFrom(KBEAUTY_COMPANIES);
  try {
    if (await hasBankedData()) {
      const { latest, prior } = await getLatestPair();
      if (Object.keys(latest).length > 0) {
        return NextResponse.json(
          {
            latest: attribute(latest, aliases),
            prior: attribute(prior, aliases),
            source: "banked",
            capturedAt: Object.values(latest)[0]?.date ?? null,
          },
          { headers: { "Cache-Control": SHELF_CACHE_CONTROL } },
        );
      }
    }
  } catch (e) {
    // A store failure must not silently degrade to the fixture and present a
    // frozen snapshot as if it were live. Say so.
    return NextResponse.json({ error: `store read failed: ${String(e)}` }, { status: 500 });
  }

  if (!ladderFixtureEnabled()) {
    return NextResponse.json({ latest: {}, prior: {}, source: "banked", capturedAt: null }, { headers: { "Cache-Control": SHELF_CACHE_CONTROL } });
  }
  return NextResponse.json(
    {
      latest: attribute(LADDERS_5MK, aliases),
      prior: attribute(LADDERS_PRIOR, aliases),
      source: "fixture",
      capturedAt: LADDERS_5MK.US?.date ?? null,
    },
    { headers: { "Cache-Control": SHELF_CACHE_CONTROL } },
  );
}
