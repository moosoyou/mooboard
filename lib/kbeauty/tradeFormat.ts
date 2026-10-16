/**
 * How the Exports tab writes a number. Client-safe and pure — one place, so a
 * tile, a grid cell and a tooltip never print the same value two ways.
 *
 * USD in mn/bn, because the board is read by a global audience and shading
 * alone says nothing about size: "$4.51bn", "$731mn", "$4.8mn", "$0.45mn".
 * (Example figures here and in the tests are made up.)
 */

/**
 * "$4.51bn" · "$731mn" · "$48.2mn" · "$4.8mn" · "$0.45mn" · "<$0.01mn" · "$0".
 *
 * The unit is chosen on the value AS IT WILL PRINT, not the raw value: picked
 * on the raw value, $999.6mn rounded up to "$1000mn", $99.96mn to "$100.0mn",
 * and $4k printed "$0.00mn" — a zero for something that shipped. So each band
 * starts where the band below would round up into it, and a positive value
 * too small for two decimals says so rather than printing a zero.
 */
export function formatUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (a === 0) return "$0";
  const mn = a / 1e6;
  if (mn >= 999.5) return `${sign}$${(a / 1e9).toFixed(2)}bn`;
  if (mn >= 99.95) return `${sign}$${Math.round(mn)}mn`;
  if (mn >= 0.995) return `${sign}$${mn.toFixed(1)}mn`;
  if (mn < 0.005) return `${sign}<$0.01mn`;
  return `${sign}$${mn.toFixed(2)}mn`;
}

/**
 * "$1,311.4mn" · "−$15.7mn" · "+$0.6mn" — FIXED millions, never switching to
 * bn. A revision readout prints a first figure and the change beside it, and
 * formatUsd's bands would print a −1.2% revision of World as "$1.31bn →
 * $1.30bn", which reads as −0.8%. One decimal; a figure under $0.1mn (only a
 * change can be one) gets two, and under $0.005mn says "<$0.01mn" rather
 * than printing a zero for a change that happened. `signed` adds "+" to a
 * positive figure; a negative one always carries a true minus.
 */
export function formatMnFixed(v: number, signed = false): string {
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : signed && v > 0 ? "+" : "";
  if (a === 0) return "$0.0mn";
  const mn = a / 1e6;
  if (mn < 0.005) return `${sign}<$0.01mn`;
  const body = mn >= 0.095 ? mn.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : mn.toFixed(2);
  return `${sign}$${body}mn`;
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

/** A change already in percent (a quote's changePct: 1.23 is +1.23%): "+1.23%" · "−0.45%" · "0.00%", with formatPct's true minus. */
export function formatPctUnits(pct: number, digits = 2): string {
  const s = Math.abs(pct).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${pct > 0 ? "+" : "−"}${s}%`;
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
 * eleven-digit number nobody reads. The unit is chosen on the value as it
 * ROUNDS, as formatUsd's is: 99.96 t prints "100 t", never "100.0 t" beside
 * its neighbours' "109 t", and 999.6 kg prints "1.0 t", never "1000 kg".
 */
export function formatTonnes(kg: number | null | undefined): string {
  if (kg == null || !Number.isFinite(kg)) return "—";
  const t = kg / 1000;
  if (Math.abs(t) >= 99.95) return `${Math.round(t).toLocaleString("en-US")} t`;
  if (Math.abs(kg) >= 999.5) return `${t.toFixed(1)} t`;
  return `${Math.round(kg)} kg`;
}
