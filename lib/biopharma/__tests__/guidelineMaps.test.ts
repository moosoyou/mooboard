import { describe, expect, it } from "vitest";
import { GUIDELINE_MAPS, guidelineSourceIsComplete } from "../guidelineMaps";

const adviceVerbs = /\b(should use|should choose|best for patients|recommended to patients|treat your|doctor should)\b/i;

describe("guideline maps", () => {
  it("ships only source-complete guideline nodes", () => {
    for (const map of GUIDELINE_MAPS) {
      expect(map.nodes.length).toBeGreaterThan(0);
      for (const node of map.nodes) {
        expect(node.id).toBeTruthy();
        expect(node.label).toBeTruthy();
        expect(guidelineSourceIsComplete(node.source)).toBe(true);
        expect(node.source.url).toMatch(/^https:\/\//);
        expect(node.source.body).toMatch(/NCCN|ASCO|ESMO|EHA|ESC|AHA|ADA|ACR|GOLD|GINA|IDSA|CDC|WHO/);
      }
    }
  });

  it("keeps visible text educational and non-advisory", () => {
    const text = JSON.stringify(GUIDELINE_MAPS);
    expect(text).not.toMatch(adviceVerbs);
    expect(text).toContain("Prototype uses high-level branch/class mapping");
  });

  it("starts with NSCLC and breast cancer benchmark indications", () => {
    expect(GUIDELINE_MAPS.map((m) => m.id)).toEqual(["nsclc", "breast"]);
  });
});
