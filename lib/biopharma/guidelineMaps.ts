export type GuidelineDiseaseId = "nsclc" | "breast" | "colorectal" | "melanoma" | "prostate" | "rcc" | "myeloma";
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
  title: "NCCN Guidelines for Patients: Metastatic Breast Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/metastatic-breast-esl-patient2.pdf",
  versionOrYear: "Spanish patient guideline; Version 4.2025 — April 17, 2025",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline in Spanish; regimen/status labels are transformed into English Mooboard pathway nodes without reproducing source tables.",
};

const fdaEnhertu: GuidelineSource = {
  body: "FDA",
  title: "ENHERTU Prescribing Information",
  url: "https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/761139s041s043lbl.pdf",
  versionOrYear: "FDA label, 2026; HER2-low and HER2-ultralow metastatic breast cancer indication in section 1.3",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Official US label used only for eligibility/line-context facts; Mooboard does not infer broader guideline preference from the label.",
};

const jbcsHer2Low: GuidelineSource = {
  body: "JBCS",
  title: "Trastuzumab deruxtecan for HER2-low advanced or metastatic breast cancer: Japanese Breast Cancer Society Clinical Practice Guidelines",
  url: "https://pubmed.ncbi.nlm.nih.gov/38433181/",
  versionOrYear: "Breast Cancer, 2024; recommendation strength 1, evidence moderate for post-chemotherapy HER2-low unresectable/metastatic population",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Peer-reviewed official society guideline abstract verifies recommendation context; full-text table text is not reproduced.",
};

const ascoCapHer2Testing: GuidelineSource = {
  body: "ASCO/CAP",
  title: "Standardized pathology report for HER2 testing in compliance with 2023 ASCO/CAP updates and 2023 ESMO consensus statements on HER2-low breast cancer",
  url: "https://pubmed.ncbi.nlm.nih.gov/37770765/",
  versionOrYear: "Virchows Archiv, 2024; pathology standardization aligned to 2023 ASCO/CAP update and ESMO HER2-low consensus statements",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Used to support HER2-low testing/interpretation context, not treatment sequencing.",
};


const nccnColon: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Colon Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/colon-patient.pdf",
  versionOrYear: "Version 4.2025 — June 27, 2025",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline; Mooboard converts metastatic/biomarker pathway concepts into original landscape nodes without reproducing source tables.",
};

const nccnMelanoma: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Melanoma",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/melanoma-patient.pdf",
  versionOrYear: "Version 1.2026 — February 17, 2026",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline; systemic metastatic melanoma branches are summarized into Mooboard pathway nodes.",
};

const nccnKidney: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Kidney Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/kidney-patient.pdf",
  versionOrYear: "Version 1.2026 — July 24, 2025",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline; systemic therapy preference tiers are transformed into Mooboard pathway nodes.",
};

const nccnMyeloma: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Multiple Myeloma",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/myeloma-patient.pdf",
  versionOrYear: "Version 4.2026 — November 26, 2025",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline; transplant/maintenance/relapse treatment families are summarized into original Mooboard nodes.",
};

