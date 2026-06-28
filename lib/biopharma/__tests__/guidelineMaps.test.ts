import { describe, expect, it } from "vitest";
import {
  GUIDELINE_AUDIT_SOURCES,
  GUIDELINE_MAPS,
  GUIDELINE_PATHWAYS,
  guidelineRegimenIsComplete,
  guidelineSourceIsComplete,
} from "../guidelineMaps";

const adviceVerbs = /\b(should use|should choose|best for patients|recommended to patients|treat your|doctor should)\b/i;
const allowedStatuses = new Set(["Preferred", "Other recommended", "Used in certain cases", "Continuation maintenance", "Switch maintenance", "Context / sequencing"]);

describe("guideline maps", () => {
  it("ships only source-complete classic guideline nodes when present", () => {
    for (const map of GUIDELINE_MAPS) {
      for (const node of map.nodes) {
        expect(node.id).toBeTruthy();
        expect(node.label).toBeTruthy();
        expect(guidelineSourceIsComplete(node.source)).toBe(true);
        expect(node.source.url).toMatch(/^https:\/\//);
        expect(node.source.body).toMatch(/NCCN|ASCO|ESMO|EHA|ESC|AHA|ADA|ACR|GOLD|GINA|IDSA|CDC|WHO/);
      }
    }
  });

  it("requires regimen-level source and citation metadata for every pathway node", () => {
    expect(GUIDELINE_PATHWAYS.length).toBeGreaterThan(0);
    const diseases = new Set(GUIDELINE_PATHWAYS.map((path) => path.disease));
    expect(diseases).toEqual(new Set(["nsclc", "breast"]));
    for (const path of GUIDELINE_PATHWAYS) {
      expect(path.nodes.length).toBeGreaterThan(0);
      const lines = new Set(path.nodes.map((node) => node.line));
      expect(lines.has("testing")).toBe(true);
      expect(lines.has("first-line")).toBe(true);
      for (const node of path.nodes) {
        expect(guidelineRegimenIsComplete(node)).toBe(true);
        expect(allowedStatuses.has(node.status)).toBe(true);
        expect(node.citationLocator).toMatch(/Guide \d+/);
        expect(node.source.url).toMatch(/^https:\/\//);
      }
    }
  });

  it("keeps visible text educational and non-advisory", () => {
    const text = JSON.stringify({ GUIDELINE_MAPS, GUIDELINE_PATHWAYS });
    expect(text).not.toMatch(adviceVerbs);
    expect(text).toContain("transformed into Mooboard pathway nodes");
  });

  it("starts with NSCLC and breast cancer benchmark indications and expands both regimen-level maps", () => {
    expect(GUIDELINE_MAPS.map((m) => m.id)).toEqual(["nsclc", "breast"]);
    const nsclcPaths = GUIDELINE_PATHWAYS.filter((p) => p.disease === "nsclc");
    const breastPaths = GUIDELINE_PATHWAYS.filter((p) => p.disease === "breast");
    expect(nsclcPaths.length).toBeGreaterThanOrEqual(4);
    expect(breastPaths.map((p) => p.id)).toEqual(["breast-hr-her2-negative", "breast-her2-positive", "breast-tnbc"]);
  });

  it("keeps ASCO professional records as audit context when article text is not accessible", () => {
    expect(GUIDELINE_AUDIT_SOURCES).toHaveLength(2);
    for (const source of GUIDELINE_AUDIT_SOURCES) {
      expect(source.body).toBe("ASCO");
      expect(source.status).toBe("needs-professional-audit");
      expect(source.url).toContain("pubmed.ncbi.nlm.nih.gov");
    }
  });
});
