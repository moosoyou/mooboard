/** Curated one-click watchlist groups. */
export interface Preset {
  id: string;
  label: string;
  symbols: string[];
}

/**
 * China / HK-listed biopharmaceutical names, ordered by market cap (largest
 * first), validated against Yahoo Finance (market caps as of 2026-06).
 * Drug developers & innovative biotech only — excludes med-devices, health
 * services/e-pharmacy (JD/Ali Health), CROs aside, data centers, etc.
 */
export const PRESETS: Preset[] = [
  {
    id: "china-biopharma",
    label: "China Biopharma",
    symbols: [
      "2359.HK", // WuXi AppTec
      "1276.HK", // Hengrui Pharma
      "6160.HK", // BeiGene / BeOne Medicines
      "3692.HK", // Hansoh Pharmaceutical
      "1801.HK", // Innovent Biologics
      "2269.HK", // WuXi Biologics
      "1177.HK", // Sino Biopharmaceutical
      "9926.HK", // Akeso
      "1093.HK", // CSPC Pharmaceutical
      "1099.HK", // Sinopharm
      "2196.HK", // Fosun Pharma
      "9995.HK", // RemeGen
      "1530.HK", // 3SBio
      "2696.HK", // Shanghai Henlius Biotech
      "1548.HK", // Genscript Biotech
      "0867.HK", // China Medical System
      "2162.HK", // Keymed Biosciences
      "0512.HK", // Grand Pharmaceutical
      "1877.HK", // Junshi Biosciences
      "9606.HK", // Duality Biologics
      "6855.HK", // Ascentage Pharma
      "1681.HK", // Consun Pharmaceutical
      "1672.HK", // Ascletis Pharma
      "1952.HK", // Everest Medicines
      "2171.HK", // CARsgen Therapeutics
      "2616.HK", // CStone Pharmaceuticals
      "0570.HK", // China Traditional Chinese Medicine
      "9966.HK", // Alphamab Oncology
      "2256.HK", // Abbisko Therapeutics
      "2005.HK", // SSY Group
      "6826.HK", // Haohai Biological
      "1167.HK", // Jacobio Pharmaceuticals
      "2552.HK", // Hua Medicine
      "6996.HK", // Antengene
      "2511.HK", // HighTide Therapeutics
      "9939.HK", // Kintor Pharmaceutical
      "2257.HK", // Sirnaomics
    ],
  },
  {
    id: "us-megacap",
    label: "US Megacap",
    symbols: ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA"],
  },
  {
    id: "crypto",
    label: "Crypto",
    symbols: [
      "BTC-USD", "ETH-USD", "SOL-USD", "BNB-USD", "XRP-USD",
      "DOGE-USD", "ADA-USD", "AVAX-USD", "LINK-USD", "TRX-USD",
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
];
