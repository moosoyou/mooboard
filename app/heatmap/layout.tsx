import { Dashboard } from "@/components/Dashboard";

/**
 * The heatmap board lives HERE, not in the page. A layout stays mounted while
 * the page under it changes, so a toggle (router.push from MoversPanel) keeps
 * the board instead of remounting it. The page under it ([[...slug]]/page.tsx)
 * renders nothing: it exists so that each address is a real route with its
 * own router-tree entry, which is what lets Back and Forward restore it, even
 * after a refresh. MoversPanel reads the sheet from usePathname()
 * (lib/heatmapRoute.ts).
 */
export default function HeatmapLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Dashboard initial={{ view: "heatmap" }} />
      {children}
    </>
  );
}
