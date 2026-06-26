/**
 * Conservative keyword classifier mapping an indication string to a broad
 * therapeutic area — used only for visual grouping/coloring of the pipeline.
 * Pure + testable. Anything unmatched falls back to "Other" (never a wrong
 * claim); order matters (most specific first).
 */
export type TherapeuticArea =
  | "Oncology"
  | "Immunology"
  | "Metabolic"
  | "Neuroscience"
  | "Cardiovascular"
  | "Infectious"
  | "Ophthalmology"
  | "Rare / Genetic"
  | "Other";

// Leading word-boundary + open-ended (so stems like "diabet" match "Diabetes").
// Short ambiguous tokens (als, flu) are intentionally omitted in favor of
// unambiguous synonyms (amyotrophic, influenza).
const RULES: { area: TherapeuticArea; re: RegExp }[] = [
  { area: "Oncology", re: /\b(cancer|carcinoma|tumou?r|lymphoma|leuk[ae]mia|myeloma|melanoma|sarcoma|glioma|glioblastoma|neoplasm|oncolog|metasta|malignan|nsclc|sclc)/i },
  { area: "Rare / Genetic", re: /\b(h[ae]mophilia|muscular dystrophy|cystic fibrosis|sickle cell|spinal muscular atrophy|amyloidosis|gaucher|fabry|pompe|duchenne|hereditary|rare disease)/i },
  { area: "Infectious", re: /\b(hiv|hepatitis|influenza|covid|sars|rsv|respiratory syncytial|vaccin|infect|bacteri|viral|virus|tuberculosis|malaria|sepsis)/i },
  { area: "Ophthalmology", re: /\b(macular|retina|retinopath|glaucoma|ophthalm|geographic atrophy|uveitis)/i },
  { area: "Neuroscience", re: /\b(alzheimer|parkinson|depress|migraine|epilep|seizure|schizophren|bipolar|multiple sclerosis|amyotrophic|huntington|neuropath|dementia|anxiety|psychiatr)/i },
  { area: "Metabolic", re: /\b(diabet|obesity|overweight|weight management|nash|mash|metabolic|hyperlipidemia|cholesterol|nafld|fatty liver)/i },
  { area: "Cardiovascular", re: /\b(heart failure|hfpef|hfref|cardiac|cardiovascular|hypertension|atrial fibrillation|coronary|thrombo|stroke|myocard)/i },
  { area: "Immunology", re: /\b(psoriasis|arthritis|dermatitis|lupus|crohn|colitis|inflammatory bowel|asthma|copd|eczema|urticaria|hidradenitis|vitiligo|autoimmune|rheumatoid|ankylosing|immune)/i },
];

export function therapeuticArea(indication: string): TherapeuticArea {
  for (const { area, re } of RULES) if (re.test(indication)) return area;
  return "Other";
}
