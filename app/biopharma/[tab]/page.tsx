import { Dashboard } from "@/components/Dashboard";

// Catches the simple Biopharma subtabs (catalyst, clinical, deal, regulatory,
// commercial). The richer pipeline & capital-flow tabs have their own static
// route segments (which take precedence over this dynamic one).
const KNOWN = new Set(["catalyst", "clinical", "deal", "regulatory", "commercial", "guidelines", "all"]);

export default async function BiopharmaTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  const biopharmaTab = KNOWN.has(tab) ? tab : "all";
  return <Dashboard initial={{ view: "biopharma", biopharmaTab }} />;
}
