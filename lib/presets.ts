/** Curated one-click watchlist groups (a browsable catalog). Picking one loads
 * it as a named list; the user can then "Copy to my list" to fork an editable
 * copy. `class` routes the preset to the Equity or Crypto tab. */
export interface Preset {
  id: string;
  label: string;
  symbols: string[];
  class?: "equity" | "crypto" | "commodity";
}

export const PRESETS: Preset[] = [
  {
    id: "mag7",
    label: "US MAG7",
    symbols: ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA"],
  },
  {
    id: "us-tech",
    label: "US Technology",
    symbols: [
      "AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "AMD", "ADBE", "CSCO",
      "ACN", "IBM", "NOW", "INTU", "QCOM", "TXN", "AMAT", "MU", "INTC", "ADI",
      "LRCX", "KLAC", "PANW", "CRWD", "ANET", "SNPS", "CDNS",
    ],
  },
  {
    id: "us-financials",
    label: "US Financials",
    symbols: [
      "BRK-B", "JPM", "V", "MA", "BAC", "WFC", "GS", "MS", "AXP", "SPGI",
      "BLK", "C", "SCHW", "PGR", "CB", "MMC",
    ],
  },
  {
    id: "us-healthcare",
    label: "US Healthcare",
    symbols: [
      "LLY", "UNH", "JNJ", "ABBV", "MRK", "TMO", "ABT", "DHR", "PFE", "AMGN",
      "ISRG", "GILD", "VRTX", "BMY", "MDT", "CI", "ELV",
    ],
  },
  {
    id: "us-consumer",
    label: "US Consumer",
    symbols: [
      "AMZN", "TSLA", "HD", "MCD", "NKE", "LOW", "BKNG", "SBUX", "WMT", "COST",
      "PG", "KO", "PEP", "PM", "MDLZ", "MO", "CL",
    ],
  },
  {
    id: "us-energy-industrials",
    label: "US Energy & Industrials",
    symbols: [
      "XOM", "CVX", "COP", "SLB", "EOG", "GE", "CAT", "RTX", "HON", "UNP",
      "BA", "LMT", "DE", "ETN", "UPS",
    ],
  },
  {
    id: "china-healthcare",
    label: "China Healthcare",
    symbols: [
      "2359.HK", "1276.HK", "6160.HK", "3692.HK", "1801.HK", "2269.HK",
      "1177.HK", "9926.HK", "1093.HK", "1099.HK", "2196.HK", "9995.HK",
      "1530.HK", "2696.HK", "1548.HK", "0867.HK", "2162.HK", "1877.HK",
    ],
  },
  {
    id: "china-internet",
    label: "China Internet",
    symbols: [
      "0700.HK", "9988.HK", "3690.HK", "9618.HK", "9999.HK", "1024.HK",
      "9888.HK", "0992.HK", "9961.HK",
    ],
  },
  {
    id: "fx",
    label: "FX majors",
    symbols: [
      "EURUSD=X", "USDJPY=X", "GBPUSD=X", "USDKRW=X",
      "USDHKD=X", "USDCNY=X", "AUDUSD=X", "USDCAD=X",
    ],
  },
  {
    id: "crypto",
    label: "Crypto majors",
    class: "crypto",
    symbols: [
      "BTC-USD", "ETH-USD", "SOL-USD", "BNB-USD", "XRP-USD",
      "DOGE-USD", "ADA-USD", "AVAX-USD", "LINK-USD", "TRX-USD",
    ],
  },
  {
    // Hyperliquid tradfi perps (24/7) — active/liquid pairs only. The HL xyz
    // universe can include listed-but-inactive symbols; keep those out of the
    // one-click preset so charts do not open blank by default.
    id: "tradfi",
    label: "TradFi perps",
    class: "crypto",
    symbols: [
      "SMSN-XYZ", "SKHX-XYZ", "TSM-XYZ", "HYUNDAI-XYZ",
      "NVDA-XYZ", "AAPL-XYZ", "MSFT-XYZ", "GOOGL-XYZ", "AMZN-XYZ", "META-XYZ",
      "AVGO-XYZ", "AMD-XYZ", "ASML-XYZ", "ARM-XYZ",
      "MSTR-XYZ", "COIN-XYZ", "CRCL-XYZ", "HOOD-XYZ",
      "GOLD-XYZ", "SP500-XYZ",
    ],
  },
  {
    id: "crypto-defi",
    label: "Crypto DeFi",
    class: "crypto",
    symbols: [
      "UNI-USD", "AAVE-USD", "LINK-USD", "MKR-USD", "CRV-USD",
      "LDO-USD", "SNX-USD", "COMP-USD",
    ],
  },
  {
    id: "metals",
    label: "Metals",
    class: "commodity",
    symbols: ["GC=F", "SI=F", "PL=F", "PA=F", "HG=F"],
  },
  {
    id: "energy",
    label: "Energy",
    class: "commodity",
    symbols: ["CL=F", "BZ=F", "NG=F", "RB=F", "HO=F"],
  },
  {
    id: "agriculture",
    label: "Agriculture",
    class: "commodity",
    symbols: ["ZC=F", "ZW=F", "ZS=F", "ZL=F", "ZM=F", "LE=F", "HE=F"],
  },
  {
    id: "softs",
    label: "Softs",
    class: "commodity",
    symbols: ["KC=F", "CT=F", "SB=F", "CC=F", "OJ=F"],
  },
];
