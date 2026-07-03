"use client";

import { useEffect, useMemo, useState } from "react";
import {
  GUIDELINE_MAPS,
  getGuidelineMap,
  getPathwaysForDisease,
  type GuidelineDiseaseId,
  type GuidelineLine,
  type GuidelineRegimenNode,
  type GuidelineSegmentPathway,
  type GuidelineTone,
} from "@/lib/biopharma/guidelineMaps";

const LINE_LABELS: Record<GuidelineLine, string> = {
  testing: "1. Test / classify",
  "first-line": "2. First line",
  progression: "3. If it grows",
  maintenance: "4. Maintenance",
  "second-line-plus": "5. Later line",
};
const LINE_ORDER: GuidelineLine[] = ["testing", "first-line", "progression", "maintenance", "second-line-plus"];

const toneStyles: Record<GuidelineTone, { card: string; chip: string; dot: string; label: string }> = {
  biomarker: { label: "BIOMARKER", card: "border-accent/35 bg-accent/[0.075]", chip: "border-accent/35 bg-accent/[0.10] text-accent", dot: "bg-accent" },
  targeted: { label: "TARGETED", card: "border-accent-3/35 bg-accent-3/[0.075]", chip: "border-accent-3/35 bg-accent-3/[0.10] text-accent-3", dot: "bg-accent-3" },
  io: { label: "IO", card: "border-accent-2/35 bg-accent-2/[0.075]", chip: "border-accent-2/35 bg-accent-2/[0.10] text-accent-2", dot: "bg-accent-2" },
  chemo: { label: "CHEMO", card: "border-border bg-panel-2/70", chip: "border-border bg-panel text-text-dim", dot: "bg-text-faint" },
  endocrine: { label: "ENDOCRINE", card: "border-up/35 bg-up/[0.075]", chip: "border-up/35 bg-up/[0.10] text-up", dot: "bg-up" },
  adc: { label: "ADC", card: "border-down/35 bg-down/[0.06]", chip: "border-down/35 bg-down/[0.09] text-down", dot: "bg-down" },
  conditional: { label: "CONTEXT", card: "border-dashed border-border bg-panel-2/55", chip: "border-dashed border-border bg-panel text-text-faint", dot: "bg-text-faint" },
};

function statusClass(status: GuidelineRegimenNode["status"]): string {
  if (status === "Preferred") return "border-accent-3/35 bg-accent-3/[0.10] text-accent-3";
  if (status === "Other recommended") return "border-accent-2/35 bg-accent-2/[0.09] text-accent-2";
  if (status === "Used in certain cases") return "border-border bg-panel text-text-dim";
  if (status.includes("maintenance")) return "border-up/35 bg-up/[0.09] text-up";
  return "border-border bg-panel text-text-faint";
}

