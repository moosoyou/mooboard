"use client";

import { useMemo, useState } from "react";
import { GUIDELINE_MAPS, getGuidelineMap, type GuidelineDiseaseId, type GuidelineNode, type GuidelineTone } from "@/lib/biopharma/guidelineMaps";

const toneStyles: Record<GuidelineTone, { card: string; chip: string; dot: string; label: string }> = {
  biomarker: {
    label: "BIOMARKER",
    card: "border-accent/35 bg-accent/[0.075]",
    chip: "border-accent/35 bg-accent/[0.10] text-accent",
    dot: "bg-accent",
  },
  targeted: {
    label: "TARGETED",
    card: "border-accent-3/35 bg-accent-3/[0.075]",
    chip: "border-accent-3/35 bg-accent-3/[0.10] text-accent-3",
    dot: "bg-accent-3",
  },
  io: {
    label: "IO",
    card: "border-accent-2/35 bg-accent-2/[0.075]",
    chip: "border-accent-2/35 bg-accent-2/[0.10] text-accent-2",
    dot: "bg-accent-2",
  },
  chemo: {
    label: "CHEMO BACKBONE",
    card: "border-border bg-panel-2/70",
    chip: "border-border bg-panel text-text-dim",
    dot: "bg-text-faint",
  },
  endocrine: {
    label: "ENDOCRINE",
    card: "border-up/35 bg-up/[0.075]",
    chip: "border-up/35 bg-up/[0.10] text-up",
    dot: "bg-up",
  },
  adc: {
    label: "ADC",
    card: "border-down/35 bg-down/[0.06]",
    chip: "border-down/35 bg-down/[0.09] text-down",
    dot: "bg-down",
  },
  conditional: {
    label: "CONDITIONAL",
    card: "border-dashed border-border bg-panel-2/55",
    chip: "border-dashed border-border bg-panel text-text-faint",
    dot: "bg-text-faint",
  },
};

