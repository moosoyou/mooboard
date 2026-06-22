/**
 * Confidence model. Deterministic and conservative: rule-based events are never
 * "high" on interpretation, and overall confidence is "low" whenever the event
 * type couldn't be determined from keywords.
 */
import type { Confidence, Impact, SourceTier } from "./types";

const ORDER: Confidence[] = ["low", "medium", "high"];
const idx = (c: Confidence) => ORDER.indexOf(c);
export function downgrade(c: Confidence, n = 1): Confidence {
  return ORDER[Math.max(0, idx(c) - n)];
}
export function minConfidence(a: Confidence, b: Confidence): Confidence {
  return idx(a) <= idx(b) ? a : b;
}

/** Factual confidence from source reliability alone. */
export function factualConfidence(tier: SourceTier): Confidence {
  switch (tier) {
    case "regulatory-filing":
    case "official-pr":
      return "high";
    case "conference":
    case "reputable-media":
      return "medium";
    case "unverified":
      return "low";
  }
}

/** Overall confidence shown on the card. */
export function overallConfidence(input: {
  factual: Confidence;
  impact: Impact;
  certainType: boolean;
  textLength: number;
}): Confidence {
  if (!input.certainType) return "low";
  let c = input.factual;
  if (input.impact === "unclear") c = downgrade(c);
  // Headline-only / very short text can't support a high-confidence read.
  if (input.textLength < 200) c = minConfidence(c, "medium");
  return c;
}

/** Interpretation (So What / read-through) confidence — capped at medium for
 * rule-based scaffolds. */
export function interpretationConfidence(input: {
  certainType: boolean;
  impact: Impact;
}): Confidence {
  if (input.certainType && (input.impact === "positive" || input.impact === "negative")) {
    return "medium";
  }
  return "low";
}
