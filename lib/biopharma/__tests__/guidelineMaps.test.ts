import { describe, expect, it } from "vitest";
import {
  GUIDELINE_AUDIT_SOURCES,
  GUIDELINE_MAPS,
  GUIDELINE_PATHWAYS,
  GUIDELINE_REFERENCE_SOURCES,
  guidelineRegimenIsComplete,
  guidelineSourceIsComplete,
} from "../guidelineMaps";

const adviceVerbs = /\b(should use|should choose|best for patients|recommended to patients|treat your|doctor should)\b/i;
const allowedStatuses = new Set(["Preferred", "Other recommended", "Used in certain cases", "Continuation maintenance", "Switch maintenance", "Context / sequencing"]);
const expectedDiseases = ["nsclc", "breast", "colorectal", "melanoma", "prostate", "rcc", "myeloma"];
const expectedNewIndicationPaths = [
  "crc-metastatic-biomarker",
  "crc-left-ras-wild-type",
  "crc-braf-v600e",
  "melanoma-metastatic-systemic",
  "melanoma-brain-metastases",
  "prostate-metastatic-hormone-sensitive",
  "prostate-mcrpc-hrd-psma",
  "rcc-clear-cell-systemic",
  "rcc-non-clear-cell",
  "myeloma-ndmm-relapse",
  "myeloma-transplant-ineligible",
  "myeloma-triple-class-exposed",
];

describe("guideline maps", () => {
  it("ships only source-complete classic guideline nodes when present", () => {
    for (const map of GUIDELINE_MAPS) {
      for (const node of map.nodes) {
        expect(node.id).toBeTruthy();
        expect(node.label).toBeTruthy();
        expect(guidelineSourceIsComplete(node.source)).toBe(true);
        expect(node.source.url).toMatch(/^https:\/\//);
        expect(node.source.body).toMatch(/NCCN|ASCO|ASCO\/CAP|ESMO|EHA|ESC|AHA|ADA|ACR|GOLD|GINA|IDSA|CDC|WHO|FDA|JBCS/);
      }
    }
  });

  it("requires regimen-level source and citation metadata for every pathway node", () => {
    expect(GUIDELINE_PATHWAYS.length).toBeGreaterThan(0);
    const diseases = new Set(GUIDELINE_PATHWAYS.map((path) => path.disease));
    expect(diseases).toEqual(new Set(expectedDiseases));
    for (const path of GUIDELINE_PATHWAYS) {
      expect(path.nodes.length).toBeGreaterThan(0);
      const lines = new Set(path.nodes.map((node) => node.line));
      expect(lines.has("testing")).toBe(true);
      expect(lines.has("first-line") || lines.has("second-line-plus")).toBe(true);
      for (const node of path.nodes) {
        expect(guidelineRegimenIsComplete(node)).toBe(true);
        expect(allowedStatuses.has(node.status)).toBe(true);
        expect(node.citationLocator).toMatch(/Guide \d+|Chapter \d+|chapter|metastatic|Metastatic|FDA label|PubMed|ASCO\/CAP|JBCS|Maintenance therapy|Treatment for metastatic cancer|Biomarker testing/);
        expect(node.source.url).toMatch(/^https:\/\//);
        expect(node.source.body).toMatch(/NCCN|ASCO\/CAP|FDA|JBCS/);
      }
    }
  });

  it("keeps visible text educational and non-advisory", () => {
    const text = JSON.stringify({ GUIDELINE_MAPS, GUIDELINE_PATHWAYS });
    expect(text).not.toMatch(adviceVerbs);
    expect(text).toContain("transformed into Mooboard pathway nodes");
  });

  it("expands the map from two benchmarks into major source-backed oncology indications", () => {
    expect(GUIDELINE_MAPS.map((m) => m.id)).toEqual(expectedDiseases);
    const nsclcPaths = GUIDELINE_PATHWAYS.filter((p) => p.disease === "nsclc");
    const breastPaths = GUIDELINE_PATHWAYS.filter((p) => p.disease === "breast");
    expect(nsclcPaths.length).toBeGreaterThanOrEqual(4);
    expect(breastPaths.map((p) => p.id)).toEqual(["breast-hr-her2-negative", "breast-her2-positive", "breast-tnbc", "breast-her2-low-ultralow"]);
    for (const pathId of expectedNewIndicationPaths) {
      const path = GUIDELINE_PATHWAYS.find((p) => p.id === pathId);
      expect(path, pathId).toBeTruthy();
      expect(path?.sourceFrame).toMatch(/NCCN/);
      expect(path?.nodes.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("keeps official reference sources available for dynamic freshness probing", () => {
    expect(GUIDELINE_REFERENCE_SOURCES.length).toBeGreaterThanOrEqual(10);
    const urls = new Set(GUIDELINE_REFERENCE_SOURCES.map((source) => source.url));
    expect(urls.size).toBe(GUIDELINE_REFERENCE_SOURCES.length);
    for (const source of GUIDELINE_REFERENCE_SOURCES) {
      expect(guidelineSourceIsComplete(source)).toBe(true);
      expect(source.url).toMatch(/^https:\/\//);
    }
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
