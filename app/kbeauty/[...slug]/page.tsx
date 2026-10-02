import { Dashboard } from "@/components/Dashboard";
import { kbeautyStaticSlugs } from "@/lib/kbeauty/routeState";

// Every tab and Shelf view under /kbeauty: /kbeauty/shelf[/today|movement|
// history|distributor], /kbeauty/exports, /kbeauty/companies and, for
// maintainers, /kbeauty/unmapped?maint=1. The board derives the tab and view
// from the path itself (usePathname + lib/kbeauty/routeState.ts), so this
// wrapper only opens the K-beauty view; a path the board does not define
// opens the Overview. The known paths are prerendered.
export function generateStaticParams() {
  return kbeautyStaticSlugs().map((slug) => ({ slug }));
}

export default function KBeautyTabPage() {
  return <Dashboard initial={{ view: "kbeauty" }} />;
}
