/** Curated large-cap universe used for the Movers / Heatmap view. */
export interface UniverseEntry {
  symbol: string;
  name: string;
  sector: string;
}

export const UNIVERSE: UniverseEntry[] = [
  { symbol: "AAPL", name: "Apple", sector: "Technology" },
  { symbol: "MSFT", name: "Microsoft", sector: "Technology" },
  { symbol: "NVDA", name: "NVIDIA", sector: "Technology" },
  { symbol: "AVGO", name: "Broadcom", sector: "Technology" },
  { symbol: "ORCL", name: "Oracle", sector: "Technology" },
  { symbol: "CRM", name: "Salesforce", sector: "Technology" },
  { symbol: "AMD", name: "AMD", sector: "Technology" },
  { symbol: "ADBE", name: "Adobe", sector: "Technology" },
  { symbol: "GOOGL", name: "Alphabet", sector: "Communications" },
  { symbol: "META", name: "Meta Platforms", sector: "Communications" },
  { symbol: "NFLX", name: "Netflix", sector: "Communications" },
  { symbol: "DIS", name: "Disney", sector: "Communications" },
  { symbol: "AMZN", name: "Amazon", sector: "Consumer Disc." },
  { symbol: "TSLA", name: "Tesla", sector: "Consumer Disc." },
  { symbol: "HD", name: "Home Depot", sector: "Consumer Disc." },
  { symbol: "MCD", name: "McDonald's", sector: "Consumer Disc." },
  { symbol: "NKE", name: "Nike", sector: "Consumer Disc." },
  { symbol: "WMT", name: "Walmart", sector: "Consumer Staples" },
  { symbol: "COST", name: "Costco", sector: "Consumer Staples" },
  { symbol: "PG", name: "Procter & Gamble", sector: "Consumer Staples" },
  { symbol: "KO", name: "Coca-Cola", sector: "Consumer Staples" },
  { symbol: "PEP", name: "PepsiCo", sector: "Consumer Staples" },
  { symbol: "JPM", name: "JPMorgan", sector: "Financials" },
  { symbol: "BAC", name: "Bank of America", sector: "Financials" },
  { symbol: "WFC", name: "Wells Fargo", sector: "Financials" },
  { symbol: "GS", name: "Goldman Sachs", sector: "Financials" },
  { symbol: "MS", name: "Morgan Stanley", sector: "Financials" },
  { symbol: "V", name: "Visa", sector: "Financials" },
  { symbol: "MA", name: "Mastercard", sector: "Financials" },
  { symbol: "UNH", name: "UnitedHealth", sector: "Healthcare" },
  { symbol: "JNJ", name: "Johnson & Johnson", sector: "Healthcare" },
  { symbol: "LLY", name: "Eli Lilly", sector: "Healthcare" },
  { symbol: "PFE", name: "Pfizer", sector: "Healthcare" },
  { symbol: "MRK", name: "Merck", sector: "Healthcare" },
  { symbol: "ABBV", name: "AbbVie", sector: "Healthcare" },
  { symbol: "XOM", name: "Exxon Mobil", sector: "Energy" },
  { symbol: "CVX", name: "Chevron", sector: "Energy" },
  { symbol: "BA", name: "Boeing", sector: "Industrials" },
  { symbol: "CAT", name: "Caterpillar", sector: "Industrials" },
  { symbol: "GE", name: "GE Aerospace", sector: "Industrials" },
];

export const UNIVERSE_MAP = new Map(UNIVERSE.map((u) => [u.symbol, u]));