function SourceBadge({ node }: { node: GuidelineRegimenNode }) {
  return <a href={node.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/[0.08] px-2 py-1 text-[10px] font-medium text-accent hover:bg-accent/[0.12]">{node.source.body} · {node.source.lastVerified}</a>;
}

function RegimenCard({ node, selected, onSelect }: { node: GuidelineRegimenNode; selected: boolean; onSelect: () => void }) {
  const tone = toneStyles[node.tone];
  return (
    <button type="button" aria-pressed={selected} onClick={onSelect} className={`appearance-none rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_rgba(255,255,255,0.12)] ${tone.card} ${selected ? "ring-2 ring-accent/45" : ""}`}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5"><span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider ${statusClass(node.status)}`}>{node.status}</span><span className={`rounded-full border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider ${tone.chip}`}>{tone.label}</span></div>
      <div className="flex gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone.dot}`} /><div className="min-w-0"><div className="text-[12px] font-semibold leading-snug text-text">{node.regimen}</div><div className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-text-dim">{node.population}</div></div></div>
    </button>
  );
}

function SegmentSelector({ pathways, selectedId, onSelect }: { pathways: GuidelineSegmentPathway[]; selectedId: string; onSelect: (id: string) => void }) {
  return <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{pathways.map((path) => <button key={path.id} type="button" onClick={() => onSelect(path.id)} aria-pressed={selectedId === path.id} className={`rounded-2xl border p-3 text-left transition ${selectedId === path.id ? "border-accent bg-accent/[0.10] text-accent" : "border-border bg-panel-2/60 text-text-dim hover:text-text"}`}><div className="text-sm font-semibold">{path.label}</div><div className="mt-1 text-[10px] leading-relaxed text-text-faint">{path.eligibility}</div></button>)}</div>;
}

function InfoBox({ label, text }: { label: string; text: string }) {
  return <div className="rounded-xl border border-border bg-panel-2/50 p-3"><div className="text-[10px] uppercase tracking-wider text-text-faint">{label}</div><p className="mt-1 text-xs leading-relaxed text-text-dim">{text}</p></div>;
}

function DetailPanel({ node, path }: { node: GuidelineRegimenNode; path: GuidelineSegmentPathway }) {
  const relatedLater = path.nodes.filter((n) => LINE_ORDER.indexOf(n.line) > LINE_ORDER.indexOf(node.line));
  return (
    <aside className="rounded-2xl border border-border bg-panel/90 p-4 shadow-[0_0_0_1px_rgba(255,255,255,0.06)] lg:sticky lg:top-3">
      <div className="mb-3 flex flex-wrap items-center gap-2"><SourceBadge node={node} /><span className={`rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${statusClass(node.status)}`}>{node.status}</span></div>
      <h3 className="text-lg font-semibold text-text">{node.regimen}</h3>
      <p className="mt-1 text-xs leading-relaxed text-text-dim">{LINE_LABELS[node.line]} · {node.priorContext}</p>
      <div className="mt-4 space-y-2"><InfoBox label="Plain meaning" text={node.plainMeaning} /><InfoBox label="How it connects" text={node.relation} /><InfoBox label="Population / setting" text={node.population} /></div>
      <div className="mt-3 rounded-xl border border-border bg-panel-2/50 p-3"><div className="text-[10px] uppercase tracking-wider text-text-faint">Components</div><div className="mt-2 flex flex-wrap gap-1.5">{node.components.map((c) => <span key={c} className="rounded-full border border-border bg-panel px-2 py-0.5 text-[10px] text-text-dim">{c}</span>)}</div></div>
      <div className="mt-3 rounded-xl border border-border bg-panel-2/50 p-3"><div className="mb-2 text-[10px] uppercase tracking-wider text-text-faint">What comes after in this branch</div>{relatedLater.length === 0 ? <p className="text-xs text-text-faint">No later node in this selected branch yet.</p> : <div className="space-y-1.5">{relatedLater.slice(0, 4).map((n) => <div key={n.id} className="rounded-lg border border-border/70 bg-panel px-2 py-1.5"><div className="text-[10px] uppercase tracking-wider text-text-faint">{LINE_LABELS[n.line]} · {n.status}</div><div className="mt-0.5 text-xs font-medium text-text">{n.regimen}</div></div>)}</div>}</div>
      <div className="mt-3 rounded-xl border border-border bg-panel-2/50 p-3"><div className="mb-2 text-[10px] uppercase tracking-wider text-text-faint">Mooboard linked assets</div>{node.linkedAssets.length === 0 ? <p className="text-xs text-text-faint">No asset overlay yet for this node.</p> : <div className="space-y-1.5">{node.linkedAssets.map((asset) => <div key={`${asset.company}-${asset.name}`} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-panel px-2 py-1.5"><div className="min-w-0"><div className="truncate text-xs font-medium text-text">{asset.name}</div><div className="truncate text-[10px] text-text-faint">{asset.company}</div></div><span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-faint">{asset.status}</span></div>)}</div>}</div>
      <div className="mt-3 rounded-xl border border-border bg-panel-2/50 p-3 text-[10px] leading-relaxed text-text-faint"><div className="font-semibold uppercase tracking-wider text-text-dim">Source audit</div><div className="mt-1">{node.source.title}</div><div>{node.source.versionOrYear}</div><div className="mt-1">Citation: {node.citationLocator}</div>{node.source.note && <div className="mt-1">{node.source.note}</div>}</div>
    </aside>
  );
}

type SourceWatchSummary = {
  checkedAt: string;
  sourceCount: number;
  unreachable: number;
  reviewNeeded: boolean;
  policy: string;
  sources: { body: string; title: string; url: string; ok: boolean; status: number | null; lastModified: string | null; etag: string | null; baselineVersion: string; baselineVerified: string }[];
};

function SourceFreshnessStrip({ data }: { data: SourceWatchSummary | null }) {
  if (!data) {
    return <div className="rounded-2xl border border-border bg-panel-2/55 px-3 py-2 text-[10px] uppercase tracking-wider text-text-faint">Source watch · checking official references…</div>;
  }
  const flagged = data.sources.filter((source) => !source.ok);
  const sampled = data.sources.slice(0, 4);
  return (
    <section className={`rounded-2xl border px-3 py-2 ${data.reviewNeeded ? "border-down/35 bg-down/[0.06]" : "border-accent/25 bg-accent/[0.055]"}`}>
      <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wider">
        <span className={data.reviewNeeded ? "text-down" : "text-accent"}>Source watch</span>
        <span className="text-text-faint">{data.sourceCount} official references probed</span>
        <span className="text-text-faint">· {data.unreachable === 0 ? "all reachable" : `${data.unreachable} needs review`}</span>
        <span className="text-text-faint">· treatment copy is not auto-mutated</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {(flagged.length ? flagged : sampled).map((source) => (
          <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className={`rounded-full border px-2 py-0.5 text-[10px] ${source.ok ? "border-border bg-panel text-text-faint" : "border-down/30 bg-down/[0.08] text-down"}`}>
            {source.body} {source.status ?? "ERR"}{source.lastModified ? " · updated header" : ""}
          </a>
        ))}
      </div>
    </section>
  );
}

function PathwayBoard({ path, selectedId, onSelect }: { path: GuidelineSegmentPathway; selectedId: string; onSelect: (id: string) => void }) {
  const selected = path.nodes.find((n) => n.id === selectedId) ?? path.nodes[0];
  return <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]"><div className="min-w-0 rounded-3xl border border-border bg-panel p-3 sm:p-4"><div className="mb-4 border-b border-border pb-3"><div className="text-[10px] uppercase tracking-wider text-text-faint">{path.sourceFrame}</div><h3 className="mt-1 text-lg font-semibold text-text">{path.label}</h3><p className="mt-1 max-w-3xl text-xs leading-relaxed text-text-dim">{path.plainLanguage}</p></div><div className="grid gap-3 xl:grid-cols-5">{LINE_ORDER.map((line) => { const nodes = path.nodes.filter((n) => n.line === line); return <div key={line} className="rounded-2xl border border-border bg-panel-2/35 p-3"><div className="mb-3 text-center text-[10px] font-semibold uppercase tracking-wider text-text-faint">{LINE_LABELS[line]}</div><div className="space-y-2">{nodes.length === 0 ? <div className="rounded-xl border border-dashed border-border px-2 py-6 text-center text-[10px] text-text-faint">No node in this line</div> : nodes.map((node) => <RegimenCard key={node.id} node={node} selected={selected?.id === node.id} onSelect={() => onSelect(node.id)} />)}</div></div>; })}</div></div>{selected && <DetailPanel node={selected} path={path} />}</section>;
}

