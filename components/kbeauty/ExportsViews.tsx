"use client";

import type { MouseEvent, ReactNode } from "react";
import { exportsViews, type ExportsView } from "@/lib/kbeauty/boardTabs";
import { useLongRunFirstYear } from "@/lib/kbeauty/useTradeHistory";

type LinkProps = { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void };

/**
 * The Exports tab's frame: the view switch — Monthly, the long run, or Share
 * of imports (boardTabs.exportsViews) — above whichever view is open, the pattern the
 * Shelf and Companies tabs use. Each view is a link to its own address, so
 * Cmd/Ctrl-click opens it in a new tab and a plain click moves in place. The
 * views themselves own their scrolling and their data: the long run is
 * fetched only when it is opened, and its label says "Since {year}" from the
 * year the bank holds — read from the record line's small request on any
 * view, or the long run's own payload — and "Long run" only while neither is
 * in (useLongRunFirstYear).
 */
export function ExportsViews({ view, viewLink, children }: { view: ExportsView; viewLink: (v: ExportsView) => LinkProps; children: ReactNode }) {
  const views = exportsViews(useLongRunFirstYear());
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-1.5">
        <nav aria-label="Exports view" className="flex flex-wrap gap-1">
          {views.map((v) => (
            <a
              key={v.id}
              {...viewLink(v.id)}
              title={v.title}
              aria-current={view === v.id ? "page" : undefined}
              className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2 ${
                view === v.id ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"
              }`}
            >
              {v.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
