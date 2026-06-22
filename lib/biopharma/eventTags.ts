/**
 * Event-level tagging — derives tags from the EVENT text (headline/summary),
 * NOT from the company's whole business. This is a deliberately small
 * guardrail keyword map for obvious high-value cases, not a taxonomy: nuanced
 * event tagging is a Tier-B (LLM) concern. Company/universe tags are only used
 * as clearly-labeled context elsewhere, never as primary event tags.
 *
 * A universe entry's own disease areas / modalities are added ONLY when they
 * literally appear in the event text (so they're event-supported, not assumed).
 */

type TagKind = "disease" | "modality" | "theme";
interface Tag {
  label: string;
  kind: TagKind;
}

const RULES: { re: RegExp; tags: Tag[] }[] = [
  // Blood-brain-barrier / CNS drug delivery
  {
    re: /blood[- ]?brain barrier|\bBBB\b|brain ?transporter|\bTfR\b|transferrin receptor|brain shuttle|brain[- ]penetrant|brain delivery/i,
    tags: [
      { label: "BBB shuttle", kind: "modality" },
      { label: "CNS", kind: "disease" },
      { label: "Drug delivery", kind: "theme" },
    ],
  },
  // Neurodegeneration / CNS
  {
    re: /alzheimer|parkinson|neurodegener|\bCNS\b|amyloid|\btau\b|dementia|huntington|\bALS\b|multiple sclerosis|neurolog/i,
    tags: [
      { label: "CNS", kind: "disease" },
      { label: "Neurodegeneration", kind: "theme" },
    ],
  },
  // Incretin / cardiometabolic
  {
    re: /\bGLP-?1\b|incretin|\bGIP\b|tirzepatide|semaglutide|retatrutide/i,
    tags: [
      { label: "Incretin", kind: "modality" },
      { label: "Cardiometabolic", kind: "theme" },
    ],
  },
  {
    re: /obesity|weight[- ]loss|overweight/i,
    tags: [
      { label: "Obesity", kind: "disease" },
      { label: "Cardiometabolic", kind: "theme" },
    ],
  },
  {
    re: /\bdiabet\w*/i,
    tags: [
      { label: "Diabetes", kind: "disease" },
      { label: "Cardiometabolic", kind: "theme" },
    ],
  },
  // ADC / oncology
  {
    re: /antibody[- ]drug conjugate|\bADC\b/i,
    tags: [
      { label: "ADC", kind: "modality" },
      { label: "Oncology", kind: "disease" },
    ],
  },
  {
    re: /\bPD-?(1|L1)\b|checkpoint inhibitor|immuno-?oncology/i,
    tags: [
      { label: "Immuno-oncology", kind: "theme" },
      { label: "Oncology", kind: "disease" },
    ],
  },
  {
    re: /oncology|\bcancer\b|tumou?r|carcinoma|lymphoma|leukemia|melanoma|metasta/i,
    tags: [{ label: "Oncology", kind: "disease" }],
  },
  // A few more obvious areas / modalities
  {
    re: /immunolog|autoimmune|inflammat|rheumatoid|psoriasis|lupus|crohn|colitis|atopic/i,
    tags: [{ label: "Immunology", kind: "disease" }],
  },
  { re: /\bvaccine\b|immuniz/i, tags: [{ label: "Vaccines", kind: "disease" }] },
  {
    re: /gene therapy|gene editing|crispr|\baav\b/i,
    tags: [{ label: "Gene therapy", kind: "modality" }],
  },
  {
    re: /\bRNAi\b|sirna|antisense|oligonucleotide/i,
    tags: [{ label: "RNAi", kind: "modality" }],
  },
  { re: /\bmRNA\b/i, tags: [{ label: "mRNA", kind: "modality" }] },
  { re: /bispecific/i, tags: [{ label: "Bispecific", kind: "modality" }] },
];

export interface DerivedTags {
  /** Event tags for the card chips (text-derived, capped). May be empty. */
  tags: string[];
  /** Best event-level disease area (text-derived) — for detail fields. */
  diseaseArea: string | null;
  /** Best event-level modality (text-derived) — for detail fields. */
  modality: string | null;
}

const MAX_TAGS = 4;

export function deriveEventTags(
  text: string,
  entry?: { diseaseAreas: string[]; modalities: string[] },
): DerivedTags {
  const collected: Tag[] = [];
  for (const rule of RULES) if (rule.re.test(text)) collected.push(...rule.tags);

  // A company's own areas/modalities count ONLY if present in the event text.
  if (entry) {
    const lower = text.toLowerCase();
    for (const d of entry.diseaseAreas)
      if (lower.includes(d.toLowerCase())) collected.push({ label: d, kind: "disease" });
    for (const m of entry.modalities)
      if (lower.includes(m.toLowerCase())) collected.push({ label: m, kind: "modality" });
  }

  // De-dupe by label, preserving first-seen order.
  const seen = new Set<string>();
  const tags: Tag[] = [];
  for (const t of collected) {
    if (seen.has(t.label)) continue;
    seen.add(t.label);
    tags.push(t);
  }

  return {
    tags: tags.map((t) => t.label).slice(0, MAX_TAGS),
    diseaseArea: tags.find((t) => t.kind === "disease")?.label ?? null,
    modality: tags.find((t) => t.kind === "modality")?.label ?? null,
  };
}

/**
 * Company exposure — the company's broader business areas that are NOT part of
 * this event's tags. Used only as labeled secondary context (drawer), never as
 * event tags.
 */
export function companyExposure(
  entry: { diseaseAreas: string[]; modalities: string[]; themes: string[] } | undefined,
  eventTags: string[],
): string[] {
  if (!entry) return [];
  const taken = new Set(eventTags);
  const out: string[] = [];
  // Disease areas + themes (mechanisms/franchises) are the most informative
  // exposure signal; generic modalities come last.
  for (const c of [...entry.diseaseAreas, ...entry.themes, ...entry.modalities]) {
    if (taken.has(c)) continue;
    taken.add(c);
    out.push(c);
  }
  return out.slice(0, 6);
}
