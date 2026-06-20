/** Curated one-click watchlist groups. */
export interface Preset {
  id: string;
  label: string;
  symbols: string[];
}

export const PRESETS: Preset[] = [
  {
    id: "hk-healthcare",
    label: "HK Healthcare",
    symbols: [
      "2269.HK", // WuXi Biologics
      "2359.HK", // WuXi AppTec
      "1177.HK", // Sino Biopharmaceutical
      "1093.HK", // CSPC Pharmaceutical
      "3692.HK", // Hansoh Pharmaceutical
      "1801.HK", // Innovent Biologics
      "6160.HK", // BeiGene / BeOne
      "9926.HK", // Akeso
      "6618.HK", // JD Health
      "0241.HK", // Alibaba Health
      "2196.HK", // Fosun Pharma
      "1099.HK", // Sinopharm
    ],
  },
  {
    id: "us-megacap",
    label: "US Megacap",
    symbols: ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA"],
  },
];
