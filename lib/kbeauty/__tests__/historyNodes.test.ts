import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { compareWindows, type MarketCalendar, type SeriesDay } from "../history";
import { bankedDays, historyNodeOffers, MIN_HISTORY_DAYS, pickNode, thinNodesNote, type NodeRead } from "../historyNodes";
import { NODES } from "../nodes";

const day = (i: number) => `2026-09-${String(i + 1).padStart(2, "0")}`;
const series = (n: number): SeriesDay[] => Array.from({ length: n }, (_, i) => ({ date: day(i), slots: 3, best: 5, bare: 1 }));
const calendar = (observed: number): MarketCalendar => ({
  marketplace: "X",
  days: [],
  observed: Array.from({ length: observed }, (_, i) => day(i)),
  breaks: [],
});

const NODE_LIST = NODES.map((n) => ({ key: n.key, label: n.label }));
const [ROOT, FACE, MAKEUP] = NODE_LIST.map((n) => n.key);

describe("the History view's minimum", () => {
  /**
   * The minimum is not a taste: it is the first day the view's comparisons
   * print. If compareWindows ever changes its threshold, this fails rather
   * than leaving thin ladders on offer (or good ones hidden).
   */
  it("is exactly where compareWindows starts answering", () => {
    expect(compareWindows(series(MIN_HISTORY_DAYS - 1))).toBeNull();
    expect(compareWindows(series(MIN_HISTORY_DAYS))).not.toBeNull();
  });

  it("counts observed days on the node's best-read market", () => {
    expect(bankedDays({ US: calendar(40), JP: calendar(2) })).toBe(40);
    expect(bankedDays({ JP: calendar(2) })).toBe(2);
    expect(bankedDays({})).toBe(0);
    expect(bankedDays(undefined)).toBe(0);
  });
});

describe("which nodes the selector offers", () => {
  const reads = (r: Record<string, NodeRead>) => r;

  it("holds back a ladder under the minimum — the Japan makeup case — and names it", () => {
    const o = historyNodeOffers(NODE_LIST, reads({ [ROOT]: { state: "ok", days: 67 }, [FACE]: { state: "ok", days: 13 }, [MAKEUP]: { state: "ok", days: 2 } }));
    expect(o.shown.map((n) => n.key)).toEqual([ROOT]);
    expect(o.thin.map((n) => [n.key, n.days])).toEqual([
      [FACE, 13],
      [MAKEUP, 2],
    ]);
    const note = thinNodesNote(o.thin)!;
    expect(note).toContain("Makeup (2 banked days)");
    expect(note).toContain("Facial skin care (13 banked days)");
    expect(note).toContain(`${MIN_HISTORY_DAYS} banked days`);
  });

  it("offers a ladder the day it reaches the minimum", () => {
    const o = historyNodeOffers(NODE_LIST, reads({ [ROOT]: { state: "ok", days: 67 }, [FACE]: { state: "ok", days: MIN_HISTORY_DAYS }, [MAKEUP]: { state: "ok", days: MIN_HISTORY_DAYS - 1 } }));
    expect(o.shown.map((n) => n.key)).toEqual([ROOT, FACE]);
    expect(o.thin.map((n) => n.key)).toEqual([MAKEUP]);
  });

  it("keeps a node whose read failed on offer — a failure is not thin data, and the panel names it", () => {
    const o = historyNodeOffers(NODE_LIST, reads({ [ROOT]: { state: "error" }, [FACE]: { state: "ok", days: 20 }, [MAKEUP]: { state: "error" } }));
    expect(o.shown.map((n) => n.key)).toEqual([ROOT, FACE, MAKEUP]);
    expect(o.thin).toEqual([]);
  });

  it("neither offers nor calls thin a node still being read", () => {
    const o = historyNodeOffers(NODE_LIST, reads({ [ROOT]: { state: "ok", days: 67 }, [FACE]: { state: "pending" } }));
    expect(o.pending.map((n) => n.key)).toEqual([FACE, MAKEUP]);
    expect(o.thin).toEqual([]);
    expect(thinNodesNote(o.thin)).toBeNull();
  });

  it("keeps the declared node order", () => {
    const o = historyNodeOffers(NODE_LIST, reads({ [ROOT]: { state: "ok", days: 15 }, [FACE]: { state: "ok", days: 99 }, [MAKEUP]: { state: "ok", days: 30 } }));
    expect(o.shown.map((n) => n.key)).toEqual([ROOT, FACE, MAKEUP]);
    expect(o.all.map((n) => n.key)).toEqual(NODE_LIST.map((n) => n.key));
  });
});

describe("which node is rendered", () => {
  const offers = (r: Record<string, NodeRead>) => historyNodeOffers(NODE_LIST, r);

  it("opens on the first offered node and keeps the reader's pick while it stays offered", () => {
    const o = offers({ [ROOT]: { state: "ok", days: 67 }, [FACE]: { state: "ok", days: 20 }, [MAKEUP]: { state: "ok", days: 2 } });
    expect(pickNode(null, o)).toBe(ROOT);
    expect(pickNode(FACE, o)).toBe(FACE);
    // A pick that is no longer offered falls back rather than rendering a hidden ladder.
    expect(pickNode(MAKEUP, o)).toBe(ROOT);
  });

  it("waits for an earlier node instead of opening a later one that answered first", () => {
    const o = offers({ [ROOT]: { state: "pending" }, [FACE]: { state: "ok", days: 20 }, [MAKEUP]: { state: "ok", days: 2 } });
    expect(pickNode(null, o)).toBeNull();
    // …but an explicit pick that is offered renders at once.
    expect(pickNode(FACE, o)).toBe(FACE);
  });

  it("skips a thin first node", () => {
    expect(pickNode(null, offers({ [ROOT]: { state: "ok", days: 3 }, [FACE]: { state: "ok", days: 20 }, [MAKEUP]: { state: "ok", days: 2 } }))).toBe(FACE);
  });

  it("renders nothing when no ladder qualifies, and the panel says so", () => {
    const o = offers({ [ROOT]: { state: "ok", days: 0 }, [FACE]: { state: "ok", days: 1 }, [MAKEUP]: { state: "ok", days: 0 } });
    expect(pickNode(null, o)).toBeNull();
    expect(o.pending).toEqual([]);
    const panel = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ShelfHistoryPanel.tsx"), "utf8");
    expect(panel).toMatch(/No ladder has \{MIN_HISTORY_DAYS\} banked days yet/);
  });
});

describe("the History panel's wiring", () => {
  const panel = fs.readFileSync(path.resolve(__dirname, "../../../components/kbeauty/ShelfHistoryPanel.tsx"), "utf8");

  it("offers only the nodes historyNodeOffers shows, and prints the held-back note", () => {
    expect(panel).toMatch(/offers\.shown\.map\(/);
    expect(panel).not.toMatch(/NODE_OPTIONS\.map\(\(n\) => \(\s*<button/);
    expect(panel).toMatch(/thinNodesNote\(offers\.thin\)/);
    expect(panel).toMatch(/\{thinNote && <p/);
  });

  it("keeps the per-market coverage flag where data is shown", () => {
    // The amber "N of M days read" on each market strip is untouched by the hiding.
    expect(panel).toMatch(/lowCoverage \? "text-caution" : "text-text-faint"/);
  });
});
