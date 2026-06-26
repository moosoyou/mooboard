import { Dashboard } from "@/components/Dashboard";

export default async function BiopharmaCapitalFlowWindowPage({ params }: { params: Promise<{ window: string }> }) {
  const { window } = await params;
  return <Dashboard initial={{ view: "biopharma", biopharmaTab: "capital-flow", window }} />;
}
