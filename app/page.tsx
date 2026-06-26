import { Dashboard } from "@/components/Dashboard";

// Root "/" is the default (equity) dashboard. Other views are deep-linkable via
// the route-wrapper pages (e.g. /heatmap, /biopharma/pipeline/[symbol]) which
// render this same shell with initial state — one source of truth.
export default function Home() {
  return <Dashboard />;
}
