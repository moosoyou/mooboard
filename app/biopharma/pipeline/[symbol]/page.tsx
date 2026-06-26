import { Dashboard } from "@/components/Dashboard";

export default async function BiopharmaPipelineSymbolPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <Dashboard initial={{ view: "biopharma", biopharmaTab: "pipeline", symbol: symbol.toUpperCase() }} />;
}
