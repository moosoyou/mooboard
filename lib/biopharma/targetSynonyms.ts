/**
 * Presentational gene → clinical-shorthand map. ChEMBL's authoritative target
 * label is the HGNC gene symbol (PDCD1, ERBB2, GLP1R); investors and clinicians
 * use a conventional shorthand (PD-1, HER2, GLP-1). These are well-established
 * equivalences for the same protein — this map ONLY changes the human-readable
 * label, never the underlying target identity (which stays the ChEMBL fact with
 * its chembl_id in the generated data).
 *
 * Genes whose symbol already IS the conventional name (EGFR, MET, KRAS, RET,
 * ALK, BTK, JAK1, TYK2, CD38, DLL3, TIGIT, TSLP, APOL1, CFTR, PCSK9 …) are
 * intentionally absent — the formatter falls back to the gene symbol unchanged.
 */
export const TARGET_SHORTHAND: Record<string, string> = {
  // Immuno-oncology checkpoints
  PDCD1: "PD-1",
  CD274: "PD-L1",
  CTLA4: "CTLA-4",
  LAG3: "LAG-3",
  HAVCR2: "TIM-3",

  // T-cell engager / antibody antigens
  CD3D: "CD3",
  CD3E: "CD3",
  CD3G: "CD3",
  MS4A1: "CD20",
  TNFRSF17: "BCMA",

  // Receptor tyrosine kinases / growth factors
  ERBB2: "HER2",
  ERBB3: "HER3",
  KDR: "VEGFR2",
  FLT1: "VEGFR1",
  MET: "MET",

  // Metabolic / incretin
  GIPR: "GIP",
  GLP1R: "GLP-1",
  GCGR: "glucagon",
  IAPP: "amylin",

  // Hormone receptors
  ESR1: "ER",
  AR: "AR",

  // Cytokines / immunology
  IL23A: "IL-23",
  IL12B: "IL-12/23",
  IL13: "IL-13",
  IL4R: "IL-4Rα",
  IL5: "IL-5",
  IL5RA: "IL-5Rα",
  IL6R: "IL-6R",
  IL17A: "IL-17A",
  IL1B: "IL-1β",
  IL1A: "IL-1α",
  IL31RA: "IL-31R",
  TNFSF15: "TL1A",
  TNFRSF4: "OX40",

  // Apoptosis
  BCL2: "BCL-2",
  BCL2L1: "BCL-xL",

  // DNA-damage / kinases
  PARP1: "PARP",
  PARP2: "PARP",
  PIK3CA: "PI3Kα",
  AKT1: "AKT",

  // Coagulation / complement
  F11: "Factor XIa",
  TFPI: "TFPI",
  C5: "C5",
  CFB: "Factor B",

  // Lipids / cardiometabolic
  LPA: "Lp(a)",
  CYP11B2: "aldosterone synthase",
  MYH7: "cardiac myosin",

  // Neuro / CNS
  APP: "amyloid-β",
  SNCA: "α-synuclein",
  SCN10A: "NaV1.8",
  CALCA: "CGRP",
  CALCRL: "CGRP",
  CHRM1: "M1",
  CHRM4: "M4",
  DRD1: "D1",
  DRD5: "D5",

  // Other notable
  EPAS1: "HIF-2α",
  HIF2A: "HIF-2α",
  FCGRT: "FcRn",
  GPRC5D: "GPRC5D",
  S1PR1: "S1P",
  P2RX3: "P2X3",
  CRBN: "cereblon",
  CD52: "CD52",

  // ADC antibody antigens / payloads
  TACSTD2: "TROP2",
  TNFRSF8: "CD30",
  NECTIN4: "Nectin-4",
  FOLR1: "FRα",
  TUBB4B: "tubulin",

  // Kinases / RTKs needing a conventional name
  NTRK1: "TRK",
  NTRK2: "TRK",
  NTRK3: "TRK",
  PDGFRB: "PDGFRβ",
  VEGFA: "VEGF",

  // Cytokines / receptors
  IL3RA: "CD123",
  IFNAR1: "IFNAR",
  MPL: "TPO-R",
  C5AR1: "C5aR",
  CD40LG: "CD40L",
  TNFSF4: "OX40L",
  TNFRSF13C: "BAFF-R",
  INHBA: "activin A",

  // Hematology factors
  F8: "Factor VIII",
  F9: "Factor IX",

  // CNS / other
  HCRTR2: "OX2R",
  OPRK1: "κ-opioid",
};

/** The clinical shorthand for a gene symbol, or the gene symbol itself when no
 * shorthand is registered (the symbol already reads as the conventional name). */
export function geneShorthand(gene: string): string {
  return TARGET_SHORTHAND[gene.toUpperCase()] ?? gene;
}

/** ChEMBL labels several viral targets with the uninformative gene "pol"; the
 * protein name carries the real identity. Returns a shorthand for those known
 * cases, else null (so the formatter keeps its normal gene/prefName fallback). */
export function prefNameShorthand(prefName: string): string | null {
  const p = prefName.toLowerCase();
  if (p.includes("integrase")) return "HIV integrase";
  if (p.includes("reverse transcriptase")) return "HIV RT";
  return null;
}

/** Cytotoxic ADC payload targets — their presence alongside an antibody antigen
 * marks an antibody-drug conjugate, rendered as "<antigen> ADC". */
export const PAYLOAD_GENES = new Set(["TUBB4B", "TOP1"]);
