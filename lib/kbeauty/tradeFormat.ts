/**
 * How the Exports tab writes a number. Client-safe and pure — one place, so a
 * tile, a grid cell and a tooltip never print the same value two ways.
 *
 * USD in mn/bn, because the board is read by a global audience and shading
 * alone says nothing about size: "$4.51bn", "$731mn", "$4.8mn", "$0.45mn".
 * (Example figures here and in the tests are made up.)
 */

/** "$4.51bn" · "$731mn" · "$48.2mn" · "$4.8mn" · "$0.45mn" · "$0". */
export function formatUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (a === 0) return "$0";
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}bn`;
  if (a >= 1e8) return `${sign}$${Math.round(a / 1e6)}mn`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}mn`;
  return `${sign}$${(a / 1e6).toFixed(2)}mn`;
}

/** "+12.3%" · "−4.0%" · "0.0%"; "—" when withheld. A true minus sign, so a
 *  column of changes aligns. */
export function formatPct(p: number | null | undefined, digits = 1): string {
  if (p == null || !Number.isFinite(p)) return "—";
  const x = p * 100;
  const s = Math.abs(x).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${x > 0 ? "+" : "−"}${s}%`;
}

/** Percentage-point change: "+1.4pp" · "−0.8pp". */
export function formatPp(pp: number | null | undefined, digits = 1): string {
  if (pp == null || !Number.isFinite(pp)) return "—";
  const s = Math.abs(pp).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}pp`;
  return `${pp > 0 ? "+" : "−"}${s}pp`;
}

/** Unit value: "$31.4/kg". */
export function formatPerKg(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `$${v.toFixed(1)}/kg`;
}

/**
 * Net weight: "71,873 t" · "48.2 t" · "640 kg". Tonnes, because a month of
 * cosmetics exports is tens of thousands of them and kilograms would be an
 * eleven-digit number nobody reads.
 */
export function formatTonnes(kg: number | null | undefined): string {
  if (kg == null || !Number.isFinite(kg)) return "—";
  const t = kg / 1000;
  if (Math.abs(t) >= 100) return `${Math.round(t).toLocaleString("en-US")} t`;
  if (Math.abs(t) >= 1) return `${t.toFixed(1)} t`;
  return `${Math.round(kg)} kg`;
}
