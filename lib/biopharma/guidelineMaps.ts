export type GuidelineDiseaseId = "nsclc" | "breast";
export type GuidelineTone = "biomarker" | "targeted" | "io" | "chemo" | "endocrine" | "adc" | "conditional";
export type GuidelineSourceStatus = "source-backed" | "needs-professional-audit";
export type GuidelineLine = "testing" | "first-line" | "progression" | "maintenance" | "second-line-plus";
export type GuidelineRecommendationStatus =
  | "Preferred"
  | "Other recommended"
  | "Used in certain cases"
  | "Continuation maintenance"
  | "Switch maintenance"
  | "Context / sequencing";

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

export interface GuidelineRegimenNode {
  id: string;
  segmentId: string;
  line: GuidelineLine;
  regimen: string;
  status: GuidelineRecommendationStatus;
  population: string;
  priorContext: string;
  components: string[];
  tone: GuidelineTone;
  plainMeaning: string;
  relation: string;
  source: GuidelineSource;
  citationLocator: string;
  linkedAssets: { name: string; company: string; status: "approved" | "pipeline/context" }[];
}

export interface GuidelineSegmentPathway {
  id: string;
  label: string;
  disease: GuidelineDiseaseId;
  setting: string;
  eligibility: string;
  plainLanguage: string;
  sourceFrame: string;
  nodes: GuidelineRegimenNode[];
}

const verifiedDate = "2026-06-28";

const nccnNsclc: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Metastatic Non-Small Cell Lung Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/lung-metastatic-patient.pdf",
  versionOrYear: "Based on NCCN Guidelines for Non-Small Cell Lung Cancer, Version 5.2026 — March 13, 2026",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline; transformed into Mooboard pathway nodes without reproducing proprietary professional tables.",
};

const nccnBreast: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Invasive Breast Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/breast-invasive-patient.pdf",
  versionOrYear: "Based on NCCN Guidelines for Breast Cancer, Version 2.2026 — February 27, 2026",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Breast map remains subtype-level until the regimen-level metastatic pathway audit is completed.",
};

const ascoNsclcDa: GuidelineSource = {
  body: "ASCO",
  title: "Therapy for Stage IV Non-Small Cell Lung Cancer With Driver Alterations: ASCO Living Guideline, Version 2024.3",
  url: "https://pubmed.ncbi.nlm.nih.gov/40014839/",
  versionOrYear: "Journal of Clinical Oncology, 2025 Apr; ASCO living guideline v2024.3",
  lastVerified: verifiedDate,
  status: "needs-professional-audit",
  note: "Public PubMed record verifies the guideline exists; exact recommendation text was not scraped because ASCO article page blocked automated access.",
};

const ascoNsclcNonDa: GuidelineSource = {
  body: "ASCO",
  title: "Therapy for Stage IV Non-Small Cell Lung Cancer Without Driver Alterations: ASCO Living Guideline, Version 2024.3",
  url: "https://pubmed.ncbi.nlm.nih.gov/40014838/",
  versionOrYear: "Journal of Clinical Oncology, 2025 Apr; ASCO living guideline v2024.3",
  lastVerified: verifiedDate,
  status: "needs-professional-audit",
  note: "Public PubMed record verifies the guideline exists; exact recommendation text was not scraped because ASCO article page blocked automated access.",
};

function node(
  id: string,
  segmentId: string,
  line: GuidelineLine,
  regimen: string,
  status: GuidelineRecommendationStatus,
  population: string,
  priorContext: string,
  components: string[],
  tone: GuidelineTone,
  plainMeaning: string,
  relation: string,
  citationLocator: string,
  linkedAssets: GuidelineRegimenNode["linkedAssets"] = [],
  source: GuidelineSource = nccnNsclc,
): GuidelineRegimenNode {
  return { id, segmentId, line, regimen, status, population, priorContext, components, tone, plainMeaning, relation, source, citationLocator, linkedAssets };
}

