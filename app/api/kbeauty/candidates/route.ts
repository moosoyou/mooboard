import { NextRequest, NextResponse } from "next/server";
import { aliasesFrom, attributeTitle } from "@/lib/kbeauty/attribution";
import { KBEAUTY_COMPANIES } from "@/lib/kbeauty/universe";
import { rankCandidates } from "@/lib/kbeauty/candidates";
import { getCandidateWindow } from "@/lib/kbeauty/shelfStore.supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The window now spans every banked ladder, so a 30-day read is roughly
 *  30,000 slot rows paged sequentially at 1,000 a request. Sixty seconds is
 *  margin over that, not a target — a read that timed out would surface as a
 *  failed queue, which is honest but useless. */
export const maxDuration = 60;

const MIN_DAYS = 1;
const MAX_DAYS = 30;
const DEFAULT_DAYS = 7;
const MAX_CANDIDATES = 80;

/** Parse `?days`, falling back to the default for anything unusable.
 *
 *  The missing-parameter case needs its own branch: `searchParams.get` returns
 *  null, `Number(null)` is 0, and 0 IS finite — so a `Number.isFinite` guard
 *  sails straight past the default and clamps to a one-day window. Verified. */
function parseDays(raw: string | null): number {
  if (raw == null || raw.trim() === "") return DEFAULT_DAYS;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_DAYS;
  return Math.min(MAX_DAYS, Math.max(MIN_DAYS, Math.trunc(n)));
}

/**
 * Unmapped SKUs — Top-100 slots whose titles match no brand in the universe map.
 *
 * NO FIXTURE FALLBACK, deliberately, unlike the ladders route. The ladders board
 * falls back to a committed snapshot so it is never blank, but a review queue
 * fed by a canned fixture would ask for decisions about products nobody
 * captured. With nothing banked this returns an empty report with `scanned: 0`,
 * and the UI renders that as "no captures yet" rather than "nothing to review".
 *
 * Attribution runs here, at read time, against the live map — so the moment a
 * brand is added to `universe.ts` it drops out of this queue on the next load,
 * with no re-collection and no separate bookkeeping of what has been triaged.
 */
export async function GET(req: NextRequest) {
  const days = parseDays(req.nextUrl.searchParams.get("days"));
  // Territory scope stripped ON PURPOSE. The queue asks "has the map decided
  // this name?", not "is this listing a K-brand here?". A Physiogel listing on
  // amazon.de is a decided name — LG H&H's rights stop at Asia-Pacific and
  // North America — so it is known, not a brand awaiting triage.
  const aliases = aliasesFrom(KBEAUTY_COMPANIES).map(({ markets: _territory, ...a }) => a);
  try {
    const slots = await getCandidateWindow(days);
    const report = rankCandidates(
      slots,
      (title) => attributeTitle(title, aliases) != null,
      MAX_CANDIDATES,
    );
    return NextResponse.json({ ...report, days });
  } catch (e) {
    // A store failure must not read as an empty queue — an empty queue means
    // "nothing unmapped", which is the opposite of "we could not look".
    return NextResponse.json({ error: `candidate read failed: ${String(e)}` }, { status: 500 });
  }
}
