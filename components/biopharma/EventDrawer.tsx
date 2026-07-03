"use client";

import { useEffect } from "react";
import { useEventEnrichment } from "@/lib/hooks";
import type {
  BiopharmaEvent,
  CatalystDetail,
  ClinicalDetail,
  Confidence,
  DealDetail,
  RegulatoryDetail,
} from "@/lib/biopharma/types";
import { timeAgo } from "@/lib/format";
import {
  ConfidenceBadge,
  ImpactTag,
  ProvenanceBadge,
  SourceBadge,
  TagChip,
  TypeBadge,
} from "./badges";
import { SoWhatBlock } from "./SoWhatBlock";

const cap = (c: Confidence) => c[0].toUpperCase() + c.slice(1);

/** A labeled field — renders nothing when the value is absent (absent fields
 * are summarized together in a "Not stated in source" line instead). */
function Row({ label, value }: { label: string; value: string | null }) {
  if (value == null) return null;
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 py-0.5">
      <dt className="text-[10px] uppercase tracking-wide text-text-faint">{label}</dt>
      <dd className="text-[12px] leading-snug text-text-dim">{value}</dd>
    </div>
  );
}

/** A field that stays visible even when empty because the absence is itself
 * informative (e.g. "Comparator unavailable", "Timeline not stated"). */
function NotableRow({ label, value, empty }: { label: string; value: string | null; empty: string }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 py-0.5">
      <dt className="text-[10px] uppercase tracking-wide text-text-faint">{label}</dt>
      <dd className={value ? "text-[12px] leading-snug text-text-dim" : "text-[12px] italic text-text-faint"}>
        {value ?? empty}
      </dd>
    </div>
  );
}

function NotStated({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null;
  return (
    <p className="mt-2 text-[10px] leading-snug text-text-faint">
      <span className="uppercase tracking-wide">Not stated in source</span> · {labels.join(", ")}
    </p>
  );
}

const nullLabels = (pairs: [string, string | null][]) =>
  pairs.filter(([, v]) => v == null).map(([l]) => l);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border px-4 py-3">
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-dim">
        {title}
      </h3>
      {children}
    </section>
  );
}

function DealSection({ d }: { d: DealDetail }) {
  const allTermsNull =
    !d.upfront &&
    !d.milestones &&
    !d.royalty &&
    !d.perShare &&
    !d.transactionValue &&
    !d.premium &&
    !d.territory &&
    !d.optionRights;
  const meta: [string, string | null][] = [
    ["Deal type", d.dealType],
    ["Asset", d.asset],
    ["Stage", d.stage],
    ["Buyer rationale", d.buyerRationale],
    ["Seller rationale", d.sellerRationale],
    ["Economic substance", d.economicSubstance],
    ["Key risk", d.keyRisk],
  ];
  return (
    <Section title="Deal detail">
      <dl>
        {meta.map(([l, v]) => (
          <Row key={l} label={l} value={v} />
        ))}
        {!allTermsNull && (
          <>
            <Row label="Per share" value={d.perShare} />
            <Row label="Transaction value" value={d.transactionValue} />
            <Row label="Premium" value={d.premium} />
            <Row label="Upfront" value={d.upfront} />
            <Row label="Milestones" value={d.milestones} />
            <Row label="Royalty" value={d.royalty} />
            <Row label="Territory" value={d.territory} />
            <Row label="Option rights" value={d.optionRights} />
          </>
        )}
      </dl>
      {allTermsNull && (
        <div className="mt-1.5 rounded border border-border bg-panel-2/40 px-2 py-1.5 text-[11px] italic text-text-faint">
          Terms undisclosed
        </div>
      )}
      <NotStated labels={nullLabels(meta)} />
    </Section>
  );
}

function ClinicalSection({ d }: { d: ClinicalDetail }) {
  const expected: [string, string | null][] = [
    ["Phase", d.phase],
    ["Population", d.population],
    ["Endpoint", d.endpoint],
    ["Efficacy", d.efficacy],
    ["Safety", d.safety],
  ];
  return (
    <Section title="Clinical detail">
      <dl>
        <Row label="Drug" value={d.drug} />
        <Row label="Indication" value={d.indication} />
        {expected.map(([l, v]) => (
          <Row key={l} label={l} value={v} />
        ))}
        <NotableRow label="Comparator" value={d.comparator} empty="Comparator unavailable" />
        <Row label="Evidence" value={cap(d.evidenceQuality)} />
      </dl>
      <NotStated labels={nullLabels(expected)} />
      <p className="mt-2 text-[10px] italic leading-snug text-text-faint">{d.crossTrialCaveat}</p>
    </Section>
  );
}

function RegulatorySection({ d }: { d: RegulatoryDetail }) {
  const expected: [string, string | null][] = [
    ["Agency", d.agency],
    ["Decision", d.decision],
    ["Label scope", d.labelScope],
  ];
  return (
    <Section title="Regulatory detail">
      <dl>
        {expected.map(([l, v]) => (
          <Row key={l} label={l} value={v} />
        ))}
        <NotableRow label="Timeline" value={d.date} empty="Timeline not stated" />
      </dl>
      <NotStated labels={nullLabels(expected)} />
    </Section>
  );
}

function CatalystSection({ d }: { d: CatalystDetail }) {
  return (
    <Section title="Catalyst detail">
      <dl>
        <NotableRow label="Expected timing" value={d.expectedTiming} empty="Timing not stated" />
        <Row label="Why it matters" value={d.whyItMatters} />
        <Row label="Expectation risk" value={d.expectationRisk} />
      </dl>
      <NotStated labels={nullLabels([["Expectation risk", d.expectationRisk]])} />
      {d.relatedNames.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {d.relatedNames.map((n) => (
            <TagChip key={n}>{n}</TagChip>
          ))}
        </div>
      )}
    </Section>
  );
}

