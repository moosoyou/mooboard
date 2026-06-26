/**
 * Conservative keyword classifier mapping an indication string to a broad
 * therapeutic area — used for visual grouping/coloring of the pipeline. Pure +
 * testable. Anything unmatched falls back to "Other" (never a wrong claim).
 *
 * Order matters: rules are evaluated top-to-bottom, most specific first. Notably
 * Autoimmune is checked before Neuroscience/Cardiovascular/Metabolic/Immunology
 * so e.g. "rheumatoid arthritis" lands in Autoimmune — EXCEPT multiple sclerosis
 * (kept in Neuroscience) and type-1 diabetes (kept in Metabolic) by clinical
 * convention. Patterns are open-ended (no trailing boundary) so stems match
 * inflections ("diabet" → "Diabetes", "carcinoma" → "adenocarcinoma").
 */
export type TherapeuticArea =
  | "Oncology"
  | "Autoimmune"
  | "Immunology"
  | "Metabolic"
  | "Neuroscience"
  | "Cardiovascular"
  | "Infectious"
  | "Ophthalmology"
  | "Rare / Genetic"
  | "Other";

const RULES: { area: TherapeuticArea; re: RegExp }[] = [
  {
    // No leading boundary: prefix-attached forms like "adenocarcinoma",
    // "glioblastoma" must still match.
    area: "Oncology",
    re: /(cancer|carcinoma|tumou?r|lymphoma|leuk[ae]mia|myeloma|melanoma|sarcoma|gliom|neoplas|oncolog|metasta|malignan|nsclc|sclc|myelodysplas|myeloproliferat|myelofibros|blastoma)/i,
  },
  {
    area: "Rare / Genetic",
    re: /\b(ha?emophilia|muscular dystrophy|cystic fibrosis|sickle cell|spinal muscular atrophy|amyloid|gaucher|fabry|pompe|duchenne|hereditary|rare disease|paroxysmal nocturnal h[ae]moglobinuria|\bpnh\b|porphyria|angioedema|alpha-?1)/i,
  },
  {
    area: "Infectious",
    re: /\b(hiv|hepatitis|influenza|covid|sars|\brsv\b|respiratory syncytial|vaccin|infect|bacteri|viral|virus|tuberculosis|malaria|sepsis|fungal|candida)/i,
  },
  {
    area: "Ophthalmology",
    re: /\b(macular|retina|retinit|retinopath|glaucoma|ophthalm|geographic atrophy|uveitis|\bamd\b|age-related macular|diabetic macular ?edema|\bdme\b|stargardt|dry eye)/i,
  },
  {
    area: "Autoimmune",
    re: /\b(rheumatoid|psoriasis|psoriatic|lupus|\bsle\b|crohn|colitis|inflammatory bowel|\bibd\b|ankylosing|spondyloarthritis|spondylitis|sj[oö]gren|myasthenia|vasculitis|granulomatosis|scleroderma|systemic sclerosis|vitiligo|alopecia areata|immune thrombocytopenia|\bitp\b|graves|thyroiditis|hashimoto|juvenile idiopathic arthritis|idiopathic arthritis|dermatomyositis|\bmyositis|pemphigus|autoimmune|multiple system atrophy|iga ?nephropathy|glomerulonephritis|celiac|coeliac)/i,
  },
  {
    area: "Neuroscience",
    re: /\b(alzheimer|parkinson|depress|migraine|epilep|seizure|schizophren|bipolar|multiple sclerosis|amyotrophic|huntington|neuropath|dementia|anxiety|psychiatr|use disorder|addiction|smoking|nicotine|substance|narcolep|insomnia|tourette|autism)/i,
  },
  {
    area: "Metabolic",
    re: /\b(diabet|obesity|overweight|weight management|nash|mash|metabolic|hyperlipidemia|cholesterol|nafld|fatty liver|dyslipid|hypertriglycerid)/i,
  },
  {
    area: "Cardiovascular",
    re: /\b(heart failure|hfpef|hfref|cardiac|cardiomyopath|cardiovascular|hypertension|atrial fibrillation|arrhythmia|coronary|thrombo|stroke|myocard|atherosclero|peripheral arterial|\bpad\b|pulmonary arterial hypertension|\bpah\b)/i,
  },
  {
    area: "Immunology",
    re: /\b(asthma|copd|atopic dermatitis|eczema|urticaria|allerg|hidradenitis|nasal polyp|rhinosinusitis|prurigo|chronic spontaneous urticaria|graft|transplant|inflammat|immune|immunolog)/i,
  },
];

export function therapeuticArea(indication: string): TherapeuticArea {
  for (const { area, re } of RULES) if (re.test(indication)) return area;
  return "Other";
}
