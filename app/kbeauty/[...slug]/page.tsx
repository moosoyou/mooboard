import { kbeautyStaticSlugs } from "@/lib/kbeauty/routeState";

// Every tab and Shelf view under /kbeauty: /kbeauty/shelf[/today|movement|
// history|distributor], /kbeauty/exports, /kbeauty/companies and, for
// maintainers, /kbeauty/unmapped?maint=1. The board is rendered by
// app/kbeauty/layout.tsx and derives the tab and view from the path itself
// (usePathname + lib/kbeauty/routeState.ts), so this page renders nothing: it
// only makes each address a real route; a path the board does not define
// opens the Overview. The known paths are prerendered.
export function generateStaticParams() {
  return kbeautyStaticSlugs().map((slug) => ({ slug }));
}

export default function KBeautyTabPage() {
  return null;
}
