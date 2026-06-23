"use client";

import type { Confidence, Provenance, SoWhat } from "@/lib/biopharma/types";

const CONF_TITLE: Record<Confidence, string> = { high: "High", medium: "Medium", low: "Low" };

/**
 * Renders the structured So What as compact labeled lines. Visually inset so
 * interpretation is clearly separated from the verbatim facts above it. On the
 * card (dense) the headline-redundant "What changed" is dropped and empty
 * beneficiary rows are hidden; the drawer shows the full structure.
 */
export function SoWhatBlock({
  soWhat,
  dense = false,
  provenance = "rule",
}: {
  soWhat: SoWhat;
  dense?: boolean;
  provenance?: Provenance;
}) {
  const upper: [string, string | null][] = dense
    ? [
        ["Why it matters", soWhat.whyItMatters],
        ["Who benefits", soWhat.whoBenefits],
        ["Who's hurt", soWhat.whoIsHurt],
      ]
    : [
        ["What changed", soWhat.whatChanged],
        ["Why it matters", soWhat.whyItMatters],
        ["Who benefits", soWhat.whoBenefits],
        ["Who's hurt", soWhat.whoIsHurt],
      ];
  const visible = dense ? upper.filter(([, v]) => v != null) : upper;
  const interpretationMode =
    provenance === "llm" ? "AI-assisted · source-grounded" : "inferred";

  return (
    <div className="rounded-md border-l-2 border-border-strong bg-panel-2/40 px-2.5 py-2">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-[9px] font-semibold uppercase tracking-wider text-text-dim">
          So what
        </span>
        <span className="text-[9px] uppercase tracking-wide text-text-faint">
          Interpretation: {CONF_TITLE[soWhat.confidence]} · {interpretationMode}
        </span>
      </div>
      <dl className="grid grid-cols-[88px_1fr] gap-x-2 gap-y-1">
        {visible.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-[9px] uppercase tracking-wide text-text-faint">{label}</dt>
            <dd
              className={
                value ? "text-[12px] leading-snug text-text-dim" : "text-[12px] text-text-faint"
              }
            >
              {value ?? "—"}
            </dd>
          </div>
        ))}
        {/* Watch next — the forward-looking line, given a touch more emphasis */}
        <div className="contents">
          <dt className="text-[9px] uppercase tracking-wide text-text-faint">Watch next</dt>
          <dd className="text-[12px] leading-snug text-text-dim">
            <span className="text-accent-2" aria-hidden>
              ▸{" "}
            </span>
            {soWhat.watchNext ?? "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}
