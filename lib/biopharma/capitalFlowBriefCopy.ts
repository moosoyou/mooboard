export function sourceGroundedRationaleLine(asset: string | null | undefined, sourceCue: string): string {
  const cue = sourceCue.replace(/\s+/g, " ").trim();
  const assetLabel = asset?.trim();
  return assetLabel
    ? `Source-specific rationale (${assetLabel}): ${cue}`
    : `Source-specific rationale cue: ${cue}`;
}

export const GENERIC_CAPITAL_FLOW_BRIEF_PATTERNS = [
  /bolsters?\s+deal\s+appetite/i,
  /watch\s+for\s+disclosures?\s+next/i,
  /strengthens?\s+.*portfolio/i,
  /strategic\s+fit/i,
  /signals?\s+capital\s+allocation/i,
  /asset-level\s+diligence/i,
  /not\s+enough\s+for\s+standalone\s+valuation/i,
];

export function isGenericCapitalFlowBriefCopy(value: string): boolean {
  return GENERIC_CAPITAL_FLOW_BRIEF_PATTERNS.some((re) => re.test(value));
}