export function EventDrawer({
  event,
  onClose,
}: {
  event: BiopharmaEvent | null;
  onClose: () => void;
}) {
  // On-demand source-grounded enrichment (no-op when disabled or on failure).
  const { data, isFetching } = useEventEnrichment(event);

  useEffect(() => {
    if (!event) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [event, onClose]);

  if (!event) return null;

  // Use validated enrichment when available; otherwise the deterministic event.
  const ev = data?.enriched ? data.event : event;
  const enriching = isFetching && !data;

  const tags = ev.eventTags;
  const rt = ev.readThrough;
  const hasReadThrough = !!(rt.directImpact || rt.themeImpact);
  const hasLink = ev.source.url && ev.source.url !== "#";

  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col overflow-hidden border-l border-border-strong bg-panel shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`${ev.company} event detail`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="num text-base font-bold text-text">{ev.symbol}</span>
              <span className="truncate text-xs text-text-dim">{ev.company}</span>
              <TypeBadge type={ev.type} />
              <ImpactTag impact={ev.impact} />
            </div>
            <p className="mt-1.5 text-sm leading-snug text-text">{ev.headline}</p>
            {enriching && (
              <p className="mt-1 animate-pulse text-[10px] uppercase tracking-wider text-text-faint">
                Enriching from source…
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close detail"
            className="shrink-0 text-text-faint hover:text-text"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1 px-4 py-3">
              {tags.map((t) => (
                <TagChip key={t}>{t}</TagChip>
              ))}
            </div>
          )}

          {/* Facts (verbatim) */}
          <Section title="Key facts">
            <ul className="flex flex-col gap-1">
              {ev.facts.map((f, i) => (
                <li key={i} className="flex gap-1.5 text-[12px] leading-snug text-text-dim">
                  <span className="text-text-faint" aria-hidden>
                    ·
                  </span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </Section>

          {/* So What (interpretation) — SoWhatBlock provides its own header */}
          <section className="border-t border-border px-4 py-3">
            <SoWhatBlock soWhat={ev.soWhat} provenance={ev.provenance} />
          </section>

          {/* Type-specific detail */}
          {ev.detail?.kind === "deal" && <DealSection d={ev.detail} />}
          {ev.detail?.kind === "clinical" && <ClinicalSection d={ev.detail} />}
          {ev.detail?.kind === "regulatory" && <RegulatorySection d={ev.detail} />}
          {ev.detail?.kind === "catalyst" && <CatalystSection d={ev.detail} />}

          {/* Caveats — only present from validated source-grounded enrichment */}
          {ev.caveats && ev.caveats.length > 0 && (
            <Section title="Caveats">
              <ul className="flex flex-col gap-1">
                {ev.caveats.map((c, i) => (
                  <li key={i} className="flex gap-1.5 text-[12px] leading-snug text-text-dim">
                    <span className="text-text-faint" aria-hidden>
                      ·
                    </span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {/* Read-through */}
          <Section title="Read-through">
            {hasReadThrough ? (
              <dl>
                <Row label="Direct" value={rt.directImpact} />
                <Row label="Theme" value={rt.themeImpact} />
              </dl>
            ) : (
              <p className="text-[12px] italic text-text-faint">
                No material read-through identified
              </p>
            )}
            {rt.peers.length > 0 && (
              <div className="mt-2 flex flex-col gap-1">
                {rt.peers.map((p) => (
                  <div
                    key={p.symbol}
                    className="grid grid-cols-[64px_1fr] items-start gap-2 text-[11px]"
                  >
                    <span className="num font-semibold text-text-dim">{p.symbol}</span>
                    <span className="text-text-faint">{p.rationale}</span>
                  </div>
                ))}
              </div>
            )}
            {rt.confidence === "low" && (
              <p className="mt-2 text-[10px] italic text-text-faint">
                Low confidence · inferred from tags
              </p>
            )}
          </Section>

          {/* Coverage — other articles clustered into this event */}
          {ev.coverage && ev.coverage.length > 0 && (
            <Section title={`Coverage · ${ev.coverageCount} sources`}>
              <ul className="flex flex-col gap-1.5">
                {ev.coverage.map((c, i) => (
                  <li key={i} className="flex flex-col gap-0.5">
                    <span className="text-[12px] leading-snug text-text-dim">{c.headline}</span>
                    <span className="text-[10px] uppercase tracking-wider text-text-faint">
                      {c.url && c.url !== "#" ? (
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent-2 hover:underline"
                        >
                          {c.name} ↗
                        </a>
                      ) : (
                        c.name
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {/* Company exposure — context, NOT event tags */}
          {ev.companyExposure.length > 0 && (
            <Section title="Company exposure">
              <p className="mb-1.5 text-[10px] italic leading-snug text-text-faint">
                {ev.company}&apos;s broader focus areas — not specific to this event.
              </p>
              <div className="flex flex-wrap gap-1">
                {ev.companyExposure.map((t) => (
                  <TagChip key={t}>{t}</TagChip>
                ))}
              </div>
            </Section>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-2.5">
          <ProvenanceBadge provenance={ev.provenance} />
          <SourceBadge tier={ev.source.tier} />
          <ConfidenceBadge level={ev.factualConfidence} kind="fact" />
          <span className="ml-auto flex items-center gap-2 text-[9px] uppercase tracking-wider text-text-faint">
            <span className="num normal-case">{timeAgo(ev.source.datetime)}</span>
            {hasLink ? (
              <a
                href={ev.source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent-2 hover:underline"
              >
                {ev.source.name} ↗
              </a>
            ) : (
              <span className="normal-case text-text-faint">{ev.source.name}</span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
