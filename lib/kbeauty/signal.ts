import type { Expression } from "./types";

/**
 * The K-Beauty board's colour language, in one place.
 *
 * HUE IS MEANING, NEVER DECORATION. Four hues are allowed on this board and
 * each says exactly one thing (tokens and the measurements behind them live in
 * app/globals.css):
 *
 *   up / down   something moved — climbed, fell, entered or left a ladder
 *   tradable    you can buy it — a ticker, a listed owner, the buyable share of
 *               the shelf. Ownership CHIPS and RAILS run the whole ladder, down to
 *               a listing in preparation, drawn dashed and dimmed as its weakest
 *               step. MARKS that count exposure — presence bars, tenure ribbons,
 *               rank rings, the strip's blue line — show only what can be bought
 *               today (`isTradable`), so a watch item is never counted as a
 *               position.
 *   caution     don't lean on this — unverified, undisclosed, unread, not
 *               comparable
 *   (neutral)   everything else, including "nothing to buy"
 *
 * Interface state — the active filter, the selected row, a hovered link — is
 * NOT signal and keeps the app's own accent, so this board's chrome still
 * behaves like the other seven workspaces.
 *
 * Why this module exists. The ownership chip used to be defined four times, in
 * four panels, and the copies had drifted: two said "IPO", two "IPO PENDING".
 * Worse, in dark mode every accent resolved to grey, so "IPO pending" — a watch
 * item — and "parent not verified" — a refusal to guess — rendered as the SAME
 * grey chip. One definition makes that impossible to reintroduce, and the test
 * suite pins that no two states share a look.
 */

export interface Chip {
  /** Full label, where there is room. */
  label: string;
  /** Compact label for dense rows. */
  short: string;
  cls: string;
  /** What the state means — the chip's tooltip. */
  title: string;
}

/**
 * Ownership strength is ONE hue that weakens with exposure — filled, then
 * outlined, then dashed — rather than a hue per state. A hue per state was
 * measured and does not fit: every candidate for a second "tradable-ish" hue
 * collapsed into the blue for a colour-blind reader, and the warm ones sat on
 * top of the down-red. Fill → outline → dashed also reads as the ordered ladder
 * it is, which separate hues would not.
 */
export const EXPRESSION_CHIP: Record<Expression, Chip> = {
  direct: {
    label: "DIRECT",
    short: "DIRECT",
    cls: "border-tradable-mark bg-tradable-tint text-tradable",
    title: "Listed and consolidated — this brand's revenue lands in the ticker's reported results.",
  },
  diluted: {
    label: "DILUTED",
    short: "DILUTED",
    cls: "border-tradable-mark text-tradable",
    title: "Listed, but minority or equity-method — the read-through is real but attenuated.",
  },
  ipo_pending: {
    label: "IPO PENDING",
    short: "IPO",
    cls: "border-dashed border-tradable-mark text-tradable",
    title: "Private today, with a listing in preparation — a watch item, not yet a position.",
  },
  none_private: {
    label: "PRIVATE",
    short: "PRIVATE",
    cls: "border-border text-text-faint",
    title: "Privately held — nothing to buy. Any ODM or distributor link is a read-through, not ownership.",
  },
  unresolved: {
    label: "NOT VERIFIED",
    short: "?",
    cls: "border-caution-mark bg-caution-tint text-caution",
    title: "The corporate parent is not established. Deliberately not guessed — excluded from every roll-up.",
  },
};

/**
 * Is a brand's owner ESTABLISHED? An attribution that is not verified is not a
 * fact, so a brand whose parent is not established (or not in the map) shows
 * its name and its SKUs only — no owner, no ?/NOT VERIFIED chip, no ticker, no
 * rail, no lane, no row of its own. The Reference lists such brands.
 */
export function ownerEstablished(r: { expression: Expression } | null | undefined): r is { expression: Exclude<Expression, "unresolved"> } {
  return !!r && r.expression !== "unresolved";
}

/** Can this brand be bought, in any form, today? Direct and diluted only — an
 *  IPO in preparation is a watch item, not an exposure. */
export function isTradable(e: Expression | null | undefined): boolean {
  return e === "direct" || e === "diluted";
}

/**
 * Colour for a MARK that belongs to one owner — a presence bar, a tenure ribbon
 * cell. Blue where the owner can be bought, neutral where it cannot, so the
 * tradable exposure stands out on its own in a table that mixes both.
 *
 * Complete class strings rather than assembled ones: Tailwind only generates a
 * class it can find written out in the source.
 */
