import {
  MATRIX_PHASES,
  PHASE_RANK,
  type PipelineAsset,
  type PipelineData,
  type PipelinePhase,
  type PipelineProgram,
} from "@/lib/biopharma/pipelineStats";
import type { TherapeuticArea } from "@/lib/biopharma/therapeuticArea";
import type { MoaResult } from "@/lib/biopharma/moaFormat";
import { MoaSnapshotNote } from "./MoaSnapshotNote";

const AREA_COLOR: Record<TherapeuticArea, string> = {
  Oncology: "#ec4899",
  Autoimmune: "#a3e635", // lime — kept out of the green/teal/cyan band for clear contrast
  Immunology: "#3fce8f",
  Metabolic: "#f0b90b",
  Neuroscience: "#a855f7",
  Cardiovascular: "#f0555f",
  Infectious: "#4c9aff",
  Ophthalmology: "#06b6d4",
  "Rare / Genetic": "#f97316",
  Other: "#8b98a8",
};

type DevAsset = PipelineAsset & { devPrograms: PipelineProgram[] };

const devTopRank = (a: DevAsset) => Math.max(...a.devPrograms.map((p) => PHASE_RANK[p.phase]));

function Chip({ program, onOpenTrial }: { program: PipelineProgram; onOpenTrial?: (p: PipelineProgram) => void }) {
  const color = AREA_COLOR[program.area];
  const nct = program.trials[0]?.nctId;
  const count = program.trials.length;
  const label = `${program.indication}${count > 1 ? ` (${count})` : ""}`;
  const style = { color, background: `${color}1f`, border: `0.5px solid ${color}55` };
  const cls = "inline-block rounded-full px-2 py-0.5 text-data leading-tight";
  const title = `${program.indication} · ${program.phase} · ${count} trial${count > 1 ? "s" : ""}`;
  // In-app: open the Mooboard trial drawer (stay in the dashboard). SSR pages
  // (no onOpenTrial) keep a crawlable external link.
  if (onOpenTrial) {
    return (
      <button type="button" onClick={() => onOpenTrial(program)} title={`${title} — view trial detail`} className={`${cls} text-left hover:brightness-125`} style={style}>
        {label}
      </button>
    );
  }
  return nct ? (
    <a
      href={`https://clinicaltrials.gov/study/${nct}`}
      target="_blank"
      rel="nofollow noopener noreferrer"
      title={title}
      className={`${cls} hover:brightness-125`}
      style={style}
    >
      {label}
    </a>
  ) : (
    <span className={cls} style={style}>
      {label}
    </span>
  );
}

function PhaseCell({
  programs,
  phase,
  onOpenTrial,
}: {
  programs: PipelineProgram[];
  phase: PipelinePhase;
  onOpenTrial?: (p: PipelineProgram) => void;
}) {
  const items = programs.filter((p) => p.phase === phase);
  if (items.length === 0) return <div className="hidden sm:block" />;
  return (
    <div className="flex flex-col gap-1 py-1 sm:px-1">
      <span className="text-micro font-semibold uppercase tracking-wider text-text-faint sm:hidden">{phase}</span>
      <div className="flex flex-wrap gap-1">
        {items.map((p) => (
          <Chip key={`${p.indication}-${p.phase}`} program={p} onOpenTrial={onOpenTrial} />
        ))}
      </div>
    </div>
  );
}

/** The molecular-target line under an asset. ChEMBL-verified targets render
 * plainly; disclosure-tier targets get a dotted underline + a linked "disclosed"
 * marker carrying the source citation, so the two tiers are never conflated. */
