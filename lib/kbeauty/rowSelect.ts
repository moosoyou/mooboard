/**
 * Whether a click on a Universe owner row means "open this owner's ticker".
 *
 * A listed owner's whole header row selects its ticker, and the row also holds
 * the notes the panel exists to let people READ — the revenue note and the
 * parent / read-through footnotes, which carry share bases, control dates and
 * filing numbers. A tap on that text, or a drag to copy a BRN out of it, is
 * reading, not navigation. It used to bubble to the row and leave the board
 * (/kbeauty → /equity/090430.KS from Amorepacific Corp's parent note), and Back
 * returned to the default tab, so the reader lost their place in a 68-row list.
 *
 * Two cases, because stopping propagation on the note alone is not enough: a
 * drag that starts in a note and ends outside it fires `click` on the common
 * ancestor — the row itself.
 */

/** Spread onto any element inside a row whose clicks are for reading. */
export const ROW_NOTE = { "data-row-note": "" } as const;
const ROW_NOTE_SELECTOR = `[${Object.keys(ROW_NOTE)[0]}]`;

/** The slice of a DOM click target this needs; text nodes and SVG included. */
type ClickTarget = { closest?: (selector: string) => unknown } | null;
/** The slice of `window.getSelection()` this needs. */
type SelectionLike = { isCollapsed: boolean } | null;

export function clickSelectsRow(target: ClickTarget, selection: SelectionLike): boolean {
  // A click that ends a drag-select: the reader was copying text.
  if (selection && !selection.isCollapsed) return false;
  // A tap on a note's text (or anything inside it).
  if (typeof target?.closest === "function" && target.closest(ROW_NOTE_SELECTOR)) return false;
  return true;
}
