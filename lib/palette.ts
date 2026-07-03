/**
 * Categorical allocation / composition palette — distinct hues that deliberately
 * avoid the up/down red & green used for P&L, so a weight is never mistaken for a
 * gain/loss. Shared by the Portfolio allocation bar, the Portfolio composition
 * view, and the Home sector-mix so colors read identically across surfaces.
 */
export const CATEGORICAL_COLORS = [
  "#5b8def", "#9b6dde", "#3fb6c0", "#e0a23c", "#7e8aa0",
  "#c77dba", "#4f9d8f", "#d98050", "#6f74c9", "#8aa44a",
];

/** Residual / Unclassified bucket color (de-emphasized grey-blue — light enough
 * to stay visible against the pure-black base). */
export const RESIDUAL_COLOR = "#565c68";
