"use client";

import type {
  Confidence,
  EventType,
  Impact,
  Provenance,
  SourceTier,
} from "@/lib/biopharma/types";
import { sourceTierLabel } from "@/lib/biopharma/sourceQuality";

const CONF_TITLE: Record<Confidence, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

const TYPE_LABEL: Record<EventType, string> = {
  catalyst: "Catalyst",
  clinical: "Clinical",
  deal: "Deal",
  regulatory: "Regulatory",
  commercial: "Commercial",
};

/** Monochrome type chip — the word carries the meaning, no rainbow. */
export function TypeBadge({ type }: { type: EventType }) {
  return (
    <span className="rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-text-dim">
      {TYPE_LABEL[type]}
    </span>
  );
}

const IMPACT: Record<Impact, { label: string; cls: string; mark: string }> = {
  positive: { label: "Positive", cls: "text-up", mark: "▲" },
  negative: { label: "Negative", cls: "text-down", mark: "▼" },
  mixed: { label: "Mixed", cls: "text-text-dim", mark: "◆" },
  neutral: { label: "Neutral", cls: "text-text-faint", mark: "•" },
  unclear: { label: "Unclear", cls: "text-text-faint", mark: "•" },
};

export function ImpactTag({ impact }: { impact: Impact }) {
  const i = IMPACT[impact];
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-medium ${i.cls}`}
      title={`Event impact direction: ${i.label}`}
    >
      <span aria-hidden>{i.mark}</span>
      {i.label}
    </span>
  );
}

export function TagChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-border px-1.5 py-0.5 text-[9px] text-text-faint">
      {children}
    </span>
  );
}

const TIER_DOT: Record<SourceTier, string> = {
  "official-pr": "var(--accent)",
  "regulatory-filing": "var(--accent)",
  conference: "var(--accent-2)",
  "reputable-media": "var(--text-dim)",
  unverified: "var(--text-faint)",
};

export function SourceBadge({ tier }: { tier: SourceTier }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-text-faint"
      title={`Source quality: ${sourceTierLabel(tier)}`}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: TIER_DOT[tier] }}
      />
      {sourceTierLabel(tier)}
    </span>
  );
}

const CONF_DOT: Record<Confidence, string> = {
  high: "var(--up)",
  medium: "var(--accent-2)",
  low: "var(--text-faint)",
};

export function ConfidenceBadge({
  level,
  kind = "fact",
}: {
  level: Confidence;
  kind?: "fact" | "interpretation";
}) {
  const prefix = kind === "fact" ? "Fact" : "Interpretation";
  return (
    <span
      className="inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-text-faint"
      title={`${prefix} confidence: ${CONF_TITLE[level]}`}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: CONF_DOT[level] }}
      />
      {prefix}: {CONF_TITLE[level]}
    </span>
  );
}

const PROV: Record<Provenance, { label: string; dot: string; title: string }> = {
  rule: {
    label: "Source-backed",
    dot: "var(--text-dim)",
    title: "Rule-based: classified deterministically from the source headline/summary.",
  },
  llm: {
    label: "AI-assisted · source-grounded",
    dot: "var(--accent)",
    title: "LLM-enriched strictly from the supplied source text.",
  },
  demo: {
    label: "Demo data",
    dot: "var(--accent-2)",
    title: "Illustrative sample event — not live news.",
  },
};

export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const p = PROV[provenance];
  return (
    <span
      className="inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-text-faint"
      title={p.title}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: p.dot }} />
      {p.label}
    </span>
  );
}
