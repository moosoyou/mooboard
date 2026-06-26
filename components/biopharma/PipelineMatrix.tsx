import {
  MATRIX_PHASES,
  PHASE_RANK,
  type PipelineAsset,
  type PipelineData,
  type PipelinePhase,
  type PipelineProgram,
} from "@/lib/biopharma/pipelineStats";
import { therapeuticArea, type TherapeuticArea } from "@/lib/biopharma/therapeuticArea";

const AREA_COLOR: Record<TherapeuticArea, string> = {
  Oncology: "#ec4899",
  Immunology: "#16c784",
  Metabolic: "#f0b90b",
  Neuroscience: "#a855f7",
  Cardiovascular: "#ea3943",
  Infectious: "#4c9aff",
  Ophthalmology: "#06b6d4",
  "Rare / Genetic": "#f97316",
  Other: "#8b98a8",
};

type DevAsset = PipelineAsset & { devPrograms: PipelineProgram[]; area: TherapeuticArea };

function dominantArea(programs: PipelineProgram[]): TherapeuticArea {
  const counts = new Map<TherapeuticArea, number>();
  for (const p of programs) {
    const a = therapeuticArea(p.indication);
    counts.set(a, (counts.get(a) ?? 0) + 1);
  }
  let best: TherapeuticArea = "Other";
  let n = -1;
  for (const [a, c] of counts) if (c > n) ((best = a), (n = c));
  return best;
}

const devTopRank = (a: DevAsset) => Math.max(...a.devPrograms.map((p) => PHASE_RANK[p.phase]));

function Chip({ program }: { program: PipelineProgram }) {
  const color = AREA_COLOR[therapeuticArea(program.indication)];
  const nct = program.trials[0]?.nctId;
  const count = program.trials.length;
  const label = `${program.indication}${count > 1 ? ` (${count})` : ""}`;
  const style = { color, background: `${color}1f`, border: `0.5px solid ${color}55` };
  const cls = "inline-block rounded-full px-2 py-0.5 text-[11px] leading-tight";
  return nct ? (
    <a
      href={`https://clinicaltrials.gov/study/${nct}`}
      target="_blank"
      rel="nofollow noopener noreferrer"
      title={`${program.indication} · ${program.phase} · ${count} trial${count > 1 ? "s" : ""}`}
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

function PhaseCell({ programs, phase }: { programs: PipelineProgram[]; phase: PipelinePhase }) {
  const items = programs.filter((p) => p.phase === phase);
  if (items.length === 0) return <div className="hidden sm:block" />;
  return (
    <div className="flex flex-col gap-1 py-1 sm:px-1">
      <span className="text-[8px] font-semibold uppercase tracking-wider text-text-faint sm:hidden">{phase}</span>
      <div className="flex flex-wrap gap-1">
        {items.map((p) => (
          <Chip key={`${p.indication}-${p.phase}`} program={p} />
        ))}
      </div>
    </div>
  );
}

/**
 * Server-safe (pure) clinical-pipeline matrix: assets as rows, Phase 1/2/3 as
 * columns, indication chips colored by therapeutic area and linking to the
 * trial. Desktop = aligned grid; mobile = stacked per-asset cards with phase
 * labels. `maxAssets` caps the rows (in-app dense view); omit to show all (SSR).
 */
export function PipelineMatrix({ data, maxAssets }: { data: PipelineData; maxAssets?: number }) {
  const devAssets: DevAsset[] = data.assets
    .map((a) => {
      const devPrograms = a.programs.filter((p) => MATRIX_PHASES.includes(p.phase));
      return { ...a, devPrograms, area: dominantArea(devPrograms) };
    })
    .filter((a) => a.devPrograms.length > 0)
    .sort(
      (x, y) =>
        devTopRank(y) - devTopRank(x) || y.devPrograms.length - x.devPrograms.length || x.asset.localeCompare(y.asset),
    );

  const shown = maxAssets ? devAssets.slice(0, maxAssets) : devAssets;
  const hidden = devAssets.length - shown.length;
  const ph4 = data.phaseCounts["Phase 4"];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-faint">
        <span><span className="num text-text-dim">{data.assetCount}</span> assets</span>
        <span><span className="num text-text-dim">{data.programCount}</span> programs</span>
        <span>Ph1 <span className="num text-text-dim">{data.phaseCounts["Phase 1"]}</span></span>
        <span>Ph2 <span className="num text-text-dim">{data.phaseCounts["Phase 2"]}</span></span>
        <span>Ph3 <span className="num text-text-dim">{data.phaseCounts["Phase 3"]}</span></span>
        {ph4 > 0 && <span className="text-text-faint">· {ph4} post-marketing (Ph4)</span>}
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        {/* Desktop column headers */}
        <div className="hidden grid-cols-[170px_1fr_1fr_1fr] gap-2 border-b border-border bg-panel-2/50 px-3 py-2 text-[9px] font-semibold uppercase tracking-wider text-text-faint sm:grid">
          <span>Asset</span>
          <span>Phase 1</span>
          <span>Phase 2</span>
          <span>Phase 3</span>
        </div>
        {shown.map((a) => (
          <div
            key={a.assetKey}
            className="grid grid-cols-1 gap-x-2 border-b border-border/50 px-3 py-2 last:border-b-0 sm:grid-cols-[170px_1fr_1fr_1fr] sm:items-start"
          >
            <div className="flex items-center gap-2 sm:flex-col sm:items-start sm:gap-0.5">
              <span className="text-[13px] font-semibold leading-tight text-text">{a.asset}</span>
              <span className="flex items-center gap-1 text-[10px] text-text-faint">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: AREA_COLOR[a.area] }} />
                {a.area}
              </span>
            </div>
            <PhaseCell programs={a.devPrograms} phase="Phase 1" />
            <PhaseCell programs={a.devPrograms} phase="Phase 2" />
            <PhaseCell programs={a.devPrograms} phase="Phase 3" />
          </div>
        ))}
      </div>

      {hidden > 0 && (
        <p className="text-[11px] text-text-faint">
          + {hidden} more asset{hidden === 1 ? "" : "s"} in development not shown here.
        </p>
      )}
      <p className="text-[10px] leading-snug text-text-faint">
        Active registered Phase 1–3 trials from ClinicalTrials.gov — not the company&apos;s official IR pipeline (no
        preclinical or undisclosed assets). Grouped by trial intervention name; therapeutic area is auto-categorized.
        Each indication links to its trial.
      </p>
    </div>
  );
}