const nccnProstateAdvanced: GuidelineSource = {
  body: "NCCN",
  title: "NCCN Guidelines for Patients: Advanced-Stage Prostate Cancer",
  url: "https://www.nccn.org/patients/guidelines/content/PDF/prostate-advanced-patient.pdf",
  versionOrYear: "Version 5.2026 — January 23, 2026",
  lastVerified: verifiedDate,
  status: "source-backed",
  note: "Open NCCN patient guideline; advanced/metastatic prostate systemic treatment concepts are represented as landscape nodes.",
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
  {
    id: "breast-hr-her2-negative",
    disease: "breast",
    label: "HR+ / HER2- · no visceral crisis",
    setting: "Metastatic breast cancer",
    eligibility: "Hormone receptor-positive, HER2-negative metastatic breast cancer without visceral crisis",
    plainLanguage: "This branch starts with endocrine-based treatment, then moves to mutation-guided endocrine combinations, PARP options, ADC/chemo context, or TNBC-like systemic options when endocrine resistance emerges.",
    sourceFrame: "NCCN patient guideline Spanish Guide 4; translated into English Mooboard pathway nodes",
    nodes: [
      node("breast-hr-test", "breast-hr-her2-negative", "testing", "Confirm HR+/HER2- status + mutation context", "Context / sequencing", "Metastatic breast cancer with HR-positive and HER2-negative biology", "Before endocrine-based selection", ["ER/PR", "HER2", "gBRCA1/2", "PIK3CA/AKT1/PTEN", "ESR1", "PALB2"], "biomarker", "This gate explains why the first pathway is endocrine-based rather than HER2-directed or TNBC chemotherapy-first treatment.", "If no visceral crisis is present, move to recommended first-line endocrine/CDK4/6 or germline BRCA PARP branches.", "Guide 4 HR+ and HER2- without visceral crisis", [], nccnBreast),
      node("breast-hr-ai-cdk46", "breast-hr-her2-negative", "first-line", "Aromatase inhibitor + CDK4/6 inhibitor", "Other recommended", "HR+/HER2- without visceral crisis", "Recommended first-line option", ["aromatase inhibitor", "CDK4/6 inhibitor"], "endocrine", "A core first-line endocrine-based combination that anchors the HR+/HER2- metastatic branch.", "On progression, the branch becomes mutation/prior-exposure dependent, especially CDK4/6 exposure and PIK3CA/AKT1/PTEN, ESR1, BRCA, or PALB2 status.", "Guide 4 recommended first-line options", [{ name: "Ibrance / Kisqali / Verzenio", company: "Pfizer / Novartis / Eli Lilly", status: "approved" }], nccnBreast),
      node("breast-hr-fulv-cdk46", "breast-hr-her2-negative", "first-line", "Fulvestrant + CDK4/6 inhibitor", "Other recommended", "HR+/HER2- without visceral crisis", "Recommended first-line option", ["fulvestrant", "CDK4/6 inhibitor"], "endocrine", "A second endocrine/CDK4/6 first-line route, useful when the user is trying to separate endocrine backbone choices from drug-class exposure.", "Later-line branches depend on prior CDK4/6 use and actionable mutation context.", "Guide 4 recommended first-line options", [{ name: "Faslodex + CDK4/6 inhibitors", company: "AstraZeneca / Pfizer / Novartis / Eli Lilly", status: "approved" }], nccnBreast),
      node("breast-hr-parp-1l", "breast-hr-her2-negative", "first-line", "Olaparib or talazoparib for germline BRCA1/2 mutation", "Other recommended", "HR+/HER2- with germline BRCA1 or BRCA2 mutation", "Recommended first-line biomarker option", ["olaparib", "talazoparib"], "targeted", "A biomarker-driven PARP route within HR+/HER2- disease rather than a generic endocrine-only branch.", "If not used first line, the same PARP options are listed again in later-line context.", "Guide 4 recommended first-line options for germline BRCA1/2 mutation", [{ name: "Lynparza", company: "AstraZeneca / Merck", status: "approved" }, { name: "Talzenna", company: "Pfizer", status: "approved" }], nccnBreast),
      node("breast-hr-pi3k-akt", "breast-hr-her2-negative", "second-line-plus", "Alpelisib + fulvestrant or capivasertib + fulvestrant", "Other recommended", "PIK3CA, AKT1, or PTEN mutation context", "Second-line and later mutation-guided endocrine option", ["alpelisib", "capivasertib", "fulvestrant"], "targeted", "This is where the pathway becomes genomics-guided after initial endocrine/CDK4/6 treatment.", "Keep it visually linked to the testing gate because the branch only makes sense when mutation status is known.", "Guide 4 recommended second-line and later options", [{ name: "Piqray", company: "Novartis", status: "approved" }, { name: "Truqap", company: "AstraZeneca", status: "approved" }], nccnBreast),
      node("breast-hr-everolimus", "breast-hr-her2-negative", "second-line-plus", "Everolimus + endocrine therapy", "Other recommended", "HR+/HER2- after prior endocrine context", "Second-line and later endocrine combination", ["everolimus", "exemestane or fulvestrant or tamoxifen"], "endocrine", "A later endocrine-combination route that helps users distinguish endocrine sequencing from chemotherapy/ADC escalation.", "If endocrine refractory, the source points toward chemotherapy or ADC/TNBC-like systemic options.", "Guide 4 recommended second-line and later options", [{ name: "Afinitor", company: "Novartis", status: "approved" }], nccnBreast),
      node("breast-hr-esr1-elacestrant", "breast-hr-her2-negative", "second-line-plus", "Elacestrant for ESR1 mutation", "Other recommended", "HR+/HER2- with ESR1 mutation", "Other recommendation / mutation-specific endocrine option", ["elacestrant"], "endocrine", "Shows how an ESR1 result can route the user to an oral SERD branch instead of treating all later-line endocrine options as identical.", "This is a selected mutation node rather than a universal later-line default.", "Guide 4 other recommendations for ESR1 mutation", [{ name: "Orserdu", company: "Stemline / Menarini", status: "approved" }], nccnBreast),
      node("breast-hr-useful-biomarker", "breast-hr-her2-negative", "second-line-plus", "Selected biomarker-directed options", "Used in certain cases", "NTRK fusion, MSI-H/dMMR, TMB-H, RET fusion, FGFR1-3, activating HER2 mutations, PALB2, somatic BRCA1/2, or PIK3CA context", "Useful in selected biomarker cases", ["larotrectinib / entrectinib / repotrectinib", "pembrolizumab / dostarlimab", "selpercatinib", "erdafitinib", "neratinib ± trastuzumab / fulvestrant", "olaparib"], "conditional", "This card prevents rare actionable biomarker options from looking like default therapy for all HR+/HER2- patients.", "Keep this as a context card until a user selects a specific biomarker branch.", "Guide 4 useful in some cases", [{ name: "Vitrakvi / Rozlytrek / Augtyro", company: "Bayer / Roche / BMS", status: "approved" }, { name: "Keytruda", company: "Merck", status: "approved" }, { name: "Retevmo", company: "Eli Lilly", status: "approved" }, { name: "Nerlynx", company: "Puma", status: "approved" }], nccnBreast),
    ],
  },
  {
    id: "breast-her2-positive",
    disease: "breast",
    label: "HER2+ metastatic",
    setting: "Metastatic breast cancer",
    eligibility: "HER2-positive metastatic breast cancer; HR+ may also receive endocrine context",
    plainLanguage: "This branch sequences HER2-directed therapy from antibody-taxane first line into ADC and tucatinib-based later-line choices.",
    sourceFrame: "NCCN patient guideline Spanish Guide 5; translated into English Mooboard pathway nodes",
    nodes: [
      node("breast-her2-test", "breast-her2-positive", "testing", "Confirm HER2+ status and HR co-status", "Context / sequencing", "HER2-positive metastatic breast cancer", "Before HER2-directed selection", ["HER2", "ER/PR", "prior HER2 therapy context"], "biomarker", "This gate routes the user into HER2-directed sequencing and flags that HR+ disease may also have endocrine layers.", "Move from first-line trastuzumab/pertuzumab-taxane options into ADC and tucatinib-based later-line columns.", "Guide 5 HER2+ treatment options", [], nccnBreast),
      node("breast-her2-1l-docetaxel", "breast-her2-positive", "first-line", "Pertuzumab + trastuzumab + docetaxel", "Other recommended", "HER2+ metastatic breast cancer", "First-line HER2-directed treatment", ["pertuzumab", "trastuzumab", "docetaxel"], "targeted", "A recommended HER2 antibody-taxane first-line regimen.", "After this branch, the source places T-DXd as the second-line recommended node.", "Guide 5 HER2+ first-line options", [{ name: "Perjeta / Herceptin", company: "Roche", status: "approved" }], nccnBreast),
      node("breast-her2-1l-paclitaxel", "breast-her2-positive", "first-line", "Pertuzumab + trastuzumab + paclitaxel", "Other recommended", "HER2+ metastatic breast cancer", "First-line HER2-directed treatment", ["pertuzumab", "trastuzumab", "paclitaxel"], "targeted", "Another recommended first-line HER2 antibody-taxane regimen with a different taxane backbone.", "It shares the same second-line T-DXd bridge as the docetaxel backbone.", "Guide 5 HER2+ first-line options", [{ name: "Perjeta / Herceptin", company: "Roche", status: "approved" }], nccnBreast),
      node("breast-her2-tdxd", "breast-her2-positive", "second-line-plus", "Fam-trastuzumab deruxtecan-nxki (T-DXd)", "Other recommended", "HER2+ metastatic breast cancer", "Second-line HER2-directed ADC", ["trastuzumab deruxtecan"], "adc", "This is the key HER2 ADC bridge after first-line antibody-taxane therapy.", "The next column moves to tucatinib/trastuzumab/capecitabine or T-DM1 as third-line context.", "Guide 5 HER2+ second-line option", [{ name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" }], nccnBreast),
      node("breast-her2-tucatinib", "breast-her2-positive", "second-line-plus", "Tucatinib + trastuzumab + capecitabine", "Other recommended", "HER2+ metastatic breast cancer", "Third-line HER2-directed option", ["tucatinib", "trastuzumab", "capecitabine"], "targeted", "A later HER2 TKI combination node that helps distinguish post-ADC HER2 sequencing.", "Source lists it as a recommended third-line option alongside T-DM1.", "Guide 5 HER2+ third-line options", [{ name: "Tukysa", company: "Seagen / Pfizer", status: "approved" }, { name: "Herceptin", company: "Roche", status: "approved" }], nccnBreast),
      node("breast-her2-tdm1", "breast-her2-positive", "second-line-plus", "Ado-trastuzumab emtansine (T-DM1)", "Other recommended", "HER2+ metastatic breast cancer", "Third-line HER2-directed option", ["ado-trastuzumab emtansine"], "adc", "A HER2 ADC later-line option that remains visible without being confused with T-DXd.", "Subsequent HER2-directed combinations are grouped in the following line node.", "Guide 5 HER2+ third-line options", [{ name: "Kadcyla", company: "Roche", status: "approved" }], nccnBreast),
      node("breast-her2-next", "breast-her2-positive", "second-line-plus", "Subsequent HER2-directed combinations", "Other recommended", "HER2+ metastatic breast cancer after earlier HER2-directed lines", "Following-line options", ["trastuzumab + docetaxel/vinorelbine", "trastuzumab + paclitaxel ± carboplatin", "capecitabine + trastuzumab or lapatinib", "trastuzumab + lapatinib", "neratinib + capecitabine", "margetuximab + chemotherapy", "abemaciclib + fulvestrant + trastuzumab for HR+"], "conditional", "This groups the long tail of HER2-directed later-line options so the map remains readable without reproducing a table.", "Use the detail drawer to show this as following-line context rather than a single uniform regimen.", "Guide 5 HER2+ following-line options", [{ name: "Tykerb / Nerlynx / Margenza", company: "Novartis / Puma / MacroGenics", status: "approved" }], nccnBreast),
    ],
  },
  {
    id: "breast-tnbc",
    disease: "breast",
    label: "Triple-negative metastatic",
    setting: "Metastatic breast cancer",
    eligibility: "ER-negative, PR-negative, HER2-negative metastatic breast cancer",
    plainLanguage: "This branch explains TNBC as a chemotherapy backbone with immunotherapy/PARP choices when PD-L1 CPS or germline BRCA context applies, then ADC and biomarker-directed later lines.",
    sourceFrame: "NCCN patient guideline Spanish Guide 6; translated into English Mooboard pathway nodes",
    nodes: [
      node("breast-tnbc-test", "breast-tnbc", "testing", "Confirm TNBC + PD-L1 CPS + germline BRCA + broad biomarker context", "Context / sequencing", "Metastatic triple-negative breast cancer", "Before first-line TNBC selection", ["ER-/PR-", "HER2-", "PD-L1 CPS", "gBRCA1/2", "PALB2", "MSI-H/dMMR", "TMB-H", "NTRK/RET/PIK3CA"], "biomarker", "This gate prevents TNBC from becoming a generic chemotherapy bucket; PD-L1 and germline BRCA change the route.", "Move to first-line chemotherapy, pembrolizumab-chemo, or PARP/platinum context depending on biomarkers.", "Guide 6 TNBC systemic treatment options", [], nccnBreast),
      node("breast-tnbc-chemo-1l", "breast-tnbc", "first-line", "Systemic chemotherapy classes", "Other recommended", "Metastatic TNBC", "Recommended first-line options", ["anthracyclines", "taxanes", "antimetabolites", "microtubule inhibitors"], "chemo", "The broad chemo backbone for TNBC, shown as drug-class groups rather than a hard-to-read table.", "PD-L1 CPS ≥10 or germline BRCA context can route to IO-chemo or PARP/platinum choices.", "Guide 6 recommended first-line options", [], nccnBreast),
      node("breast-tnbc-pembro-chemo", "breast-tnbc", "first-line", "Pembrolizumab + chemotherapy for PD-L1 CPS ≥10", "Other recommended", "PD-L1-positive TNBC with combined positive score of 10 or more", "Recommended first-line biomarker option", ["pembrolizumab", "albumin-bound paclitaxel or paclitaxel or gemcitabine + carboplatin"], "io", "This is the main IO-enabled TNBC branch and only appears when PD-L1 CPS context supports it.", "If CPS is below 10, the source routes to systemic chemotherapy rather than pembrolizumab-chemo.", "Guide 6 recommended first-line options for PD-L1-positive CPS ≥10", [{ name: "Keytruda", company: "Merck", status: "approved" }], nccnBreast),
      node("breast-tnbc-brca-1l", "breast-tnbc", "first-line", "PARP inhibitor or platinum chemotherapy for PD-L1 CPS ≥10 with germline BRCA1/2", "Other recommended", "PD-L1-positive CPS ≥10 TNBC with germline BRCA1 or BRCA2 mutation", "Recommended first-line biomarker option", ["olaparib or talazoparib", "cisplatin or carboplatin"], "targeted", "A germline BRCA route that helps users separate DNA-repair biology from generic TNBC chemotherapy.", "PARP inhibitors also appear again in second-line context for germline BRCA mutation.", "Guide 6 recommended first-line options for PD-L1-positive CPS ≥10 with germline BRCA1/2", [{ name: "Lynparza", company: "AstraZeneca / Merck", status: "approved" }, { name: "Talzenna", company: "Pfizer", status: "approved" }], nccnBreast),
      node("breast-tnbc-parp-2l", "breast-tnbc", "second-line-plus", "PARP inhibitors for germline BRCA1/2 mutation", "Other recommended", "Metastatic TNBC with germline BRCA1 or BRCA2 mutation", "Recommended second-line option", ["olaparib", "talazoparib"], "targeted", "Keeps germline BRCA-directed therapy visible after first-line treatment too.", "The same later-line column also includes sacituzumab as a recommended second-line option.", "Guide 6 recommended second-line options", [{ name: "Lynparza", company: "AstraZeneca / Merck", status: "approved" }, { name: "Talzenna", company: "Pfizer", status: "approved" }], nccnBreast),
      node("breast-tnbc-sacituzumab", "breast-tnbc", "second-line-plus", "Sacituzumab govitecan-hziy", "Other recommended", "Metastatic TNBC second-line context", "Recommended second-line option", ["sacituzumab govitecan-hziy"], "adc", "A key TNBC ADC node that should be easy to spot for competitive/asset mapping.", "After this, the source places systemic chemotherapy and biomarker-directed treatment in third-line and later context.", "Guide 6 recommended second-line options", [{ name: "Trodelvy", company: "Gilead", status: "approved" }], nccnBreast),
      node("breast-tnbc-later", "breast-tnbc", "second-line-plus", "Third-line+ systemic chemotherapy or biomarker-directed therapy", "Other recommended", "Metastatic TNBC after earlier lines", "Third-line and later options", ["systemic chemotherapy", "targeted therapy for biomarker-positive tumors", "T-DXd in listed other-recommendation context"], "conditional", "This card keeps later-line TNBC from looking like one regimen; it is a decision bucket driven by prior exposure and biomarkers.", "Useful-in-some-cases options include NTRK, MSI-H/dMMR, TMB-H, RET, and selected PIK3CA contexts.", "Guide 6 third-line and later; other recommendations; useful in some cases", [{ name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" }, { name: "Keytruda", company: "Merck", status: "approved" }], nccnBreast),
    ],
  },
  {
    id: "breast-her2-low-ultralow",
    disease: "breast",
    label: "HER2-low / ultralow ADC context",
    setting: "Metastatic breast cancer",
    eligibility: "HER2-low IHC 1+ or IHC 2+/ISH-; HER2-ultralow IHC 0 with membrane staining where label-supported",
    plainLanguage: "This is a cross-cutting ADC eligibility branch, not a separate breast cancer subtype. It helps users see when T-DXd becomes relevant after endocrine therapy or chemotherapy context.",
    sourceFrame: "FDA label section 1.3 + JBCS HER2-low guideline abstract + ASCO/CAP/ESMO testing context",
    nodes: [
      node("breast-her2low-test", "breast-her2-low-ultralow", "testing", "Confirm HER2-low or HER2-ultralow expression with appropriate testing", "Context / sequencing", "Metastatic breast cancer being evaluated for HER2-expression-directed ADC eligibility", "Before applying HER2-low/ultralow ADC label context", ["HER2 IHC 1+", "HER2 IHC 2+/ISH-", "HER2-ultralow IHC 0 with membrane staining", "FDA-authorized test context"], "biomarker", "HER2-low is an eligibility signal for a specific ADC strategy rather than a standalone disease subtype.", "After testing, apply the line/context node that matches HR status and prior endocrine or chemotherapy exposure.", "ASCO/CAP 2023 update and ESMO HER2-low consensus context; FDA label section 1.3 selection language", [], ascoCapHer2Testing),
      node("breast-her2low-anchor", "breast-her2-low-ultralow", "first-line", "Start from the underlying HR+/HER2- or TNBC pathway", "Context / sequencing", "HER2-low/ultralow metastatic breast cancer before ADC eligibility is met", "Initial treatment remains subtype- and biomarker-directed", ["HR+/HER2- endocrine-based pathway", "TNBC chemo/IO/PARP pathway", "HER2-expression testing"], "conditional", "This guardrail keeps HER2-low from being presented as the default first-line treatment branch for every patient.", "Move to T-DXd only when the official label or society-guideline prior-therapy context is met.", "FDA label section 1.3; JBCS CQ34 context", [], fdaEnhertu),
      node("breast-her2low-hr-tdxd", "breast-her2-low-ultralow", "second-line-plus", "Trastuzumab deruxtecan for HR+ HER2-low/ultralow after endocrine progression", "Other recommended", "Unresectable or metastatic HR-positive HER2-low or HER2-ultralow breast cancer", "After progression on one or more endocrine therapies in the metastatic setting", ["trastuzumab deruxtecan"], "adc", "This is the label-supported HR+ HER2-low/ultralow ADC route after endocrine therapy progression.", "If chemotherapy exposure, HR status, or HER2 score differs, use the separate HER2-low post-chemotherapy node or the underlying subtype pathway.", "FDA label section 1.3 HER2-low and HER2-ultralow metastatic breast cancer", [{ name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" }], fdaEnhertu),
      node("breast-her2low-chemo-tdxd", "breast-her2-low-ultralow", "second-line-plus", "Trastuzumab deruxtecan for HER2-low after prior chemotherapy", "Other recommended", "Unresectable or metastatic HER2-low breast cancer", "After prior chemotherapy in the metastatic setting, or recurrence during/within 6 months of adjuvant chemotherapy", ["trastuzumab deruxtecan"], "adc", "This is the broader HER2-low post-chemotherapy ADC route, distinct from the HR+ endocrine-progression label language.", "The JBCS guideline abstract also supports this as a recommended option in unresectable/metastatic HER2-low disease after chemotherapy.", "FDA label section 1.3; JBCS CQ34 recommendation context", [{ name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" }], fdaEnhertu),
      node("breast-her2low-jbcs", "breast-her2-low-ultralow", "second-line-plus", "JBCS guideline: T-DXd recommended after chemotherapy for HER2-low metastatic disease", "Other recommended", "Unresectable or metastatic HER2-low breast cancer previously treated with chemotherapy for metastatic disease", "Official academic society recommendation context", ["trastuzumab deruxtecan", "HER2-low companion diagnostic context"], "adc", "Adds an academic guideline anchor separate from the FDA label, with recommendation strength and evidence grade visible in the source audit.", "Use this as supporting landscape context rather than as a different drug option from the FDA-label T-DXd nodes.", "JBCS CQ34 systemic treatment recommendation; PubMed PMID 38433181", [{ name: "Enhertu", company: "AstraZeneca / Daiichi Sankyo", status: "approved" }], jbcsHer2Low),
    ],
  },
  {
    id: "crc-metastatic-biomarker",
    disease: "colorectal",
    label: "Metastatic colon · biomarker first",
    setting: "Metastatic colon cancer",
    eligibility: "Stage 4/metastatic colon cancer where systemic therapy is being selected",
    plainLanguage: "This branch makes metastatic colon cancer start with molecular testing before chemotherapy, immunotherapy, or targeted treatment selection.",
    sourceFrame: "NCCN colon patient guideline v2025 Guide 1 and metastatic-treatment chapter; source-backed landscape nodes",
    nodes: [
      node("crc-test", "crc-metastatic-biomarker", "testing", "MMR/MSI + RAS/RAF + HER2/NTRK biomarker workup", "Context / sequencing", "Metastatic colon cancer before systemic therapy", "Before first-line or later-line treatment selection", ["dMMR/MSI-H", "KRAS/NRAS", "BRAF V600E", "HER2 amplification", "NTRK fusion", "NGS"], "biomarker", "Colon cancer has multiple treatment-defining biomarkers; the map should not present chemotherapy as the only default.", "dMMR/MSI-H can route toward immunotherapy; RAS/RAF/HER2/NTRK results route targeted options and EGFR-antibody eligibility.", "Guide 1 testing; metastatic cancer biomarker section", [], nccnColon),
      node("crc-msih-io", "crc-metastatic-biomarker", "first-line", "Immunotherapy for dMMR/MSI-H metastatic disease", "Preferred", "dMMR/MSI-H metastatic colon cancer", "First systemic treatment when dMMR/MSI-H applies", ["checkpoint inhibitor immunotherapy"], "io", "The source notes immunotherapy is preferred for dMMR/MSI-H cancers, creating a distinct non-chemo first branch.", "If not dMMR/MSI-H, move to chemotherapy backbone plus targeted choices based on RAS/BRAF/HER2/NTRK.", "Metastatic treatment chapter: immunotherapy preferred for dMMR/MSI-H cancers", [{ name: "Keytruda / Opdivo ± Yervoy", company: "Merck / BMS", status: "approved" }], nccnColon),
      node("crc-chemo-backbone", "crc-metastatic-biomarker", "first-line", "Chemotherapy backbone ± targeted therapy", "Other recommended", "Metastatic colon cancer without dMMR/MSI-H-first route", "Initial systemic treatment family", ["FOLFOX/FOLFIRI/CAPEOX-family chemotherapy", "bevacizumab or EGFR-antibody context when eligible"], "chemo", "Keeps the common cytotoxic backbone visible while reminding users that biologic selection depends on biomarkers and sidedness.", "Later-line choices include BRAF-, HER2-, NTRK-, VEGF-, EGFR-, or immunotherapy-directed nodes when the biomarker context applies.", "Treatment for metastatic cancer; systemic therapy and targeted therapy sections", [{ name: "Avastin / Erbitux / Vectibix", company: "Roche / Eli Lilly / Amgen", status: "approved" }], nccnColon),
      node("crc-braf-her2-ntrk", "crc-metastatic-biomarker", "second-line-plus", "Selected targeted routes: BRAF, HER2, NTRK", "Used in certain cases", "Metastatic colon cancer with actionable BRAF V600E, HER2 amplification, or NTRK fusion", "Later-line or selected biomarker-directed context", ["BRAF-targeted combination", "HER2-directed therapy", "NTRK inhibitor"], "targeted", "This is the Mooboard moat: users can see rare but commercially important biomarker branches without mistaking them for everyone.", "Use only after the corresponding biomarker is present and line/prior-therapy context supports targeted treatment.", "Metastatic biomarker section: BRAF mutations, HER2 amplification, rare actionable biomarkers", [{ name: "Braftovi / Tukysa / Vitrakvi", company: "Pfizer / Pfizer-Seagen / Bayer", status: "approved" }], nccnColon),
    ],
  },
  {
    id: "melanoma-metastatic-systemic",
    disease: "melanoma",
    label: "Metastatic melanoma · IO/BRAF map",
    setting: "Stage 4 / metastatic melanoma",
    eligibility: "Unresectable or metastatic cutaneous melanoma systemic therapy context",
    plainLanguage: "This branch separates immune-checkpoint combinations from BRAF/MEK targeted therapy and keeps TIL/T-VEC/local options as context rather than universal defaults.",
    sourceFrame: "NCCN melanoma patient guideline v2026 metastatic melanoma/systemic therapy chapters",
    nodes: [
      node("mel-test", "melanoma-metastatic-systemic", "testing", "BRAF and broad biomarker / disease-burden assessment", "Context / sequencing", "Metastatic melanoma before systemic treatment", "Before IO vs targeted pathway selection", ["BRAF V600", "PD-L1 context", "brain metastases", "disease tempo"], "biomarker", "BRAF status is the key fork for targeted therapy, while most patients also require IO suitability assessment.", "If BRAF-mutant, both IO and BRAF/MEK targeted routes are visible; if BRAF wild-type, IO routes dominate systemic therapy.", "Guide 1 common tests; biomarker testing section; metastatic melanoma chapter", [], nccnMelanoma),
      node("mel-io-combo", "melanoma-metastatic-systemic", "first-line", "Immune checkpoint inhibitor regimen", "Preferred", "Metastatic melanoma systemic therapy candidate", "Initial systemic treatment family", ["nivolumab/ipilimumab-family", "nivolumab/relatlimab-family", "anti-PD-1 monotherapy context"], "io", "Checkpoint therapy is the central metastatic melanoma branch and should read as a franchise-level pathway, not as one drug ticker.", "On progression, subsequent immunotherapy, targeted therapy if BRAF-mutant, TIL therapy, clinical trial, radiation/local treatment, or supportive care may apply.", "Stage 4/metastatic melanoma treatment chapter; systemic therapy examples", [{ name: "Opdivo / Yervoy / Opdualag / Keytruda", company: "BMS / Merck", status: "approved" }], nccnMelanoma),
      node("mel-braf-mek", "melanoma-metastatic-systemic", "first-line", "BRAF + MEK targeted therapy for BRAF-mutant disease", "Other recommended", "BRAF V600-mutant metastatic melanoma", "Initial or subsequent targeted therapy route", ["BRAF inhibitor", "MEK inhibitor"], "targeted", "This branch captures the rapid-response targeted therapy option for BRAF-mutant melanoma.", "Sequencing against IO depends on disease tempo, symptoms, prior therapy, and clinical judgment; Mooboard only shows landscape context.", "Biomarker testing and stage 4 systemic therapy sections", [{ name: "Tafinlar/Mekinist; Braftovi/Mektovi; Zelboraf/Cotellic", company: "Novartis / Pfizer / Roche", status: "approved" }], nccnMelanoma),
      node("mel-later-til", "melanoma-metastatic-systemic", "second-line-plus", "Later-line cellular/local/clinical-trial context", "Used in certain cases", "Metastatic melanoma after prior systemic treatment or with selected lesion context", "Subsequent treatment context", ["TIL therapy context", "intralesional T-VEC", "radiation/surgery for selected sites", "clinical trial"], "conditional", "Keeps advanced melanoma options visible without implying each applies to every patient.", "Use after confirming prior IO/targeted exposure, lesion accessibility, performance status, and source-specific eligibility.", "Stage 4 metastatic melanoma chapter: systemic treatment, intralesional T-VEC, radiation, surgery, clinical trials", [{ name: "Amtagvi / Imlygic", company: "Iovance / Amgen", status: "approved" }], nccnMelanoma),
    ],
  },
  {
    id: "prostate-metastatic-hormone-sensitive",
    disease: "prostate",
    label: "mHSPC / mCRPC sequencing",
    setting: "Advanced-stage / metastatic prostate cancer",
    eligibility: "Regional or metastatic prostate cancer requiring systemic therapy",
    plainLanguage: "This branch shows prostate cancer as an androgen-axis map first, then layers chemo, PARP, radiopharmaceutical, and PSMA-directed treatment by disease state and biomarkers.",
    sourceFrame: "NCCN advanced-stage prostate cancer patient guideline v2026 systemic treatment chapters",
    nodes: [
      node("pc-test", "prostate-metastatic-hormone-sensitive", "testing", "Stage, castration status, symptoms, and genomic testing", "Context / sequencing", "Advanced-stage prostate cancer before systemic intensification", "Before choosing ADT-only, doublet, triplet, targeted, or radiopharmaceutical route", ["metastatic vs regional", "castration-sensitive vs castration-resistant", "HRR genes", "BRCA1/2", "PSMA expression"], "biomarker", "Prostate treatment only makes sense after disease state and biomarker context are known.", "Hormone-sensitive disease starts with ADT-based intensification; castration-resistant disease opens PARP, chemo, radiopharmaceutical, and PSMA routes.", "Guide 1 common tests; systemic therapy chapter; metastatic prostate cancer treatment chapter", [], nccnProstateAdvanced),
      node("pc-adt-arpi", "prostate-metastatic-hormone-sensitive", "first-line", "ADT + androgen receptor pathway inhibitor", "Preferred", "Metastatic hormone-sensitive prostate cancer", "Initial systemic intensification family", ["ADT", "abiraterone/enzalutamide/apalutamide/darolutamide-family ARPI"], "endocrine", "The map should show modern prostate first-line care as intensified androgen-axis therapy, not just legacy ADT.", "High-volume or selected patients may also route toward docetaxel-containing intensification.", "Metastatic prostate cancer treatment chapter: hormone therapy and systemic therapy options", [{ name: "Xtandi / Erleada / Nubeqa / Zytiga", company: "Astellas-Pfizer / J&J / Bayer / J&J", status: "approved" }], nccnProstateAdvanced),
      node("pc-docetaxel-triplet", "prostate-metastatic-hormone-sensitive", "first-line", "ADT + docetaxel ± ARPI intensification", "Other recommended", "Metastatic hormone-sensitive prostate cancer selected for chemotherapy intensification", "Initial systemic intensification context", ["ADT", "docetaxel", "ARPI context"], "chemo", "This keeps triplet/doublet chemo intensification visible without making it universal.", "After progression to castration-resistant disease, reassess prior exposure and biomarkers before PARP, PSMA, or radiopharmaceutical routes.", "Metastatic prostate cancer treatment chapter: chemotherapy and hormone therapy combinations", [{ name: "Taxotere / Nubeqa", company: "Sanofi / Bayer", status: "approved" }], nccnProstateAdvanced),
      node("pc-mcrpc-targeted", "prostate-metastatic-hormone-sensitive", "second-line-plus", "mCRPC targeted / radiopharmaceutical routes", "Used in certain cases", "Metastatic castration-resistant prostate cancer with biomarker or imaging context", "Later-line selected-treatment family", ["PARP inhibitor for HRR/BRCA context", "PSMA radioligand therapy", "radium-223 bone-metastasis context", "cabazitaxel/docetaxel context"], "targeted", "Commercially important prostate later-line markets are biomarker/imaging-gated; the UI should teach that gate.", "Requires disease state, prior ARPI/taxane exposure, marrow/bone context, HRR mutation, and/or PSMA imaging depending on option.", "Metastatic prostate cancer treatment chapter: targeted therapy, chemotherapy, radiopharmaceuticals", [{ name: "Lynparza / Pluvicto / Xofigo / Jevtana", company: "AstraZeneca-Merck / Novartis / Bayer / Sanofi", status: "approved" }], nccnProstateAdvanced),
    ],
  },
  {
    id: "rcc-clear-cell-systemic",
    disease: "rcc",
    label: "Advanced RCC · IO/TKI map",
    setting: "Advanced / metastatic kidney cancer",
    eligibility: "Advanced or metastatic kidney cancer systemic therapy context",
    plainLanguage: "This branch frames kidney cancer around IO/TKI, IO/IO, VEGF/MET/TKI sequencing, and HIF-2α context.",
    sourceFrame: "NCCN kidney cancer patient guideline v2026 systemic therapy examples and preference-tier language",
    nodes: [
      node("rcc-test", "rcc-clear-cell-systemic", "testing", "Histology, risk group, hereditary context, and treatment fitness", "Context / sequencing", "Advanced kidney cancer before systemic therapy", "Before IO/TKI vs IO/IO or later-line targeted choices", ["clear cell vs non-clear cell", "risk group", "prior nephrectomy", "hereditary/VHL context", "brain/bone disease context"], "biomarker", "RCC treatment differs by histology/risk and is not a single TKI ladder anymore.", "Most first-line source concepts move into IO/TKI or IO/IO families; subsequent treatment depends on prior checkpoint/TKI exposure.", "Guide 1 testing; Guide 3 systemic therapy examples", [], nccnKidney),
      node("rcc-io-tki", "rcc-clear-cell-systemic", "first-line", "IO + VEGF-TKI combination", "Preferred", "Advanced/metastatic clear cell RCC systemic therapy candidate", "Initial systemic therapy family", ["pembrolizumab/axitinib-family", "pembrolizumab/lenvatinib-family", "nivolumab/cabozantinib-family"], "io", "This is the dominant modern RCC first-line commercial battleground.", "After progression, route depends on the TKI/checkpoint already used and patient-specific toxicity/response context.", "Guide 3 systemic therapy examples and preference-tier explanation", [{ name: "Keytruda/Inlyta; Keytruda/Lenvima; Opdivo/Cabometyx", company: "Merck-Pfizer / Merck-Eisai / BMS-Exelixis", status: "approved" }], nccnKidney),
      node("rcc-io-io", "rcc-clear-cell-systemic", "first-line", "Nivolumab + ipilimumab IO/IO route", "Other recommended", "Advanced/metastatic RCC selected for IO/IO strategy", "Initial systemic therapy family", ["nivolumab", "ipilimumab"], "io", "Shows that RCC first line can be IO/IO rather than IO/TKI, especially in selected risk contexts.", "Later-line therapy often shifts to VEGF/MET/TKI or HIF-2α options depending on prior treatment.", "Guide 3 systemic therapy examples", [{ name: "Opdivo / Yervoy", company: "BMS", status: "approved" }], nccnKidney),
      node("rcc-later-targeted", "rcc-clear-cell-systemic", "second-line-plus", "Later-line VEGF/MET/TKI or HIF-2α options", "Used in certain cases", "Advanced/metastatic RCC after prior systemic therapy", "Subsequent systemic therapy family", ["cabozantinib", "lenvatinib + everolimus", "tivozanib", "belzutifan"], "targeted", "Keeps RCC follow-on markets visible and tied to prior IO/TKI exposure.", "HIF-2α and VEGF/MET choices require line/prior-therapy context; do not present as universal first-line choices.", "Guide 3 systemic therapy examples: targeted therapy examples", [{ name: "Cabometyx / Fotivda / Welireg", company: "Exelixis / AVEO-Kyowa Kirin / Merck", status: "approved" }], nccnKidney),
    ],
  },
  {
    id: "myeloma-ndmm-relapse",
    disease: "myeloma",
    label: "Myeloma · induction to relapse",
    setting: "Newly diagnosed and relapsed/refractory multiple myeloma",
    eligibility: "Active multiple myeloma requiring systemic therapy",
    plainLanguage: "This branch turns myeloma into a treatment-journey map: induction, transplant/maintenance, then relapse with CD38, BCMA, GPRC5D, and other novel classes.",
    sourceFrame: "NCCN multiple myeloma patient guideline v2026 treatment overview, medication table, maintenance, progression/relapse chapters",
    nodes: [
      node("mm-test", "myeloma-ndmm-relapse", "testing", "Disease-defining events, cytogenetic risk, transplant eligibility", "Context / sequencing", "Multiple myeloma before initial therapy", "Before induction regimen and maintenance planning", ["CRAB/myeloma-defining events", "FISH/cytogenetic risk", "renal/bone disease", "transplant eligibility"], "biomarker", "Myeloma treatment is a longitudinal journey; transplant eligibility and risk status shape the first map split.", "Induction moves into multi-drug combinations, followed by transplant/maintenance or non-transplant continuous therapy.", "Guide 1 tests; treatment overview; transplant eligibility context", [], nccnMyeloma),
      node("mm-induction", "myeloma-ndmm-relapse", "first-line", "Initial multi-drug induction therapy", "Preferred", "Newly diagnosed active multiple myeloma", "Initial systemic therapy family", ["proteasome inhibitor", "immunomodulatory drug", "dexamethasone", "anti-CD38 antibody context"], "targeted", "Shows the backbone classes rather than pretending one universal regimen fits every patient.", "Next decision is transplant-eligible collection/transplant vs non-transplant continuation and maintenance.", "Guide 3 medications; treatment overview preference-tier language", [{ name: "Velcade / Revlimid / Darzalex / Sarclisa", company: "Takeda / BMS / J&J / Sanofi", status: "approved" }], nccnMyeloma),
      node("mm-maintenance", "myeloma-ndmm-relapse", "maintenance", "Maintenance therapy after response / transplant context", "Continuation maintenance", "Multiple myeloma after initial response", "Maintenance phase", ["lenalidomide-family maintenance", "risk-adapted maintenance context"], "conditional", "Maintenance is a key economic and patient-journey layer; it should be visible as a separate column, not hidden inside induction.", "If myeloma progresses or relapses, move to prior-exposure-based relapse therapy.", "Maintenance therapy section", [{ name: "Revlimid", company: "BMS", status: "approved" }], nccnMyeloma),
      node("mm-relapse-novel", "myeloma-ndmm-relapse", "second-line-plus", "Relapse therapy: CD38, BCMA, GPRC5D, CAR-T/bispecific context", "Used in certain cases", "Relapsed/refractory multiple myeloma after prior therapy", "Progression/relapse treatment family", ["CD38 antibody combinations", "BCMA CAR-T or bispecific", "GPRC5D bispecific", "proteasome inhibitor / IMiD / steroid combinations"], "targeted", "This captures the deep myeloma innovation stack and keeps BCMA/GPRC5D from looking like first-line defaults.", "Requires prior exposure, line number, fitness, disease tempo, access, and product-specific eligibility.", "Chapter 6 treatment for progression and relapse; medication table", [{ name: "Carvykti / Abecma / Tecvayli / Talvey / Elrexfio", company: "J&J-Legend / BMS-2seventy / J&J / Pfizer", status: "approved" }], nccnMyeloma),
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
    subtitle: "Regimen-level metastatic pathway benchmark from subtype testing through first-line and later-line choices.",
    sourceFrame: "NCCN metastatic breast patient guideline v2025 source-backed · Spanish official source translated into English pathway nodes",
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

  {
    id: "colorectal",
    disease: "Colorectal cancer",
    setting: "Metastatic / biomarker-selected",
    subtitle: "Biomarker-first metastatic colon pathway benchmark across MSI/MMR, RAS/RAF, HER2, NTRK, chemo, IO, and targeted routes.",
    sourceFrame: "NCCN colon patient guideline v2025 source-backed",
    nodes: [],
  },
  {
    id: "melanoma",
    disease: "Melanoma",
    setting: "Stage 4 / metastatic",
    subtitle: "Metastatic melanoma landscape across checkpoint immunotherapy, BRAF/MEK, and selected later-line local/cellular options.",
    sourceFrame: "NCCN melanoma patient guideline v2026 source-backed",
    nodes: [],
  },
  {
    id: "prostate",
    disease: "Prostate cancer",
    setting: "Advanced / metastatic",
    subtitle: "Advanced prostate map from ADT-based intensification into mCRPC targeted, PSMA, radiopharmaceutical, and chemo contexts.",
    sourceFrame: "NCCN advanced-stage prostate patient guideline v2026 source-backed",
    nodes: [],
  },
  {
    id: "rcc",
    disease: "Renal cell carcinoma",
    setting: "Advanced / metastatic",
    subtitle: "Kidney cancer systemic map across IO/TKI, IO/IO, VEGF/MET/TKI, and HIF-2α later-line contexts.",
    sourceFrame: "NCCN kidney cancer patient guideline v2026 source-backed",
    nodes: [],
  },
  {
    id: "myeloma",
    disease: "Multiple myeloma",
    setting: "Newly diagnosed → relapsed/refractory",
    subtitle: "Myeloma journey map across induction, transplant/maintenance context, and relapse immunotherapy/cell-therapy classes.",
    sourceFrame: "NCCN multiple myeloma patient guideline v2026 source-backed",
    nodes: [],
  },
];

export const GUIDELINE_AUDIT_SOURCES = [ascoNsclcDa, ascoNsclcNonDa];

export const GUIDELINE_SCOPE_ROADMAP = [
  { indication: "Colorectal cancer", sourcePlan: "NCCN/ESMO/ASCO + FDA labels", reason: "Clear biomarker forks: MSI-H/dMMR, RAS/RAF, HER2, NTRK, sidedness, later-line targeted options" },
  { indication: "Melanoma", sourcePlan: "NCCN/ESMO/ASCO + FDA labels", reason: "Clean adjuvant/metastatic split with BRAF/MEK, IO-combo, relatlimab/nivolumab, TIL context" },
  { indication: "Prostate cancer", sourcePlan: "NCCN/ESMO/EAU/ASCO + FDA labels", reason: "High user value across mHSPC, mCRPC, ARPI, PARP, PSMA radioligand, chemo sequencing" },
  { indication: "Renal cell carcinoma", sourcePlan: "NCCN/ESMO/ASCO + FDA labels", reason: "Line-of-therapy map is readable: IO/TKI, IO/IO, risk group, post-IO/TKI sequencing" },
  { indication: "Multiple myeloma", sourcePlan: "NCCN/ESMO/IMWG + FDA labels", reason: "Rich but useful pathway: transplant eligibility, maintenance, relapse, BCMA/GPRC5D/FcRH5 immunotherapies" },
] as const;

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
