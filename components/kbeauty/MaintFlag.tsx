"use client";

import { useLayoutEffect } from "react";
import { useSearchParams } from "next/navigation";
import { parseMaintFlag } from "@/lib/kbeauty/boardTabs";

/**
 * Reads the maintainers' flag (`?maint=1`) and reports it to the board on
 * every navigation — a Back or Forward, a tab move, and a router.push that
 * changes only the query, such as the header's K-Beauty button taking
 * /kbeauty?maint=1 to /kbeauty. It was a popstate subscription, which missed
 * that last kind: the URL lost the flag while the tab bar kept the
 * maintainers' tab.
 *
 * Renders nothing. KBeautyBoard mounts it under <Suspense fallback={null}>:
 * useSearchParams on a prerendered page renders only on the client, up to
 * the nearest Suspense boundary, so the boundary keeps that to this reader —
 * the board itself is still in the HTML — and the HTML never carries the
 * flag (the board renders with it unknown, which shows no maintainers' tab).
 *
 * A layout effect, so the board re-renders with the new flag before the
 * browser paints the move.
 */
export function MaintFlag({ onRead }: { onRead: (on: boolean) => void }) {
  const on = parseMaintFlag(useSearchParams().toString());
  useLayoutEffect(() => onRead(on), [on, onRead]);
  return null;
}