export function GuidelineMaps() {
  const [disease, setDisease] = useState<GuidelineDiseaseId>("nsclc");
  const pathways = getPathwaysForDisease(disease);
  const map = getGuidelineMap(disease);
  const [segmentId, setSegmentId] = useState(pathways[0]?.id ?? "");
  const selectedPath = useMemo(() => pathways.find((p) => p.id === segmentId) ?? pathways[0], [pathways, segmentId]);
  const [selectedNodeId, setSelectedNodeId] = useState(selectedPath?.nodes[0]?.id ?? "");
  const [sourceWatch, setSourceWatch] = useState<SourceWatchSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/biopharma/guideline-sources")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => { if (!cancelled && payload) setSourceWatch(payload); })
      .catch(() => { if (!cancelled) setSourceWatch(null); });
    return () => { cancelled = true; };
  }, []);

  function changeDisease(next: GuidelineDiseaseId) {
    const nextPathways = getPathwaysForDisease(next);
    setDisease(next); setSegmentId(nextPathways[0]?.id ?? ""); setSelectedNodeId(nextPathways[0]?.nodes[0]?.id ?? "");
  }
  function changeSegment(id: string) { const next = pathways.find((p) => p.id === id); setSegmentId(id); setSelectedNodeId(next?.nodes[0]?.id ?? ""); }

  return <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pb-16 pt-4"><section className="relative overflow-hidden rounded-3xl border border-border bg-panel p-4 shadow-[0_0_0_1px_rgba(255,255,255,0.06)] sm:p-5"><div className="pointer-events-none absolute inset-0 opacity-70 [background:radial-gradient(circle_at_20%_10%,rgba(219,170,121,0.18),transparent_32%),radial-gradient(circle_at_88%_20%,rgba(255,116,159,0.11),transparent_28%),linear-gradient(135deg,rgba(255,255,255,0.03),transparent)]" /><div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-accent/30 bg-accent/[0.08] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent">Pathway engine v2</span><span className="rounded-full border border-border bg-panel-2 px-2 py-1 text-[10px] uppercase tracking-wider text-text-faint">Educational landscape only · not medical advice</span></div><h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">Guideline Maps</h2><p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-dim">Press a disease, then a patient segment. The map walks left-to-right from testing to first line, progression, maintenance, and later-line options — with source status and asset overlay attached to each node.</p></div><div className="flex flex-wrap gap-2">{GUIDELINE_MAPS.map((m) => <button key={m.id} onClick={() => changeDisease(m.id)} aria-pressed={disease === m.id} className={`rounded-xl border px-3 py-2 text-left transition ${disease === m.id ? "border-accent bg-accent/[0.10] text-accent" : "border-border bg-panel-2/70 text-text-dim hover:text-text"}`}><div className="text-xs font-semibold">{m.disease}</div><div className="text-[10px] text-text-faint">{m.setting}</div></button>)}</div></div></section><SourceFreshnessStrip data={sourceWatch} />{pathways.length > 0 ? <><SegmentSelector pathways={pathways} selectedId={selectedPath?.id ?? ""} onSelect={changeSegment} />{selectedPath && <PathwayBoard path={selectedPath} selectedId={selectedNodeId} onSelect={setSelectedNodeId} />}</> : <section className="rounded-3xl border border-border bg-panel p-5"><h3 className="text-lg font-semibold text-text">{map.disease} regimen-level pathway audit pending</h3><p className="mt-2 max-w-3xl text-sm leading-relaxed text-text-dim">{map.subtitle} This disease is intentionally not expanded to full line-of-therapy regimens until each node is audited against an official guideline source with visible citation locator.</p><div className="mt-4 rounded-xl border border-border bg-panel-2/50 p-3 text-xs leading-relaxed text-text-faint">Source frame: {map.sourceFrame}</div></section>}<section className="rounded-2xl border border-border bg-panel px-4 py-3 text-[11px] leading-relaxed text-text-faint"><span className="font-semibold uppercase tracking-wider text-text-dim">Guardrails:</span> official guideline sources only; regimen status displayed only when sourced; ASCO professional article records are linked as audit context when article text is not automatically accessible; no patient-level advice; no copied tables.</section></div>;
}
