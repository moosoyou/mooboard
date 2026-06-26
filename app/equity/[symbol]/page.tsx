import { Dashboard } from "@/components/Dashboard";

export default async function EquitySymbolPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <Dashboard initial={{ view: "equity", symbol: symbol.toUpperCase() }} />;
}
