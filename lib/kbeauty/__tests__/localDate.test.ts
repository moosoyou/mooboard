import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { todayIso } from "../localDate";

const COMPONENTS = path.resolve(__dirname, "../../../components/kbeauty");
const src = (f: string) => fs.readFileSync(path.join(COMPONENTS, f), "utf8");

describe("todayIso", () => {
  it("is the local calendar date, zero-padded", () => {
    // Local-time constructor: whatever zone the suite runs in, this is 9 Feb.
    // Off UTC these two also rule out a toISOString() version: 00:05 is still
    // the previous UTC day east of Greenwich (Seoul, where this suite normally
    // runs), and 23:59 is already the next one west of it. Under TZ=UTC the two
    // cannot differ, so there this only checks the formatting.
    expect(todayIso(new Date(2026, 1, 9, 0, 5))).toBe("2026-02-09");
    expect(todayIso(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });
});

/**
 * The Silicon2 billboard resolved ownership at a dead ternary pinned to
 * 2026-07-25 while the Universe panel used the live date, so the two tabs
 * could name different owners for one brand. Both now take "today" from one
 * helper; these guards keep a second copy or a pinned date from creeping back.
 */
describe("the ownership as-of on the K-Beauty panels", () => {
  it("comes from the shared helper in both the billboard and the Reference drawer (the map's new home)", () => {
    for (const f of ["Silicon2Billboard.tsx", "ReferenceDrawer.tsx"]) {
      const s = src(f);
      expect(s, f).toMatch(/import \{ todayIso \} from "@\/lib\/kbeauty\/localDate"/);
      expect(s, `${f} pins a date literal`).not.toMatch(/["'`]\d{4}-\d{2}-\d{2}["'`]/);
    }
    // The drawer only ever renders after a click, in the browser.
    expect(src("ReferenceDrawer.tsx")).toMatch(/const today = todayIso\(\);/);
  });

  it("is read in the browser only on the billboard, whose page is prerendered at build time", () => {
    // /kbeauty/shelf/distributor is static HTML. A date read during render
    // baked the build date's owners into it — a blue ticker among them —
    // served as today's until the next deploy. The server snapshot is null,
    // and with no date no owner is shown.
    const s = src("Silicon2Billboard.tsx");
    expect(s).toMatch(/const today = useSyncExternalStore\(noSubscription, todayIso, \(\) => null\);/);
    expect(s).not.toMatch(/const today = todayIso\(\)/);
    expect(s).toMatch(/if \(today === null\) return null;/);
    // Every ownership read waits for it: the cell's ticker and rail (an
    // established owner only), and the company lens.
    expect(s).toMatch(/const \{ ticker, via \} = known \? exposureOf\(res\) : \{ ticker: undefined, via: undefined \};/);
    expect(s).toMatch(/const owned = known && ownerEstablished\(res\);/);
    expect(s).toMatch(/const rail = owned && res \? railShadow/);
    expect(s).toMatch(/if \(resolved === null\) return \[\];/);
    // No count of brands the map does not know is printed on the face.
    expect(s).not.toMatch(/unmappedCount/);
  });

  it("is never re-implemented locally in a component", () => {
    for (const f of fs.readdirSync(COMPONENTS).filter((x) => x.endsWith(".tsx")))
      expect(src(f), f).not.toMatch(/function todayIso\b/);
  });
});