export const MARK_TONE = {
  tradable: {
    // `fill` is drawn at partial opacity (the tenure ribbon's rank bands), so it
    // takes the STRONG shade — the text shade, lighter than the mark on dark and
    // darker on light. At the mark shade the 51–100 band fell to ~1.3:1 on the
    // dark panel, barely distinguishable from an empty "read, absent" cell.
    fill: "fill-tradable",
    /** The legend swatch for `fill` — must be the same shade as the cells. */
    swatch: "bg-tradable",
    stroke: "stroke-tradable-mark",
    bg: "bg-tradable-mark",
    border: "border-tradable-mark",
  },
  neutral: {
    fill: "fill-text",
    swatch: "bg-text",
    stroke: "stroke-text-dim",
    bg: "bg-text-dim",
    border: "border-text-dim",
  },
} as const;

export function markTone(e: Expression | null | undefined) {
  return isTradable(e) ? MARK_TONE.tradable : MARK_TONE.neutral;
}

/**
 * The 3px rail down the left edge of a row or cell that belongs to one owner.
 *
 * The Silicon2 matrix used to hash each company onto one of eight hues. With
 * roughly fifteen companies on eight hues, unrelated companies shared a colour,
 * so the rail could not actually trace anyone — and the palette included blue,
 * amber, green and red, each of which now means something specific on this
 * board. The rail now says the one thing a reader scanning the matrix most
 * wants to know: can I buy this?
 */
export function railShadow(e: Expression | null | undefined): string {
  const colour =
    e === "direct" || e === "diluted"
      ? "var(--tradable-mark)"
      : e === "ipo_pending"
        ? "color-mix(in srgb, var(--tradable-mark) 45%, transparent)"
        : "var(--border)";
  return `inset 3px 0 0 0 ${colour}`;
}

/** A situational warning — something about THIS read is not trustworthy. */
export const CAUTION_TEXT = "text-caution";

/**
 * Below this share of days read, a market's day count is shown as a caution.
 * Germany and France lost roughly a third of their days to a page-two failure
 * before the per-page retry landed; at that coverage a trend line is mostly
 * gaps, and the reader should see so before reading the line.
 */
export const READ_COVERAGE_WARN = 0.8;

/**
 * Movement — the green/red job — for the Exports tab, where a signed change is
 * the reading itself rather than a rank arrow.
 *
 * Three states, never two: inside ±1% a change is FLAT and grey (the fold's
 * FLAT_YOY — a rate that small is within what one customs re-release can move
 * a line, so it is not a movement), so a +0.3% month cannot light a grid cell
 * green. The grid cell's background carries the direction (`tint`), so its
 * numbers stay in the text colours; a lone change in a tile or a readout
 * wears `text`; a bar in the YoY strip, `fill`, and its legend key, `swatch`
 * (the same shade).
 *
 * Complete class strings, not assembled ones — Tailwind only generates a class
 * it can find written out in the source.
 */
export type MovementKey = "up" | "down" | "flat";

export const MOVEMENT_TONE: Record<MovementKey, { text: string; tint: string; fill: string; swatch: string; label: string }> = {
  up: { text: "text-up", tint: "bg-up-mark/[0.14]", fill: "fill-up-mark", swatch: "bg-up-mark", label: "up" },
  down: { text: "text-down", tint: "bg-down-mark/[0.14]", fill: "fill-down-mark", swatch: "bg-down-mark", label: "down" },
  flat: { text: "text-text-dim", tint: "bg-text/[0.07]", fill: "fill-faint-mark", swatch: "bg-faint-mark", label: "flat, within ±1%" },
};

/** The text shade for a change, neutral when there is none to show. */
export function movementText(m: MovementKey | null | undefined): string {
  return m ? MOVEMENT_TONE[m].text : "text-text-faint";
}

/**
 * Hatching for a period that was NOT READ in full — the caution hue, because
 * the one thing a reader must not do is take the gap for a fall. The CSS form,
 * for legend keys on the shelf and export tabs (the charts draw the same
 * stripe as an SVG pattern), so "not read" is keyed the same everywhere.
 */
export const UNREAD_HATCH = "repeating-linear-gradient(45deg, var(--caution-mark) 0 1px, transparent 1px 4px)";

/**
 * A ticker you can buy outright — the equity index's member chips. The same
 * look as the DIRECT ownership state, deliberately: a listed company's own
 * ticker IS direct exposure to it, so the two must never drift apart.
 */
export const TICKER_CHIP = EXPRESSION_CHIP.direct.cls;

/**
 * Movement text for a return: green up, red down, neutral when flat or
 * unknown. Anything that rounds to 0.0% at one decimal is flat — a "+0.0%" in
 * green claims a move the reader cannot see.
 */
export function moveText(v: number | null | undefined, flat = 0.0005): string {
  if (v == null || !Number.isFinite(v) || Math.abs(v) < flat) return "text-text-dim";
  return v > 0 ? "text-up" : "text-down";
}