function NodeCard({ node, selected, onSelect }: { node: GuidelineNode; selected: boolean; onSelect: () => void }) {
  const tone = toneStyles[node.tone];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`group w-full appearance-none rounded-xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(0,0,0,0.18)] ${tone.card} ${node.shape === "dashed" ? "border-dashed" : ""} ${selected ? "ring-2 ring-accent/40" : ""}`}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${tone.chip}`}>{tone.label}</span>
        <span className="rounded-full border border-border bg-panel/80 px-1.5 py-0.5 text-[8px] uppercase tracking-wider text-text-faint">
          {node.shape === "dashed" ? "context" : "mapped"}
        </span>
      </div>
      <div className="flex gap-2">
        <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-text">{node.label}</div>
          <div className="mt-1 text-[11px] leading-relaxed text-text-dim">{node.segment}</div>
          <div className="mt-2 text-[10px] uppercase tracking-wider text-text-faint">{node.treatmentClass}</div>
        </div>
      </div>
    </button>
  );
}

function SourceBadge({ node }: { node: GuidelineNode }) {
  return (
    <a
      href={node.source.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/[0.08] px-2 py-1 text-[10px] font-medium text-accent hover:bg-accent/[0.12]"
    >
      {node.source.body} · verified {node.source.lastVerified}
    </a>
  );
}

function DetailPanel({ node }: { node: GuidelineNode }) {
  return (
    <aside className="rounded-2xl border border-border bg-panel/90 p-4 shadow-[0_18px_60px_rgba(0,0,0,0.18)] lg:sticky lg:top-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SourceBadge node={node} />
        <span className="rounded-full border border-border bg-panel-2 px-2 py-1 text-[10px] uppercase tracking-wider text-text-faint">
          {node.source.status === "source-backed" ? "source-backed" : "audit needed"}
        </span>
      </div>
      <h3 className="text-lg font-semibold text-text">{node.label}</h3>
      <p className="mt-1 text-xs leading-relaxed text-text-dim">{node.setting} · {node.role}</p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        <div className="rounded-xl border border-border bg-panel-2/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-text-faint">Why this node matters</div>
          <p className="mt-1 text-xs leading-relaxed text-text-dim">{node.whyItMatters}</p>
        </div>
        <div className="rounded-xl border border-border bg-panel-2/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-text-faint">Watch areas</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {node.watchAreas.map((w) => (
              <span key={w} className="rounded-full border border-border bg-panel px-2 py-0.5 text-[10px] text-text-dim">{w}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-border bg-panel-2/50 p-3">
        <div className="mb-2 text-[10px] uppercase tracking-wider text-text-faint">Mooboard linked assets</div>
        {node.linkedAssets.length === 0 ? (
          <p className="text-xs text-text-faint">No asset overlay yet for this diagnostic gate.</p>
        ) : (
          <div className="space-y-1.5">
            {node.linkedAssets.map((asset) => (
              <div key={`${asset.company}-${asset.name}`} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-panel px-2 py-1.5">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-text">{asset.name}</div>
                  <div className="truncate text-[10px] text-text-faint">{asset.company}</div>
                </div>
                <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-faint">{asset.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 rounded-xl border border-border bg-panel-2/50 p-3 text-[10px] leading-relaxed text-text-faint">
        <div className="font-semibold uppercase tracking-wider text-text-dim">Source audit</div>
        <div className="mt-1">{node.source.title}</div>
        <div>{node.source.versionOrYear}</div>
        {node.source.note && <div className="mt-1">{node.source.note}</div>}
      </div>
    </aside>
  );
}

export function GuidelineMaps() {
  const [disease, setDisease] = useState<GuidelineDiseaseId>("nsclc");
  const map = getGuidelineMap(disease);
  const [selectedId, setSelectedId] = useState(map.nodes[0]?.id ?? "");
  const selected = useMemo(() => map.nodes.find((n) => n.id === selectedId) ?? map.nodes[0], [map.nodes, selectedId]);
  const lanes = useMemo(() => {
    const grouped = new Map<string, GuidelineNode[]>();
    for (const node of map.nodes) grouped.set(node.lane, [...(grouped.get(node.lane) ?? []), node]);
    return [...grouped.entries()];
  }, [map.nodes]);

  function changeDisease(next: GuidelineDiseaseId) {
    const nextMap = getGuidelineMap(next);
    setDisease(next);
    setSelectedId(nextMap.nodes[0]?.id ?? "");
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pb-16 pt-4">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-panel p-4 shadow-[0_24px_80px_rgba(0,0,0,0.18)] sm:p-5">
        <div className="pointer-events-none absolute inset-0 opacity-70 [background:radial-gradient(circle_at_20%_10%,rgba(219,170,121,0.18),transparent_32%),radial-gradient(circle_at_88%_20%,rgba(255,116,159,0.11),transparent_28%),linear-gradient(135deg,rgba(255,255,255,0.03),transparent)]" />
        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-accent/30 bg-accent/[0.08] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent">
                Prototype
              </span>
              <span className="rounded-full border border-border bg-panel-2 px-2 py-1 text-[10px] uppercase tracking-wider text-text-faint">
                Educational landscape only · not medical advice
              </span>
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">Guideline Maps</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-dim">
              A Mooboard treatment-setting map that turns official guideline logic into visual branches, source badges, and asset overlays — without reprinting guideline tables.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {GUIDELINE_MAPS.map((m) => (
              <button
                key={m.id}
                onClick={() => changeDisease(m.id)}
                aria-pressed={disease === m.id}
                className={`rounded-xl border px-3 py-2 text-left transition ${disease === m.id ? "border-accent bg-accent/[0.10] text-accent" : "border-border bg-panel-2/70 text-text-dim hover:text-text"}`}
              >
                <div className="text-xs font-semibold">{m.disease}</div>
                <div className="text-[10px] text-text-faint">{m.setting}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 rounded-3xl border border-border bg-panel p-3 sm:p-4">
          <div className="mb-4 flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-text-faint">{map.sourceFrame}</div>
              <h3 className="mt-1 text-lg font-semibold text-text">{map.disease} · {map.setting}</h3>
              <p className="mt-1 text-xs text-text-dim">{map.subtitle}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(toneStyles).slice(0, 6).map(([key, tone]) => (
                <span key={key} className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${tone.chip}`}>{tone.label}</span>
              ))}
            </div>
          </div>

          <div className="grid gap-3 xl:grid-cols-3">
            {lanes.map(([lane, nodes]) => (
              <div key={lane} className="rounded-2xl border border-border bg-panel-2/35 p-3">
                <div className="mb-3 flex items-center gap-2">
                  <span className="h-px flex-1 bg-border" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-text-faint">{lane}</span>
                  <span className="h-px flex-1 bg-border" />
                </div>
                <div className="space-y-2">
                  {nodes.map((node) => (
                    <NodeCard key={node.id} node={node} selected={selected?.id === node.id} onSelect={() => setSelectedId(node.id)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {selected && <DetailPanel node={selected} />}
      </section>

      <section className="rounded-2xl border border-border bg-panel px-4 py-3 text-[11px] leading-relaxed text-text-faint">
        <span className="font-semibold uppercase tracking-wider text-text-dim">Prototype guardrails:</span>{" "}
        Official guideline sources only; visible source/date per node; no patient-level treatment advice; no copied proprietary tables; professional-grade regimen ordering requires source-by-source audit before expansion.
      </section>
    </div>
  );
}
