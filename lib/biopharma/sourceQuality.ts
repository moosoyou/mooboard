/**
 * Heuristic source-quality labels from the feed's `source` name. Deterministic;
 * no network. When the source can't be matched it defaults to "reputable-media"
 * if a name is present, else "unverified" — per the conservative product rule.
 */
import type { SourceTier } from "./types";

const PR_RE =
  /business ?wire|globe ?newswire|pr ?newswire|access ?wire|newsfile|news ?wire|investor relations|company release/i;
const FILING_RE = /\bsec\b|edgar|8-?k|10-?k|10-?q|6-?k|fda\.gov|ema\.europa|regulatory filing/i;
const CONFERENCE_RE = /abstract|asco|esmo|aacr|\bash\b|\bacc\b|\baha\b|conference|symposium|presentation/i;
const MEDIA_RE =
  /reuters|bloomberg|cnbc|wall street journal|\bwsj\b|financial times|\bft\b|barron'?s|marketwatch|forbes|associated press|\bap\b|new york times|nytimes|\bstat\b|endpoints|fierce|biopharma dive|biospace|motley fool|seeking alpha|yahoo|investing\.com|benzinga|guru ?focus|zacks|the globe and mail|nikkei/i;

export function sourceQuality(name: string | undefined | null): SourceTier {
  const n = (name ?? "").trim();
  if (!n) return "unverified";
  if (FILING_RE.test(n)) return "regulatory-filing";
  if (PR_RE.test(n)) return "official-pr";
  if (CONFERENCE_RE.test(n)) return "conference";
  if (MEDIA_RE.test(n)) return "reputable-media";
  // Named but unrecognized source → conservative default.
  return "reputable-media";
}

const TIER_LABELS: Record<SourceTier, string> = {
  "official-pr": "Official PR",
  "regulatory-filing": "Regulatory filing",
  conference: "Conference",
  "reputable-media": "Media",
  unverified: "Unverified",
};

export function sourceTierLabel(tier: SourceTier): string {
  return TIER_LABELS[tier];
}