export const GUIDELINE_PATHWAYS: GuidelineSegmentPathway[] = [
  {
    id: "nsclc-egfr-common",
    disease: "nsclc",
    label: "EGFR exon 19 del / L858R",
    setting: "Advanced / metastatic NSCLC",
    eligibility: "EGFR exon 19 deletion or EGFR L858R mutation",
    plainLanguage: "This is the common EGFR-mutated lung cancer branch. The key question is what starts first, then what to do when EGFR-targeted therapy stops controlling disease.",
    sourceFrame: "NCCN patient guideline Guide 3–4; ASCO driver-alteration living guideline record linked for audit context",
    nodes: [
      node("egfr-test", "nsclc-egfr-common", "testing", "Broad molecular profiling + EGFR mutation result", "Context / sequencing", "Metastatic NSCLC before systemic therapy", "Before choosing targeted vs IO/chemo pathway", ["EGFR exon 19 deletion", "EGFR L858R"], "biomarker", "This gate routes the user to the EGFR-specific pathway instead of the driver-negative IO/chemotherapy pathway.", "If EGFR exon 19 deletion or L858R is present, move to EGFR 1L preferred options.", "Guide 2 molecular testing; Guide 3 EGFR deletions and mutations"),
      node("egfr-osimertinib", "nsclc-egfr-common", "first-line", "Osimertinib", "Preferred", "EGFR exon 19 deletion or EGFR L858R", "Initial targeted therapy", ["osimertinib"], "targeted", "A single-agent EGFR TKI preferred option in the common EGFR branch.", "On progression, consider whether disease is limited, whether current TKI still has benefit, and whether switch options apply.", "Guide 3 Targeted therapy for metastatic NSCLC with EGFR deletions and mutations", [{ name: "Tagrisso", company: "AstraZeneca", status: "approved" }]),
      node("egfr-chemo-osimertinib", "nsclc-egfr-common", "first-line", "Carboplatin or cisplatin + pemetrexed + osimertinib", "Preferred", "EGFR exon 19 deletion or EGFR L858R; adenocarcinoma / large cell / rare NSCLC types", "Initial targeted therapy intensification", ["platinum", "pemetrexed", "osimertinib"], "chemo", "A chemo-EGFR combination option explicitly listed as preferred for non-squamous/rare histology context.", "Progression can route to datopotamab deruxtecan or lazertinib + amivantamab per Guide 4 context.", "Guide 3 EGFR exon 19 deletion or EGFR L858R mutation; Guide 4 progression after chemotherapy-osimertinib", [{ name: "Tagrisso", company: "AstraZeneca", status: "approved" }]),
      node("egfr-lazer-ami", "nsclc-egfr-common", "first-line", "Lazertinib + amivantamab-vmjw", "Preferred", "EGFR exon 19 deletion or EGFR L858R", "Initial targeted therapy", ["lazertinib", "amivantamab-vmjw"], "targeted", "A dual EGFR/MET-antibody plus EGFR TKI branch; useful for understanding J&J's EGFR franchise node.", "If disease grows after osimertinib, Guide 4 separately lists platinum/pemetrexed + amivantamab and lazertinib + amivantamab switch contexts.", "Guide 3 EGFR exon 19 deletion or EGFR L858R mutation", [{ name: "Rybrevant / Lazcluze", company: "Johnson & Johnson", status: "approved" }]),
      node("egfr-progression-local", "nsclc-egfr-common", "progression", "Stay on targeted therapy when still beneficial ± local treatment", "Context / sequencing", "EGFR-targeted therapy with limited progression / ongoing benefit", "Cancer grows during EGFR-targeted therapy", ["current EGFR targeted therapy", "local treatment context"], "conditional", "Shows that progression does not always mean an immediate systemic switch; limited growth may be handled differently.", "If broader progression or specific prior regimen context applies, review switch nodes.", "Guide 4 Options if metastatic NSCLC grows during EGFR-targeted therapy"),
      node("egfr-prog-osimertinib", "nsclc-egfr-common", "progression", "Carboplatin + pemetrexed + amivantamab", "Preferred", "EGFR exon 19 del/L858R after osimertinib progression", "Switch from osimertinib", ["carboplatin", "pemetrexed", "amivantamab"], "chemo", "A named preferred post-osimertinib switch node, making the later-line EGFR market structure easier to see.", "Later choices may fall back to NSCLC type-based second-line options if targeted switch is not used/applicable.", "Guide 4 Switch from Osimertinib", [{ name: "Rybrevant", company: "Johnson & Johnson", status: "approved" }]),
      node("egfr-prog-chemo-osimertinib", "nsclc-egfr-common", "progression", "Datopotamab deruxtecan-dlnk", "Preferred", "After chemotherapy-osimertinib progression", "Switch from chemotherapy-osimertinib", ["datopotamab deruxtecan-dlnk"], "adc", "Connects ADC competition to a specific EGFR post-combination progression setting.", "Alternative listed option in the same source context is lazertinib + amivantamab as other recommended.", "Guide 4 Switch from chemotherapy-Osimertinib", [{ name: "Datroway", company: "AstraZeneca / Daiichi Sankyo", status: "approved" }]),
      node("egfr-prog-lazer-ami", "nsclc-egfr-common", "progression", "Lazertinib + amivantamab", "Other recommended", "After chemotherapy-osimertinib progression", "Switch from chemotherapy-osimertinib", ["lazertinib", "amivantamab"], "targeted", "A non-preferred but still guideline-listed EGFR switch option in this specific prior-therapy context.", "Mooboard can show it as related to the first-line J&J EGFR branch without implying it is the same setting.", "Guide 4 Switch from chemotherapy-Osimertinib", [{ name: "Rybrevant / Lazcluze", company: "Johnson & Johnson", status: "approved" }]),
    ],
  },
  {
    id: "nsclc-alk",
    disease: "nsclc",
    label: "ALK fusion",
    setting: "Advanced / metastatic NSCLC",
    eligibility: "ALK gene fusion",
    plainLanguage: "This branch is ALK-positive lung cancer. The first read is which ALK inhibitor starts treatment; the second is whether progression stays local/current therapy or moves to a newer ALK inhibitor.",
    sourceFrame: "NCCN patient guideline Guide 5–6; ASCO driver-alteration living guideline record linked for audit context",
    nodes: [
      node("alk-test", "nsclc-alk", "testing", "Molecular profiling identifies ALK gene fusion", "Context / sequencing", "Metastatic NSCLC before systemic therapy", "Before selecting ALK-targeted pathway", ["ALK fusion"], "biomarker", "ALK positivity routes the map away from PD-L1-first interpretation and into ALK inhibitor sequencing.", "Move to ALK 1L preferred options.", "Guide 2 molecular testing; Guide 5 ALK gene fusion"),
      ...["Alectinib", "Brigatinib", "Ensartinib", "Lorlatinib"].map((r) => node(`alk-${r.toLowerCase()}`, "nsclc-alk", "first-line", r, "Preferred", "ALK gene fusion", "Initial targeted therapy", [r], "targeted", `${r} is listed as a preferred ALK-targeted therapy option.`, "On progression, assess limited growth/current benefit and mutation-driven switch context.", "Guide 5 Targeted therapy for metastatic NSCLC with an ALK gene fusion", r === "Alectinib" ? [{ name: "Alecensa", company: "Roche", status: "approved" }] : r === "Lorlatinib" ? [{ name: "Lorbrena", company: "Pfizer", status: "approved" }] : [])),
      node("alk-local", "nsclc-alk", "progression", "Stay on first-line ALK therapy when still beneficial ± local treatment", "Context / sequencing", "ALK therapy with limited progression / ongoing benefit", "Cancer grows during ALK-targeted therapy", ["current ALK inhibitor", "local treatment context"], "conditional", "Progression may still relate to local treatment or continuation, not just an immediate systemic switch.", "If a resistance mutation stops selected ALK inhibitors from working, lorlatinib switch context appears.", "Guide 6 Options if metastatic NSCLC grows during ALK-targeted therapy"),
      node("alk-lorlatinib-switch", "nsclc-alk", "progression", "Switch to lorlatinib", "Context / sequencing", "Mutation after alectinib, brigatinib, or ceritinib", "Progression on selected ALK inhibitors with resistance context", ["lorlatinib"], "targeted", "A later ALK sequencing node tied to mutation context rather than generic line number.", "If targeted switch is not applicable, source points back to NSCLC type-based treatment in Chapter 6.", "Guide 6 Switch to a newer ALK inhibitor", [{ name: "Lorbrena", company: "Pfizer", status: "approved" }]),
    ],
  },
  {
    id: "nsclc-non-squamous-high-pdl1",
    disease: "nsclc",
    label: "No driver · non-squamous · high PD-L1",
    setting: "Advanced / metastatic NSCLC",
    eligibility: "Adenocarcinoma / large cell / rare NSCLC types with high PD-L1 and no actionable driver mutation",
    plainLanguage: "This is the broad IO-led non-squamous branch. It helps users distinguish IO monotherapy, IO-chemo, and later maintenance/second-line context.",
    sourceFrame: "NCCN patient guideline Guide 7, 13, 14; ASCO non-driver living guideline record linked for audit context",
    nodes: [
      node("nonsq-high-test", "nsclc-non-squamous-high-pdl1", "testing", "Confirm no actionable driver + high PD-L1 + non-squamous histology", "Context / sequencing", "Metastatic adenocarcinoma / large cell / rare NSCLC", "Before IO/chemo selection", ["broad molecular testing", "PD-L1", "histology"], "biomarker", "This gate prevents confusing driver-positive targeted therapy with driver-negative immunotherapy selection.", "Move to high PD-L1 non-squamous first-line options.", "Guide 2 testing; Guide 7 high PD-L1 treatment"),
      node("nonsq-high-pembro", "nsclc-non-squamous-high-pdl1", "first-line", "Pembrolizumab → maintenance pembrolizumab", "Preferred", "High PD-L1; adenocarcinoma / large cell / rare types", "First-line therapy", ["pembrolizumab"], "io", "A chemo-sparing IO monotherapy branch for high PD-L1 driver-negative disease.", "Maintenance is embedded as continued pembrolizumab in the source guide.", "Guide 7 High PD-L1 treatment: adenocarcinoma, large cell carcinoma, rare cell types", [{ name: "Keytruda", company: "Merck", status: "approved" }]),
      node("nonsq-high-pembro-chemo", "nsclc-non-squamous-high-pdl1", "first-line", "Platinum + pemetrexed + pembrolizumab → pemetrexed + pembrolizumab maintenance", "Preferred", "High PD-L1; non-squamous/rare types", "First-line chemoimmunotherapy", ["carboplatin or cisplatin", "pemetrexed", "pembrolizumab"], "chemo", "Shows the preferred chemoimmunotherapy branch even when PD-L1 is high.", "Maintenance context links to Guide 13 continuation maintenance.", "Guide 7 High PD-L1 treatment; Guide 13 maintenance therapy", [{ name: "Keytruda", company: "Merck", status: "approved" }]),
      node("nonsq-high-atezo", "nsclc-non-squamous-high-pdl1", "first-line", "Atezolizumab → maintenance atezolizumab", "Preferred", "High PD-L1; adenocarcinoma / large cell / rare types", "First-line therapy", ["atezolizumab"], "io", "Another IO monotherapy preferred branch; useful for competitive landscape mapping.", "If first-line included IO, Guide 14 notes switching to another checkpoint inhibitor after growth is not advised.", "Guide 7 High PD-L1 treatment", [{ name: "Tecentriq", company: "Roche", status: "approved" }]),
      node("nonsq-maint", "nsclc-non-squamous-high-pdl1", "maintenance", "Continuation maintenance options", "Continuation maintenance", "Non-squamous NSCLC controlled after first-line therapy", "After first-line disease control", ["pemetrexed", "pembrolizumab", "atezolizumab", "bevacizumab", "cemiplimab", "durvalumab", "nivolumab + ipilimumab"], "conditional", "Maintenance is the bridge between induction therapy and later-line treatment; it explains why a regimen may continue after initial cycles.", "If cancer grows after first-line, move to second-line options.", "Guide 13 Maintenance therapy for metastatic NSCLC"),
      node("nonsq-second-io-naive", "nsclc-non-squamous-high-pdl1", "second-line-plus", "Nivolumab / pembrolizumab / atezolizumab if checkpoint-inhibitor naïve", "Preferred", "Metastatic NSCLC without prior immune checkpoint inhibitor", "Second-line therapy", ["nivolumab", "pembrolizumab", "atezolizumab"], "io", "Second-line IO is preferred only in the source's checkpoint-naïve context.", "If the cancer grew on checkpoint inhibitor, source says switching to another checkpoint inhibitor is not advised.", "Guide 14 Second-line therapy for metastatic NSCLC", [{ name: "Opdivo", company: "BMS", status: "approved" }, { name: "Keytruda", company: "Merck", status: "approved" }, { name: "Tecentriq", company: "Roche", status: "approved" }]),
      node("nonsq-second-chemo", "nsclc-non-squamous-high-pdl1", "second-line-plus", "Docetaxel / gemcitabine / docetaxel + ramucirumab / pemetrexed-only selected context", "Other recommended", "Metastatic NSCLC whether checkpoint inhibitor exposed or not; pemetrexed only for non-squamous/rare types", "Second-line therapy", ["docetaxel", "gemcitabine", "docetaxel + ramucirumab", "pemetrexed"], "chemo", "Maps the broad cytotoxic/anti-VEGF later-line fallback bucket without making it sound equivalent to first-line preferred IO.", "ADC options may also appear for high HER2 or high HGFR/c-Met contexts.", "Guide 14 Second-line therapy for metastatic NSCLC", [{ name: "Cyramza", company: "Eli Lilly", status: "approved" }]),
    ],
  },
  {
    id: "nsclc-squamous-low-pdl1",
    disease: "nsclc",
    label: "No driver · squamous · low PD-L1",
    setting: "Advanced / metastatic NSCLC",
    eligibility: "Squamous cell carcinoma with low PD-L1 and no actionable driver mutation",
    plainLanguage: "This branch shows why squamous low-PD-L1 disease usually reads through to IO-chemo backbones rather than targeted therapy or IO monotherapy first.",
    sourceFrame: "NCCN patient guideline Guide 10, 12, 13, 14; ASCO non-driver living guideline record linked for audit context",
    nodes: [
      node("sq-low-test", "nsclc-squamous-low-pdl1", "testing", "Confirm squamous histology + low PD-L1 + no actionable driver", "Context / sequencing", "Metastatic squamous NSCLC", "Before first-line treatment selection", ["histology", "PD-L1", "driver testing context"], "biomarker", "This gate tells users why the squamous branch uses different chemo backbones from non-squamous disease.", "Move to squamous low-PD-L1 first-line options.", "Guide 10 low PD-L1 treatment; Guide 12 squamous first-line therapy"),
      node("sq-low-pembro-chemo", "nsclc-squamous-low-pdl1", "first-line", "Albumin-bound paclitaxel or paclitaxel + carboplatin + pembrolizumab → maintenance pembrolizumab", "Preferred", "Low PD-L1 squamous NSCLC", "First-line chemoimmunotherapy", ["albumin-bound paclitaxel or paclitaxel", "carboplatin", "pembrolizumab"], "chemo", "The core preferred squamous IO-chemo branch, distinct from pemetrexed-based non-squamous regimens.", "If controlled, maintenance pembrolizumab maps to the continuation maintenance column.", "Guide 10 Low PD-L1 treatment: squamous cell carcinoma; Guide 12 first-line squamous therapy", [{ name: "Keytruda", company: "Merck", status: "approved" }]),
      node("sq-low-cemiplimab-chemo", "nsclc-squamous-low-pdl1", "first-line", "Carboplatin or cisplatin + paclitaxel + cemiplimab-rwlc → maintenance cemiplimab", "Preferred", "Low PD-L1 squamous NSCLC", "First-line chemoimmunotherapy", ["platinum", "paclitaxel", "cemiplimab-rwlc"], "chemo", "A second preferred IO-chemo backbone in the low-PD-L1 squamous branch.", "Maintenance cemiplimab appears in the source's squamous continuation maintenance context.", "Guide 10 Low PD-L1 treatment: squamous cell carcinoma; Guide 12 first-line squamous therapy"),
      node("sq-low-ipi-nivo", "nsclc-squamous-low-pdl1", "first-line", "Ipilimumab + nivolumab", "Other recommended", "Low PD-L1 squamous NSCLC", "First-line therapy", ["ipilimumab", "nivolumab"], "io", "An other-recommended dual-checkpoint branch, not visually elevated to preferred.", "Can connect to nivolumab + ipilimumab continuation maintenance if disease is controlled.", "Guide 10 Low PD-L1 treatment; Guide 12 first-line squamous therapy", [{ name: "Opdivo / Yervoy", company: "BMS", status: "approved" }]),
      node("sq-maint", "nsclc-squamous-low-pdl1", "maintenance", "Continuation maintenance options", "Continuation maintenance", "Squamous NSCLC controlled after first-line therapy", "After first-line disease control", ["pembrolizumab", "nivolumab + ipilimumab", "gemcitabine", "cemiplimab-rwlc", "durvalumab"], "conditional", "Shows why some therapies continue as maintenance after induction rather than starting as a new line.", "If cancer grows after first-line, move to second-line options.", "Guide 13 Maintenance therapy for metastatic NSCLC"),
      node("sq-second-chemo", "nsclc-squamous-low-pdl1", "second-line-plus", "Docetaxel / gemcitabine / docetaxel + ramucirumab / albumin-bound paclitaxel", "Other recommended", "Metastatic NSCLC whether checkpoint inhibitor exposed or not", "Second-line therapy", ["docetaxel", "gemcitabine", "docetaxel + ramucirumab", "albumin-bound paclitaxel"], "chemo", "A later-line chemotherapy/anti-VEGF bucket that helps users place post-IO progression options.", "If checkpoint-inhibitor naïve, IO options are separately preferred in Guide 14.", "Guide 14 Second-line therapy for metastatic NSCLC", [{ name: "Cyramza", company: "Eli Lilly", status: "approved" }]),
    ],
  },
];

