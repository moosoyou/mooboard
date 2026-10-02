import type { Metadata } from "next";
import { Dashboard } from "@/components/Dashboard";

// On the layout, not the page, so every K-beauty address — /kbeauty and each
// tab or Shelf view under it — is noindex, including any added later.
export const metadata: Metadata = {
  title: "K-Beauty · Mooboard",
  // Private coverage workspace — also disallowed in robots.ts and absent from
  // sitemap.ts, so it is not a public surface.
  robots: { index: false, follow: false },
};

/**
 * The board lives HERE, not in the pages. A layout stays mounted while its
 * child segment changes, so a move between tabs and Shelf views (router.push
 * from KBeautyBoard) keeps the board — the open Reference drawer, the Shelf
 * view last shown — instead of remounting it with each page. The pages under
 * it (page.tsx, [...slug]/page.tsx) render nothing: they exist so that each
 * address is a real route with its own router-tree entry, which is what lets
 * Back and Forward restore it, even after a refresh. The board reads the tab
 * and view from usePathname() (lib/kbeauty/routeState.ts).
 */
export default function KBeautyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Dashboard initial={{ view: "kbeauty" }} />
      {children}
    </>
  );
}
