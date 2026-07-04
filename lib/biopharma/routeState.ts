import type { CapitalFlowWindow } from "./capitalFlowTypes";
import type { EventType } from "./types";

export type BiopharmaFilter = "all" | EventType | "capital-flow" | "pipeline" | "guidelines" | "universe";

export const BIOPHARMA_FILTERS: { id: BiopharmaFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "universe", label: "Universe" },
  { id: "catalyst", label: "Catalyst" },
  { id: "pipeline", label: "Pipeline" },
  { id: "clinical", label: "Clinical" },
  { id: "regulatory", label: "Regulatory" },
  { id: "commercial", label: "Commercial" },
  { id: "deal", label: "Deal" },
  { id: "capital-flow", label: "Capital Flow" },
  { id: "guidelines", label: "Guidelines" },
];

const FILTER_IDS = new Set<string>(BIOPHARMA_FILTERS.map((f) => f.id));
const WINDOW_IDS = new Set<string>(["30d", "90d", "6m", "ytd", "1y", "all"]);

function safeDecodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Canonical URL path for a biopharma subtab. */
export function pathForBiopharmaTab(tab: BiopharmaFilter): string {
  if (tab === "all") return "/biopharma";
  if (tab === "pipeline") return "/biopharma/pipeline";
  if (tab === "capital-flow") return "/biopharma/capital-flow";
  if (tab === "guidelines") return "/biopharma/guidelines";
  return `/biopharma/${tab}`;
}

/** Parse the shareable biopharma route into board sub-state. */
export function parseBiopharmaRoute(pathname: string): { filter: BiopharmaFilter; pipelineSymbol?: string; window?: CapitalFlowWindow } {
  const seg = pathname.split("/").filter(Boolean); // ["biopharma", a?, b?]
  if (seg[0] !== "biopharma") return { filter: "all" };
  const a = seg[1];
  const b = seg[2];
  if (!a) return { filter: "all" };
  if (a === "pipeline") return { filter: "pipeline", pipelineSymbol: b ? safeDecodeSegment(b).toUpperCase() : undefined };
  if (a === "capital-flow") return { filter: "capital-flow", window: b && WINDOW_IDS.has(b) ? (b as CapitalFlowWindow) : undefined };
  if (FILTER_IDS.has(a)) return { filter: a as BiopharmaFilter };
  return { filter: "all" };
}
