import { Dashboard } from "@/components/Dashboard";

// The Overview. Tabs and Shelf views live under it ([...slug]); the board
// reads which one from the path (lib/kbeauty/routeState.ts), so this wrapper
// only opens the K-beauty view. Metadata (noindex) is on the layout.
export default function KBeautyPage() {
  return <Dashboard initial={{ view: "kbeauty" }} />;
}
