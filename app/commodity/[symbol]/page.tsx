import { Dashboard } from "@/components/Dashboard";

export default async function CommoditySymbolPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <Dashboard initial={{ view: "commodity", symbol: symbol.toUpperCase() }} />;
}
