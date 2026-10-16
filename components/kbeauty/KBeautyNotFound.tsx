"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import NextNotFound from "next/dist/client/components/builtin/not-found";
import { KBEAUTY_BASE, kbeautyStaticSlugs } from "@/lib/kbeauty/routeState";

/** Nothing to subscribe to: the address is read once per mount. */
const noSubscription = () => () => {};
const readPath = () => window.location.pathname;

/** Every K-beauty address there is: the Overview and each tab or view under it. */
const KNOWN = new Set([KBEAUTY_BASE, ...kbeautyStaticSlugs().map((s) => `${KBEAUTY_BASE}/${s.join("/")}`)]);

/**
 * The app's 404 (app/not-found.tsx). Outside the K-beauty board it is Next's
 * own page, unchanged. Under /kbeauty it says the address is not one of the
 * board's, in the board's colours, with the way back: the board, and the
 * address itself when only its case was wrong (/kbeauty/Shelf). The board's
 * layout is not around it — a not-found inside the layout would draw the
 * whole board above the 404 (see app/kbeauty/[...slug]/page.tsx).
 *
 * The address is read in the browser: the 404 page is served the same for
 * every unmatched address, so the server cannot tell which board it was.
 * Until it is read, Next's own page. The tab keeps the app's title: a <title>
 * rendered here never reached the tab, and one set from an effect would
 * overwrite the root layout's and outlive the page.
 */
export function NotFoundBody() {
  const path = useSyncExternalStore(noSubscription, readPath, () => null);
  const lower = path?.toLowerCase().replace(/\/+$/, "") ?? "";
  if (!path || !(lower === KBEAUTY_BASE || lower.startsWith(`${KBEAUTY_BASE}/`))) return <NextNotFound />;
  const fixed = lower !== path && KNOWN.has(lower) ? lower : null;
  return (
    // data-board: the board's own text shades (globals.css), as on the board.
    <main data-board="kbeauty" className="flex flex-1 items-center justify-center bg-bg px-4 py-16 text-text">
      <div className="max-w-md">
        <p className="text-micro font-semibold uppercase tracking-wider text-text-faint">K-Beauty · 404</p>
        <h1 className="mt-1 text-lg font-semibold">This page is not on the board.</h1>
        <p className="mt-1 text-data text-text-dim">
          <span className="num break-all">{path}</span> is not one of the K-beauty board’s tabs or views.
        </p>
        <p className="mt-3 flex flex-col gap-1 text-data">
          {fixed && (
            <Link href={fixed} className="text-text underline decoration-dotted underline-offset-2 hover:text-accent-2">
              Open <span className="num">{fixed}</span> →
            </Link>
          )}
          <Link href={KBEAUTY_BASE} className="text-text underline decoration-dotted underline-offset-2 hover:text-accent-2">
            Open the K-beauty board →
          </Link>
        </p>
      </div>
    </main>
  );
}
