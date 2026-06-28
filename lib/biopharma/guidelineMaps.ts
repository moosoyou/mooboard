export type GuidelineDiseaseId = "nsclc" | "breast";
export type GuidelineTone = "biomarker" | "targeted" | "io" | "chemo" | "endocrine" | "adc" | "conditional";
export type GuidelineSourceStatus = "source-backed" | "needs-professional-audit";

export interface GuidelineSource {
  body: string;
  title: string;
  url: string;
  versionOrYear: string;
  lastVerified: string;
  status: GuidelineSourceStatus;
  note?: string;
}

export interface GuidelineNode {
  id: string;
  lane: string;
  label: string;
  segment: string;
  setting: string;
  role: string;
  treatmentClass: string;
  tone: GuidelineTone;
  shape: "solid" | "dashed";
  whyItMatters: string;
  watchAreas: string[];
  linkedAssets: { name: string; company: string; status: "approved" | "pipeline/context" }[];
  source: GuidelineSource;
}

export interface GuidelineMap {
  id: GuidelineDiseaseId;
  disease: string;
  setting: string;
  subtitle: string;
  sourceFrame: string;
  nodes: GuidelineNode[];
}

const verifiedDate = "2026-06-28";

const nccnNsclc: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Metastatic Non-Small Cell Lung Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/lung-metastatic-patient.pdf",
  versionOrYear: "Open patient guideline PDF; professional guideline cross-check required before exact regimen-grade use",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Prototype uses high-level branch/class mapping from an official NCCN patient guideline source. It does not reproduce professional guideline tables.",
};

const nccnBreast: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Invasive Breast Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/breast-invasive-patient.pdf",
  versionOrYear: "Open patient guideline PDF; professional guideline cross-check required before exact regimen-grade use",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Prototype uses subtype/treatment-class landscape mapping from an official NCCN patient guideline source. Exact line-by-line regimen ordering should be audited before expansion.",
};

