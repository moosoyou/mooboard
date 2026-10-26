import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * A panel that scrolls inside the board must also be the containing block for
 * its absolutely positioned descendants. Tailwind's `sr-only` is
 * `position: absolute`; with no positioned ancestor inside the scroller, those
 * labels are placed against the page instead, escape the scroller's overflow
 * clipping and stretch the document. Expanding a Companies driver card did
 * exactly that on 2026-10-02 — the page grew to 1,760px in a 900px viewport and
 * the whole window scrolled away from the board. The Universe rows hit the same
 * bug earlier (~12,500px at 375px).
 */
const COMPONENTS = path.resolve(__dirname, "../../../components/kbeauty");
const ROOTS: Record<string, string> = {
  "CompaniesPanel.tsx": "h-full overflow-y-auto",
  "CompanyHistoryView.tsx": "h-full overflow-y-auto",
  "OverviewPanel.tsx": "h-full overflow-y-auto",
  "ExportsPanel.tsx": "h-full flex-col overflow-y-auto",
  "ExportsLongRun.tsx": "h-full overflow-y-auto",
  "ImportSharePanel.tsx": "h-full overflow-y-auto",
  "ShelfHistoryPanel.tsx": "h-full flex-col overflow-y-auto",
  "ShelfTrackRecord.tsx": "h-full overflow-y-auto",
  "ReferenceDrawer.tsx": "flex-1 overflow-y-auto",
};

describe("K-beauty scroll roots contain their absolutely positioned labels", () => {
  for (const [file, marker] of Object.entries(ROOTS)) {
    it(`${file}: the scroll root is relative`, () => {
      const src = fs.readFileSync(path.join(COMPONENTS, file), "utf8");
      const classes = [...src.matchAll(/className="([^"]*)"/g)].map((m) => m[1]).filter((c) => c.includes(marker));
      expect(classes.length, `${file} has no scroll root matching "${marker}"`).toBeGreaterThan(0);
      for (const c of classes) expect(c.split(/\s+/), `${file}: "${c}"`).toContain("relative");
    });
  }
});
