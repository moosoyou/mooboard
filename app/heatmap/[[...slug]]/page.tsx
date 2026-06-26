import { Dashboard } from "@/components/Dashboard";

// Optional catch-all under /heatmap: matches /heatmap and /heatmap/<class>/<…>.
// The heatmap sub-state (class / category / mode) is read from the URL by
// MoversPanel via usePathname, so this wrapper just opens the Heatmap view.
export default function HeatmapPage() {
  return <Dashboard initial={{ view: "heatmap" }} />;
}
