"use client";

import { useEffect, useState } from "react";
import {
  MOA_SNAPSHOT,
  MOA_SOURCE,
  MOA_STALE_DAYS,
  moaSnapshotAgeDays,
} from "@/lib/biopharma/moaTargets";

/**
 * Provenance and AGE of the molecular-target snapshot.
 *
 * The targets under each asset come from a file refreshed by a scheduled job,
 * and that job can stop delivering without anything appearing to break: the file
 * still parses, the matrix still renders, assets just quietly resolve to no
 * target. It ran stale for 53 days exactly that way — good snapshots were being
 * produced daily and never reaching production, while the board reported ~6%
 * target coverage as though that were the finding rather than the symptom.
 *
 * So the age is stated, not implied. Past MOA_STALE_DAYS it is called out in
 * warning tone, because at that point thin coverage is more likely a stalled
 * sync than a real absence of mapped targets — and the reader deserves to know
 * which of those they are looking at.
 *
 * The date is rendered server-side (it is a constant in the committed file); the
 * age is filled in after mount. Computing "N days old" during render would make
 * the server and client disagree on an ISR-cached page.
 */
export function MoaSnapshotNote() {
  const [age, setAge] = useState<number | null>(null);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setAge(moaSnapshotAgeDays(today));
  }, []);

  if (!MOA_SNAPSHOT.syncedAt) {
    return (
      <p className="text-label leading-snug text-accent-2">
        Target snapshot carries no sync date — treat its age as unknown.
      </p>
    );
  }

  const stale = age != null && age > MOA_STALE_DAYS;
  const date = MOA_SNAPSHOT.syncedAt.slice(0, 10);

  return (
    <p className={`text-label leading-snug ${stale ? "text-accent-2" : "text-text-faint"}`}>
      Targets from a {MOA_SOURCE} snapshot dated <span className="num">{date}</span>
      {age != null && (
        <>
          {" · "}
          <span className={stale ? "font-semibold" : ""}>{age} days old</span>
        </>
      )}
      {MOA_SNAPSHOT.assetsResolved != null && MOA_SNAPSHOT.assetsScanned != null && (
        <>
          {" · "}
          <span className="num">{MOA_SNAPSHOT.assetsResolved}</span>/
          <span className="num">{MOA_SNAPSHOT.assetsScanned}</span> assets resolved when it was built
        </>
      )}
      {stale && (
        <>
          {" — "}assets showing no target may simply be missing from a snapshot this
          old, rather than having none.
        </>
      )}
    </p>
  );
}
