import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { clickSelectsRow, ROW_NOTE } from "../rowSelect";

/**
 * A minimal element: its own attributes and a parent, with `closest` walking
 * up the way the DOM's does — enough to stand in for a click target.
 */
type FakeEl = { attrs: Record<string, string>; parent?: FakeEl; closest(sel: string): FakeEl | null };
function el(attrs: Record<string, string> = {}, parent?: FakeEl): FakeEl {
  return {
    attrs,
    parent,
    closest(sel) {
      const name = sel.match(/^\[([^\]=]+)\]$/)?.[1];
      if (!name) throw new Error(`unsupported selector ${sel}`);
      for (let n: FakeEl | undefined = this; n; n = n.parent) if (name in n.attrs) return n;
      return null;
    },
  };
}

const collapsed = { isCollapsed: true };
const dragged = { isCollapsed: false };

// The shape of a listed owner's header row in the Universe panel.
const row = el();
const name = el({}, row);
const revenueNote = el({ ...ROW_NOTE }, row);
const revenueText = el({}, revenueNote);
const parentLine = el({}, row);
const parentNote = el({ ...ROW_NOTE }, parentLine);

describe("clickSelectsRow — what a click on a Universe owner row means", () => {
  it("opens the ticker from the row's own text", () => {
    expect(clickSelectsRow(name, collapsed)).toBe(true);
    expect(clickSelectsRow(row, collapsed)).toBe(true);
    // The line a note hangs off is still part of the row's target.
    expect(clickSelectsRow(parentLine, collapsed)).toBe(true);
  });

  /**
   * On the dev server a click on Amorepacific Corp's opened parent note went
   * /kbeauty → /equity/090430.KS, and Back returned to the default tab.
   */
  it("does not leave the board for a tap on a note's text", () => {
    expect(clickSelectsRow(parentNote, collapsed)).toBe(false);
    expect(clickSelectsRow(revenueNote, collapsed)).toBe(false);
    // Nested inside the note, not only the note element itself.
    expect(clickSelectsRow(revenueText, collapsed)).toBe(false);
  });

  /**
   * A drag that starts in a note and overshoots fires `click` on the common
   * ancestor — the row — so the note marker alone cannot catch it.
   */
  it("does not leave the board when the click ends a drag-select", () => {
    expect(clickSelectsRow(row, dragged)).toBe(false);
    expect(clickSelectsRow(name, dragged)).toBe(false);
  });

  it("degrades to the target check with no selection API or a target without closest", () => {
    expect(clickSelectsRow(name, null)).toBe(true);
    expect(clickSelectsRow(parentNote, null)).toBe(false);
    expect(clickSelectsRow({}, collapsed)).toBe(true);
    expect(clickSelectsRow(null, collapsed)).toBe(true);
  });
});

/**
 * The helper only protects the notes it is wired to. The panel has no DOM test
 * harness (the suite runs in node), so these guard the wiring in the source.
 */
describe("the Universe panel's row click", () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, "../../../components/kbeauty/KBeautyUniversePanel.tsx"),
    "utf8",
  );

  it("goes through clickSelectsRow before selecting a ticker", () => {
    expect(src).toMatch(/import \{ clickSelectsRow, ROW_NOTE \} from "@\/lib\/kbeauty\/rowSelect"/);
    expect(src).toMatch(/if \(clickSelectsRow\(e\.target as Element, window\.getSelection\(\)\)\) onSelect\(/);
    // No other path to onSelect from a row.
    expect(src.match(/onSelect\(company\.ticker!\)/g)).toHaveLength(1);
  });

  it("marks both note bodies — the revenue note and the parent / read-through note", () => {
    const marked = src.match(/\{\.\.\.ROW_NOTE\}/g) ?? [];
    expect(marked).toHaveLength(2);
    // On the elements that hold the text, not only near them.
    expect(src).toMatch(/<div \{\.\.\.ROW_NOTE\} className="mt-0\.5">\s*<p\s+ref=\{ref\}/);
    expect(src).toMatch(/<p\s+\{\.\.\.ROW_NOTE\}\s+id=\{id\}\s+hidden=\{!open\}/);
  });
});
