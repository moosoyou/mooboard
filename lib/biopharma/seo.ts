import { PRESETS } from "../presets";

/** Display names for the SEO biopharma universe, so company pages have clean
 * titles even before catalyst data resolves. Falls back to the ticker. */
const NAMES: Record<string, string> = {
  LLY: "Eli Lilly",
  NVO: "Novo Nordisk",
  JNJ: "Johnson & Johnson",
  ABBV: "AbbVie",
  "RO.SW": "Roche",
  MRK: "Merck & Co.",
  AZN: "AstraZeneca",
  NVS: "Novartis",
  PFE: "Pfizer",
  AMGN: "Amgen",
  SNY: "Sanofi",
  BMY: "Bristol Myers Squibb",
  GSK: "GSK",
  TAK: "Takeda",
  "BAYN.DE": "Bayer",
  VRTX: "Vertex Pharmaceuticals",
  GILD: "Gilead Sciences",
  ZTS: "Zoetis",
  "4519.T": "Chugai Pharmaceutical",
  REGN: "Regeneron",
  MRNA: "Moderna",
  BIIB: "Biogen",
  "4503.T": "Astellas Pharma",
  "4568.T": "Daiichi Sankyo",
  "4578.T": "Otsuka Holdings",
  ARGX: "argenx",
  ALNY: "Alnylam Pharmaceuticals",
  BNTX: "BioNTech",
  "CSL.AX": "CSL",
  "MRK.DE": "Merck KGaA",
  "4523.T": "Eisai",
  "207940.KS": "Samsung Biologics",
  GMAB: "Genmab",
  "UCB.BR": "UCB",
  "600276.SS": "Hengrui Pharmaceuticals",
  INCY: "Incyte",
  "068270.KS": "Celltrion",
  TEVA: "Teva Pharmaceutical",
  BMRN: "BioMarin",
  NBIX: "Neurocrine Biosciences",
  EXEL: "Exelixis",
  JAZZ: "Jazz Pharmaceuticals",
  RPRX: "Royalty Pharma",
  UTHR: "United Therapeutics",
  HALO: "Halozyme",
  ZLAB: "Zai Lab",
  "1801.HK": "Innovent Biologics",
  "2269.HK": "WuXi Biologics",
  "1093.HK": "CSPC Pharmaceutical",
  "1177.HK": "Sino Biopharmaceutical",
};

/** The biopharma universe that gets indexable catalyst pages — single-sourced
 * from the curated "Global Pharma/Biotech 50" preset so it never drifts. */
export const BIO_SEO_SYMBOLS: string[] =
  PRESETS.find((p) => p.id === "bio-global-50")?.symbols ?? [];

export function bioName(symbol: string): string {
  return NAMES[symbol] ?? symbol;
}

/** URL-safe slug for a ticker (`RO.SW` → `ro-sw`, `4519.T` → `4519-t`) and back,
 * so company catalyst pages get clean paths. */
export function tickerToSlug(symbol: string): string {
  return symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const SLUG_TO_SYMBOL = new Map(BIO_SEO_SYMBOLS.map((s) => [tickerToSlug(s), s]));

/** Resolve a slug back to its ticker. Known universe slugs map exactly; unknown
 * slugs are upper-cased as a best-effort (single-segment tickers like `mrna`). */
export function slugToTicker(slug: string): string {
  return SLUG_TO_SYMBOL.get(slug.toLowerCase()) ?? slug.toUpperCase();
}
