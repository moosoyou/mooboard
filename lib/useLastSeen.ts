"use client";

import { useEffect, useState } from "react";

const KEY = "mooboard.home.lastSeen.v1";

/**
 * When the user last opened the home screen — the anchor for "what changed
 * since you last looked".
 *
 * Read once on mount and then IMMEDIATELY advanced to now, so the value handed
 * back is the previous visit, not this one. That ordering is the whole point: a
 * tile that stamped the visit first would compare against itself and always
 * read "nothing since you last looked".
 *
 * Null on the very first visit (nothing to compare), and null when storage is
 * unavailable — both render as "first look", never as a fabricated window.
 * Stays in the browser like every other preference.
 */
export function useLastSeen(): { lastSeen: string | null; hydrated: boolean } {
  const [lastSeen, setLastSeen] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let previous: string | null = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw && !Number.isNaN(Date.parse(raw))) previous = raw;
      localStorage.setItem(KEY, new Date().toISOString());
    } catch {
      previous = null;
    }
    setLastSeen(previous);
    setHydrated(true);
  }, []);

  return { lastSeen, hydrated };
}