export const GUIDELINE_MAPS: GuidelineMap[] = [
  {
    id: "nsclc",
    disease: "NSCLC",
    setting: "Advanced / metastatic",
    subtitle: "Regimen-level treatment pathway benchmark from testing through first-line, progression, maintenance, and later lines.",
    sourceFrame: "NCCN patient guideline v2026 source-backed · ASCO living guideline records linked for audit context",
    nodes: [],
  },
  {
    id: "breast",
    disease: "Breast cancer",
    setting: "Metastatic / recurrent landscape",
    subtitle: "Subtype-first benchmark; regimen-level metastatic pathway audit is next.",
    sourceFrame: "NCCN patient guideline v2026 source-backed · subtype landscape prototype",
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
    ],
  },
];

export const GUIDELINE_AUDIT_SOURCES = [ascoNsclcDa, ascoNsclcNonDa];

export function getGuidelineMap(id: GuidelineDiseaseId): GuidelineMap {
  return GUIDELINE_MAPS.find((m) => m.id === id) ?? GUIDELINE_MAPS[0];
}

export function getPathwaysForDisease(id: GuidelineDiseaseId): GuidelineSegmentPathway[] {
  return GUIDELINE_PATHWAYS.filter((p) => p.disease === id);
}

export function guidelineSourceIsComplete(source: GuidelineSource): boolean {
  return Boolean(source.body && source.title && source.url && source.versionOrYear && source.lastVerified && source.status);
}

export function guidelineRegimenIsComplete(node: GuidelineRegimenNode): boolean {
  return Boolean(
    node.id &&
      node.segmentId &&
      node.line &&
      node.regimen &&
      node.status &&
      node.population &&
      node.priorContext &&
      node.plainMeaning &&
      node.relation &&
      node.citationLocator &&
      guidelineSourceIsComplete(node.source),
  );
}
