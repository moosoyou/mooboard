import { NextResponse } from "next/server";
import { LADDERS_5MK, LADDERS_PRIOR } from "@/lib/kbeauty/fixtures/ladders5mk";
import { aliasesFrom, attributeTitle } from "@/lib/kbeauty/attribution";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import type { ShelfCapture } from "@/lib/kbeauty/shelf";

// Node runtime: the ladder fixture is server-only so it never enters the
// client bundle (~6,300 lines of captured slots).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Amazon Top-100 ladders for the K-beauty board — latest capture plus the
 * prior one, so the client can diff them.
 *
 * Currently reads a committed fixture of two real captures. When the scheduled
 * collector lands this route swaps to reading banked rows from Supabase and the
 * client contract is unchanged — which is the point of putting it behind a
 * route rather than importing the data directly into a component.
 *
 * Brand attribution runs HERE, at read time, against the live universe map —
 * never pre-baked into the stored ladder. That matters: a ladder with brands
 * frozen in cannot pick up a brand added to universe.ts later, and that exact
 * staleness once hid 10 charting SKUs (Dr.Althea, celimax, Dr.Melaxin and
 * others were in the map but unmatched in the data). Re-attributing on every
 * read makes the map the single source of truth.
 */

/** Re-attribute every titled slot against the current universe. */
function attribute(captures: Record<string, ShelfCapture>, aliases: ReturnType<typeof aliasesFrom>) {
  const out: Record<string, ShelfCapture> = {};
  for (const [market, cap] of Object.entries(captures)) {
    out[market] = {
      ...cap,
      slots: cap.slots.map((s) => {
        if (!s.title) return { ...s, brand: undefined };
        const hit = attributeTitle(s.title, aliases);
        return hit ? { ...s, brand: hit.brand } : { ...s, brand: undefined };
      }),
    };
  }
  return out;
}
export async function GET() {
  try {
    const aliases = aliasesFrom(KBEAUTY_COMPANIES);
    return NextResponse.json({
      latest: attribute(LADDERS_5MK, aliases),
      prior: attribute(LADDERS_PRIOR, aliases),
      source: "fixture",
      capturedAt: LADDERS_5MK.US?.date ?? null,
    });
  } catch (e) {
    // Fail loud: a broken read must surface as an error the board can render
    // honestly, never as an empty set that would read as "no SKUs charting".
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
