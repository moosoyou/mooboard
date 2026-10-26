import { kbeautyStaticSlugs } from "@/lib/kbeauty/routeState";

// Every tab and view under /kbeauty: /kbeauty/shelf[/today|movement|
// track-record|history|distributor], /kbeauty/exports[/history|import-share], /kbeauty/companies,
// /kbeauty/companies/history[/amorepacific|lg-hnh|cosmax|kolmar-korea] and,
// for maintainers, /kbeauty/unmapped?maint=1. The board is rendered by
// app/kbeauty/layout.tsx and derives the tab and view from the path itself
// (usePathname + lib/kbeauty/routeState.ts), so this page renders nothing: it
// only makes each address a real route. The known paths are prerendered.
export function generateStaticParams() {
  return kbeautyStaticSlugs().map((slug) => ({ slug }));
}

// Only those paths exist: any other address under /kbeauty is a 404 (the
// root not-found page, outside this layout, so no board renders above it).
// With the default (true), /kbeauty/foo, /kbeauty/companys or
// /kbeauty/shelf/anything answered 200 with the Overview or a fallback view,
// and each distinct path was rendered on demand and cached as an ISR entry
// until the next deploy — a mistyped link opened the wrong view silently.
// No app/kbeauty/not-found.tsx: a not-found boundary here sits inside the
// layout, which would render the whole board with the 404 text below it.
export const dynamicParams = false;

export default function KBeautyTabPage() {
  return null;
}
