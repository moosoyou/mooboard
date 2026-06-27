import { Dashboard } from "@/components/Dashboard";

// Root "/" is the PM Lens monitor-wall home. Every board (equity, crypto,
// heatmap, biopharma, …) is a deep-linkable route-wrapper page rendering this
// same shell with initial state — one source of truth, no duplication.
export default function Home() {
  return <Dashboard initial={{ view: "home" }} />;
}
