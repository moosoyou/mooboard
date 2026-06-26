import { Dashboard } from "@/components/Dashboard";

export default async function CryptoSymbolPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <Dashboard initial={{ view: "crypto", symbol: symbol.toUpperCase() }} />;
}