export const GUIDELINE_MAPS: GuidelineMap[] = [
  {
    id: "nsclc",
    disease: "NSCLC",
    setting: "Advanced / metastatic",
    subtitle: "Biomarker-first treatment-setting map for lung cancer landscape understanding.",
    sourceFrame: "NCCN patient guideline source · no copied tables · educational landscape only",
    nodes: [
      {
        id: "nsclc-driver-testing",
        lane: "Diagnostic gate",
        label: "Actionable driver testing",
        segment: "Molecular testing before systemic treatment selection",
        setting: "Advanced / metastatic NSCLC",
        role: "Guideline map entry point",
        treatmentClass: "Biomarker-directed branch",
        tone: "biomarker",
        shape: "solid",
        whyItMatters: "Defines whether the pathway is targeted-therapy led or immunotherapy/chemotherapy led.",
        watchAreas: ["test completeness", "turnaround time", "tissue vs liquid biopsy context"],
        linkedAssets: [],
        source: nccnNsclc,
      },
      {
        id: "nsclc-egfr-alk-ros1",
        lane: "Driver-positive",
        label: "EGFR / ALK / ROS1 branches",
        segment: "Oncogenic driver-positive disease",
        setting: "Advanced / metastatic NSCLC",
        role: "Targeted therapy class node",
        treatmentClass: "Driver-matched targeted therapy",
        tone: "targeted",
        shape: "solid",
        whyItMatters: "Large-value commercial nodes where CNS efficacy, resistance coverage, and sequencing shape competition.",
        watchAreas: ["CNS activity", "resistance mutation coverage", "combination intensity", "tolerability"],
        linkedAssets: [
          { name: "Tagrisso", company: "AstraZeneca", status: "approved" },
          { name: "Rybrevant / Lazcluze", company: "Johnson & Johnson", status: "approved" },
          { name: "Alecensa", company: "Roche", status: "approved" },
        ],
        source: nccnNsclc,
      },
      {
        id: "nsclc-other-drivers",
        lane: "Driver-positive",
        label: "RET / METex14 / BRAF / NTRK / HER2 / KRAS G12C",
        segment: "Additional actionable molecular subsets",
        setting: "Advanced / metastatic NSCLC",
        role: "Smaller biomarker-defined treatment nodes",
        treatmentClass: "Targeted therapy or biomarker-defined later-line class",
        tone: "targeted",
        shape: "dashed",
        whyItMatters: "Smaller prevalence nodes can still drive meaningful catalyst and BD value because treatment is biomarker-defined.",
        watchAreas: ["prevalence", "line of therapy", "response durability", "companion diagnostics"],
        linkedAssets: [
          { name: "Retevmo", company: "Eli Lilly", status: "approved" },
          { name: "Krazati", company: "BMS", status: "approved" },
          { name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" },
        ],
        source: nccnNsclc,
      },
      {
        id: "nsclc-driver-negative-pdl1-high",
        lane: "No actionable driver",
        label: "PD-L1-high branch",
        segment: "No actionable driver; PD-L1 expression guides IO-containing choices",
        setting: "Advanced / metastatic NSCLC",
        role: "Immunotherapy-containing treatment node",
        treatmentClass: "PD-1/PD-L1 ± chemotherapy class",
        tone: "io",
        shape: "solid",
        whyItMatters: "Separates IO-led competition from targeted-therapy competition and clarifies why PD-L1 cutoffs matter.",
        watchAreas: ["PD-L1 cutoff", "chemo-sparing vs combo use", "histology", "immune toxicity"],
        linkedAssets: [
          { name: "Keytruda", company: "Merck", status: "approved" },
          { name: "Tecentriq", company: "Roche", status: "approved" },
          { name: "Opdivo / Yervoy", company: "BMS", status: "approved" },
        ],
        source: nccnNsclc,
      },
      {
        id: "nsclc-driver-negative-low-pdl1",
        lane: "No actionable driver",
        label: "PD-L1 low/negative branch",
        segment: "No actionable driver; lower PD-L1 expression",
        setting: "Advanced / metastatic NSCLC",
        role: "IO-chemo backbone node",
        treatmentClass: "Immunotherapy + platinum chemotherapy backbone",
        tone: "chemo",
        shape: "solid",
        whyItMatters: "Frames broad all-comer competition where chemo backbone, histology, and safety influence adoption.",
        watchAreas: ["histology", "chemo backbone", "toxicity burden", "maintenance strategy"],
        linkedAssets: [
          { name: "Keytruda + chemotherapy", company: "Merck", status: "approved" },
          { name: "Opdivo combinations", company: "BMS", status: "approved" },
        ],
        source: nccnNsclc,
      },
    ],
  },
  {
    id: "breast",
    disease: "Breast cancer",
    setting: "Metastatic / recurrent landscape",
    subtitle: "Subtype-first treatment-setting map for breast cancer landscape understanding.",
    sourceFrame: "NCCN patient guideline source · subtype landscape prototype · educational only",
    nodes: [
      {
        id: "breast-subtyping",
        lane: "Diagnostic gate",
        label: "Subtype and biomarker classification",
        segment: "HR / HER2 / triple-negative plus mutation context",
        setting: "Metastatic / recurrent breast cancer",
        role: "Guideline map entry point",
        treatmentClass: "Subtype-directed branch",
        tone: "biomarker",
        shape: "solid",
        whyItMatters: "Breast cancer treatment logic starts with receptor biology, then line of therapy and prior exposure.",
        watchAreas: ["ER/PR status", "HER2 status", "germline mutations", "prior endocrine/HER2 exposure"],
        linkedAssets: [],
        source: nccnBreast,
      },
      {
        id: "breast-hr-her2-negative",
        lane: "HR+/HER2-",
        label: "Endocrine backbone branch",
        segment: "Hormone receptor-positive / HER2-negative disease",
        setting: "Metastatic / recurrent breast cancer",
        role: "Endocrine-based treatment node",
        treatmentClass: "Endocrine therapy combinations and pathway inhibitors",
        tone: "endocrine",
        shape: "solid",
        whyItMatters: "A large commercial node where resistance biology drives CDK4/6, SERD, PI3K/AKT/mTOR, and oral endocrine competition.",
        watchAreas: ["endocrine sensitivity", "ESR1", "PIK3CA/AKT pathway", "CDK4/6 sequencing"],
        linkedAssets: [
          { name: "Ibrance", company: "Pfizer", status: "approved" },
          { name: "Kisqali", company: "Novartis", status: "approved" },
          { name: "Orserdu", company: "Menarini / Stemline", status: "approved" },
        ],
        source: nccnBreast,
      },
      {
        id: "breast-her2-positive",
        lane: "HER2+",
        label: "HER2-directed branch",
        segment: "HER2-positive disease",
        setting: "Metastatic / recurrent breast cancer",
        role: "HER2-targeted treatment node",
        treatmentClass: "HER2 antibodies, TKIs, and ADCs",
        tone: "targeted",
        shape: "solid",
        whyItMatters: "One of oncology's clearest targeted-treatment franchises, with ADC sequencing and CNS activity shaping competition.",
        watchAreas: ["ADC sequencing", "CNS activity", "cardiac safety", "prior HER2 exposure"],
        linkedAssets: [
          { name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" },
          { name: "Kadcyla", company: "Roche", status: "approved" },
          { name: "Tukysa", company: "Pfizer", status: "approved" },
        ],
        source: nccnBreast,
      },
      {
        id: "breast-tnbc",
        lane: "TNBC",
        label: "Triple-negative branch",
        segment: "Hormone receptor-negative / HER2-negative disease",
        setting: "Metastatic / recurrent breast cancer",
        role: "IO / chemo / ADC landscape node",
        treatmentClass: "PD-1/chemo, chemotherapy, ADC, and mutation-directed classes",
        tone: "io",
        shape: "solid",
        whyItMatters: "High-unmet-need node where PD-L1, germline mutation status, and ADC positioning affect market structure.",
        watchAreas: ["PD-L1 status", "germline BRCA/PALB2", "ADC line of therapy", "toxicity"],
        linkedAssets: [
          { name: "Keytruda", company: "Merck", status: "approved" },
          { name: "Trodelvy", company: "Gilead", status: "approved" },
          { name: "PARP inhibitors", company: "AstraZeneca / Pfizer", status: "approved" },
        ],
        source: nccnBreast,
      },
      {
        id: "breast-her2-low-adc",
        lane: "HER2-low / ADC context",
        label: "HER2-low ADC branch",
        segment: "HER2-low or adjacent ADC-defined disease context",
        setting: "Metastatic / recurrent breast cancer",
        role: "ADC-defined cross-subtype node",
        treatmentClass: "Antibody-drug conjugate class",
        tone: "adc",
        shape: "dashed",
        whyItMatters: "Shows how ADCs can create treatment nodes that cut across older receptor-only buckets.",
        watchAreas: ["IHC definition", "prior chemotherapy", "ILD/pneumonitis safety", "sequencing"],
        linkedAssets: [
          { name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" },
          { name: "Trodelvy", company: "Gilead", status: "approved" },
        ],
        source: nccnBreast,
      },
    ],
  },
];

export function getGuidelineMap(id: GuidelineDiseaseId): GuidelineMap {
  return GUIDELINE_MAPS.find((m) => m.id === id) ?? GUIDELINE_MAPS[0];
}

export function guidelineSourceIsComplete(source: GuidelineSource): boolean {
  return Boolean(source.body && source.title && source.url && source.versionOrYear && source.lastVerified && source.status);
}
