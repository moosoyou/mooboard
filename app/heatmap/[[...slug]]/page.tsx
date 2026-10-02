import { heatmapStaticSlugs } from "@/lib/heatmapRoute";

// Optional catch-all under /heatmap: matches /heatmap and /heatmap/<class>/<…>.
// The board is rendered by app/heatmap/layout.tsx and MoversPanel reads the
// class / category / mode from the path itself (usePathname +
// lib/heatmapRoute.ts), so this page renders nothing: it only makes each
// address a real route. Unknown segments fall back to defaults; the canonical
// addresses are prerendered.
export function generateStaticParams() {
  return heatmapStaticSlugs().map((slug) => ({ slug }));
}

export default function HeatmapPage() {
  return null;
}