function TargetLabel({ moa }: { moa: MoaResult | null }) {
  if (!moa) return null;
  if (moa.source === "chembl") return <span className="text-text-dim"> · {moa.label}</span>;
  return (
    <span className="text-text-dim">
      {" · "}
      <span
        className="border-b border-dotted border-text-faint"
        title={moa.citation ? `Disclosed target (not yet in ChEMBL): "${moa.citation.quote}"` : undefined}
      >
        {moa.label}
      </span>
      {moa.citation && (
        <a
          href={moa.citation.url}
          target="_blank"
          rel="nofollow noopener noreferrer"
          className="ml-0.5 align-super text-micro uppercase tracking-wider text-accent-2 hover:underline"
          title="View source disclosure"
        >
          disclosed↗
        </a>
      )}
    </span>
  );
}

/**
 * Server-safe (pure) clinical-pipeline matrix: assets as rows, Phase 1/2/3 as
 * columns, indication chips colored by therapeutic area and linking to the
 * trial. Desktop = aligned grid; mobile = stacked per-asset cards with phase
 * labels. `maxAssets` caps the rows (in-app dense view); omit to show all (SSR).
 */
export function PipelineMatrix({
  data,
  maxAssets,
  stickyLegend = false,
  onOpenTrial,
}: {
  data: PipelineData;
  maxAssets?: number;
  /** Pin the therapeutic-area legend to the top while scrolling (in-app deep
   * pipelines). SSR pages read top-down, so they leave it inline. */
  stickyLegend?: boolean;
  /** In-app: open the Mooboard trial drawer instead of an external link. When
   * omitted (SSR pages), chips stay crawlable ClinicalTrials.gov links. */
  onOpenTrial?: (program: PipelineProgram) => void;
}) {
  const devAssets: DevAsset[] = data.assets
    .map((a) => {
      const devPrograms = a.programs.filter((p) => MATRIX_PHASES.includes(p.phase));
      return { ...a, devPrograms };
    })
    .filter((a) => a.devPrograms.length > 0)
    .sort(
      (x, y) =>
        devTopRank(y) - devTopRank(x) || y.devPrograms.length - x.devPrograms.length || x.asset.localeCompare(y.asset),
    );

  const shown = maxAssets ? devAssets.slice(0, maxAssets) : devAssets;
  const hidden = devAssets.length - shown.length;
  const ph4 = data.phaseCounts["Phase 4"];

  // Only the areas actually present in this pipeline, in canonical order — so
  // the legend stays a quick key, not an exhaustive taxonomy.
  const presentAreas = (Object.keys(AREA_COLOR) as TherapeuticArea[]).filter((area) =>
    shown.some((a) => a.devPrograms.some((p) => p.area === area)),
  );

  // Resolve each asset's target once; flag if any came from the disclosure tier
  // (so the footnote only appears when relevant).
  // Targets are resolved server-side and attached to each asset (global scope).
  const hasDisclosed = shown.some((a) => a.target?.source === "disclosure");

  // In the in-app dense view (stickyLegend), each asset's header pins on mobile
  // beneath the legend bar, so the asset name/target stays visible while
  // scrolling its (possibly long) indication list. SSR pages read top-down →
  // plain stacked header.
  const assetHeadClass =
    "flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:flex-col sm:items-start" +
    (stickyLegend
      ? " sticky top-8 z-10 -mx-3 border-b border-border/40 bg-panel px-3 py-1.5 sm:static sm:top-auto sm:z-auto sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0"
      : "");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-data text-text-faint">
        <span><span className="num text-text-dim">{data.assetCount}</span> assets</span>
        <span><span className="num text-text-dim">{data.programCount}</span> programs</span>
        <span>Ph1 <span className="num text-text-dim">{data.phaseCounts["Phase 1"]}</span></span>
        <span>Ph2 <span className="num text-text-dim">{data.phaseCounts["Phase 2"]}</span></span>
        <span>Ph3 <span className="num text-text-dim">{data.phaseCounts["Phase 3"]}</span></span>
        {ph4 > 0 && <span className="text-text-faint">· {ph4} post-marketing (Ph4)</span>}
        {/* The reader hit its page/time cap: this matrix is built from part of
            the registry. Say so rather than pass it off as the whole pipeline. */}
        {data.coverage?.truncated && (
          <span className="text-caution">
            Partial — read <span className="num">{data.coverage.read}</span>
            {data.coverage.total != null && (
              <>
                {" "}of <span className="num">{data.coverage.total}</span>
              </>
            )}{" "}
            active trials
          </span>
        )}
      </div>

      <div className="rounded-lg border border-border">
        {/* Pinned header: therapeutic-area legend + column labels. overflow-hidden
            lives here (not on the box) so the corners clip while position:sticky
            still resolves to the scroll container. */}
        <div
          className={`overflow-hidden rounded-t-lg ${stickyLegend ? "sticky top-0 z-20 bg-panel shadow-sm" : ""}`}
        >
          {presentAreas.length > 0 && (
            // Mobile: a single fixed-height row (h-8, horizontally scrollable) so
            // per-asset headers can pin at a known offset beneath it. Desktop: wraps.
            <div className="flex h-8 items-center gap-x-3 overflow-x-auto whitespace-nowrap border-b border-border bg-panel-2/60 px-3 text-label sm:h-auto sm:flex-wrap sm:gap-y-1 sm:overflow-visible sm:whitespace-normal sm:py-1.5">
              <span className="shrink-0 uppercase tracking-wider text-text-faint">Areas</span>
              {presentAreas.map((area) => (
                <span key={area} className="flex shrink-0 items-center gap-1 text-text-dim">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: AREA_COLOR[area] }} />
                  {area}
                </span>
              ))}
            </div>
          )}
          {/* Desktop column headers */}
          <div className="hidden grid-cols-[170px_1fr_1fr_1fr] gap-2 border-b border-border bg-panel-2/50 px-3 py-2 text-meta font-semibold uppercase tracking-wider text-text-faint sm:grid">
            <span>Asset</span>
            <span>Phase 1</span>
            <span>Phase 2</span>
            <span>Phase 3</span>
          </div>
        </div>
        {shown.map((a) => (
          <div
            key={a.assetKey}
            className="grid grid-cols-1 gap-x-2 border-b border-border/50 px-3 py-2 last:border-b-0 sm:grid-cols-[170px_1fr_1fr_1fr] sm:items-start"
          >
            <div className={assetHeadClass}>
              <span className="text-sm font-semibold leading-tight text-text">{a.asset}</span>
              <span className="flex items-center gap-1 text-label text-text-faint">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: AREA_COLOR[a.area] }} />
                {a.area}
                <TargetLabel moa={a.target ?? null} />
              </span>
            </div>
            <PhaseCell programs={a.devPrograms} phase="Phase 1" onOpenTrial={onOpenTrial} />
            <PhaseCell programs={a.devPrograms} phase="Phase 2" onOpenTrial={onOpenTrial} />
            <PhaseCell programs={a.devPrograms} phase="Phase 3" onOpenTrial={onOpenTrial} />
          </div>
        ))}
      </div>

      {hidden > 0 && (
        <p className="text-data text-text-faint">
          + {hidden} more asset{hidden === 1 ? "" : "s"} in development not shown here.
        </p>
      )}
      <p className="text-label leading-snug text-text-faint">
        Active registered Phase 1–3 trials from ClinicalTrials.gov — not the company&apos;s official IR pipeline (no
        preclinical or undisclosed assets). Grouped by trial intervention name; therapeutic area is auto-categorized.
        Each indication links to its trial. Molecular targets sourced from ChEMBL (EMBL-EBI).
      </p>
      <MoaSnapshotNote />

      {hasDisclosed && (
        <p className="text-label leading-snug text-text-faint">
          <span className="border-b border-dotted border-text-faint">Dotted</span> targets marked{" "}
          <span className="uppercase tracking-wider text-accent-2">disclosed↗</span> aren&apos;t yet in ChEMBL — they&apos;re
          taken from a company/regulatory disclosure; click the marker for the source.
        </p>
      )}
    </div>
  );
}
