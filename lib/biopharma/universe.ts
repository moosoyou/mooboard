/**
 * Curated biopharma universe — stable reference facts (company, therapeutic
 * areas, modalities, themes, peers) used to TAG events and build the
 * read-through peer graph. This is authored reference data, not fabricated
 * event data: it never asserts anything about a specific event.
 *
 * Ordered roughly by news prominence; the live engine fetches the top slice to
 * stay within the Finnhub free tier (see engine.ts LIVE_LIMIT).
 */

export interface BioEntry {
  symbol: string;
  company: string;
  diseaseAreas: string[];
  modalities: string[];
  themes: string[];
  /** Peer tickers within this universe (for read-through). */
  peers: string[];
}

export const BIOPHARMA_UNIVERSE: BioEntry[] = [
  {
    symbol: "LLY",
    company: "Eli Lilly",
    diseaseAreas: ["Diabetes", "Obesity", "Alzheimer's"],
    modalities: ["GLP-1", "Small molecule", "Monoclonal antibody"],
    themes: ["Cardiometabolic", "Incretin"],
    peers: ["NVO", "AMGN", "PFE"],
  },
  {
    symbol: "NVO",
    company: "Novo Nordisk",
    diseaseAreas: ["Diabetes", "Obesity"],
    modalities: ["GLP-1", "Peptide"],
    themes: ["Cardiometabolic", "Incretin"],
    peers: ["LLY", "AMGN"],
  },
  {
    symbol: "MRK",
    company: "Merck",
    diseaseAreas: ["Oncology", "Vaccines", "Infectious disease"],
    modalities: ["PD-1 / IO", "Monoclonal antibody", "Vaccine"],
    themes: ["Immuno-oncology"],
    peers: ["BMY", "PFE", "AZN"],
  },
  {
    symbol: "PFE",
    company: "Pfizer",
    diseaseAreas: ["Oncology", "Vaccines", "Infectious disease"],
    modalities: ["Vaccine", "ADC", "Small molecule"],
    themes: ["Post-COVID pipeline"],
    peers: ["MRK", "BMY", "MRNA"],
  },
  {
    symbol: "ABBV",
    company: "AbbVie",
    diseaseAreas: ["Immunology", "Oncology", "Neuroscience"],
    modalities: ["Monoclonal antibody", "ADC", "Small molecule"],
    themes: ["Immunology franchise"],
    peers: ["JNJ", "BMY"],
  },
  {
    symbol: "BMY",
    company: "Bristol Myers Squibb",
    diseaseAreas: ["Oncology", "Immunology", "Cardiovascular"],
    modalities: ["PD-1 / IO", "Cell therapy", "Small molecule"],
    themes: ["Immuno-oncology"],
    peers: ["MRK", "PFE"],
  },
  {
    symbol: "AMGN",
    company: "Amgen",
    diseaseAreas: ["Obesity", "Oncology", "Inflammation"],
    modalities: ["Monoclonal antibody", "Bispecific", "GLP-1"],
    themes: ["Biologics"],
    peers: ["REGN", "LLY"],
  },
  {
    symbol: "GILD",
    company: "Gilead Sciences",
    diseaseAreas: ["Virology", "Oncology"],
    modalities: ["Small molecule", "Cell therapy", "ADC"],
    themes: ["HIV franchise"],
    peers: ["MRK", "VRTX"],
  },
  {
    symbol: "VRTX",
    company: "Vertex Pharmaceuticals",
    diseaseAreas: ["Cystic fibrosis", "Pain", "Renal"],
    modalities: ["Small molecule", "Gene editing"],
    themes: ["Rare disease"],
    peers: ["GILD"],
  },
  {
    symbol: "REGN",
    company: "Regeneron",
    diseaseAreas: ["Immunology", "Ophthalmology", "Oncology"],
    modalities: ["Monoclonal antibody", "Bispecific"],
    themes: ["Biologics"],
    peers: ["AMGN", "SNY"],
  },
  {
    symbol: "JNJ",
    company: "Johnson & Johnson",
    diseaseAreas: ["Immunology", "Oncology", "Neuroscience"],
    modalities: ["Monoclonal antibody", "CAR-T", "Small molecule"],
    themes: ["Diversified pharma"],
    peers: ["ABBV", "MRK"],
  },
  {
    symbol: "NVS",
    company: "Novartis",
    diseaseAreas: ["Oncology", "Cardiovascular", "Immunology"],
    modalities: ["RNAi", "Radioligand", "Small molecule"],
    themes: ["Targeted therapy"],
    peers: ["PFE", "MRK"],
  },
  {
    symbol: "AZN",
    company: "AstraZeneca",
    diseaseAreas: ["Oncology", "Respiratory", "Cardiometabolic"],
    modalities: ["ADC", "Monoclonal antibody", "Small molecule"],
    themes: ["Oncology pipeline"],
    peers: ["MRK", "GSK"],
  },
  {
    symbol: "GSK",
    company: "GSK",
    diseaseAreas: ["Vaccines", "Respiratory", "Oncology", "HIV"],
    modalities: ["Vaccine", "Monoclonal antibody"],
    themes: ["Vaccines"],
    peers: ["SNY", "AZN"],
  },
  {
    symbol: "MRNA",
    company: "Moderna",
    diseaseAreas: ["Vaccines", "Oncology", "Rare disease"],
    modalities: ["mRNA"],
    themes: ["mRNA platform"],
    peers: ["PFE", "BNTX"],
  },
  {
    symbol: "BIIB",
    company: "Biogen",
    diseaseAreas: ["Alzheimer's", "Neurology", "Rare disease"],
    modalities: ["Monoclonal antibody", "Antisense"],
    themes: ["Neuroscience"],
    peers: ["LLY", "IONS"],
  },
  {
    symbol: "BNTX",
    company: "BioNTech",
    diseaseAreas: ["Oncology", "Vaccines"],
    modalities: ["mRNA", "Cell therapy"],
    themes: ["mRNA platform"],
    peers: ["MRNA", "PFE"],
  },
  {
    symbol: "SNY",
    company: "Sanofi",
    diseaseAreas: ["Immunology", "Vaccines", "Rare disease"],
    modalities: ["Monoclonal antibody", "Vaccine"],
    themes: ["Immunology"],
    peers: ["REGN", "GSK"],
  },
  {
    symbol: "GILD",
    company: "Gilead Sciences",
    diseaseAreas: ["Virology", "Oncology"],
    modalities: ["Small molecule", "Cell therapy"],
    themes: ["HIV franchise"],
    peers: ["MRK", "VRTX"],
  },
  {
    symbol: "INCY",
    company: "Incyte",
    diseaseAreas: ["Oncology", "Dermatology"],
    modalities: ["Small molecule", "JAK inhibitor"],
    themes: ["Targeted therapy"],
    peers: ["BMY"],
  },
  {
    symbol: "SRPT",
    company: "Sarepta Therapeutics",
    diseaseAreas: ["Duchenne muscular dystrophy", "Rare disease"],
    modalities: ["Gene therapy", "Antisense"],
    themes: ["Gene therapy"],
    peers: ["BMRN"],
  },
  {
    symbol: "BMRN",
    company: "BioMarin Pharmaceutical",
    diseaseAreas: ["Rare disease", "Hemophilia"],
    modalities: ["Gene therapy", "Enzyme replacement"],
    themes: ["Rare disease"],
    peers: ["SRPT"],
  },
  {
    symbol: "ALNY",
    company: "Alnylam Pharmaceuticals",
    diseaseAreas: ["Rare disease", "Cardiology"],
    modalities: ["RNAi"],
    themes: ["RNAi platform"],
    peers: ["IONS"],
  },
  {
    symbol: "IONS",
    company: "Ionis Pharmaceuticals",
    diseaseAreas: ["Neurology", "Cardiology", "Rare disease"],
    modalities: ["Antisense"],
    themes: ["Oligonucleotide platform"],
    peers: ["ALNY", "BIIB"],
  },
];

/** De-duped lookup by ticker (universe has a couple of intentional repeats for
 * readability; the Map keeps the first). */
export const BIO_BY_SYMBOL: Map<string, BioEntry> = (() => {
  const m = new Map<string, BioEntry>();
  for (const e of BIOPHARMA_UNIVERSE) if (!m.has(e.symbol)) m.set(e.symbol, e);
  return m;
})();

/** Unique tickers, in universe order — the fetch list for the live engine. */
export const BIO_SYMBOLS: string[] = [...BIO_BY_SYMBOL.keys()];

/** Resolve peer tickers to {symbol, name} pairs (skips unknown tickers). */
export function resolvePeers(symbols: string[]): { symbol: string; name: string }[] {
  return symbols
    .map((s) => BIO_BY_SYMBOL.get(s))
    .filter((e): e is BioEntry => !!e)
    .map((e) => ({ symbol: e.symbol, name: e.company }));
}
