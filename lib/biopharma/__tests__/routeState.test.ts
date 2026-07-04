import { describe, expect, it } from "vitest";
import { parseBiopharmaRoute, pathForBiopharmaTab } from "../routeState";

describe("biopharma route state", () => {
  it("maps source-backed subtabs to canonical deep-link paths", () => {
    expect(pathForBiopharmaTab("all")).toBe("/biopharma");
    expect(pathForBiopharmaTab("clinical")).toBe("/biopharma/clinical");
    expect(pathForBiopharmaTab("capital-flow")).toBe("/biopharma/capital-flow");
    expect(pathForBiopharmaTab("guidelines")).toBe("/biopharma/guidelines");
  });

  it("parses direct and client-transition paths into stable board state", () => {
    expect(parseBiopharmaRoute("/biopharma")).toEqual({ filter: "all" });
    expect(parseBiopharmaRoute("/biopharma/regulatory")).toEqual({ filter: "regulatory" });
    expect(parseBiopharmaRoute("/biopharma/pipeline/lly")).toEqual({ filter: "pipeline", pipelineSymbol: "LLY" });
    expect(parseBiopharmaRoute("/biopharma/capital-flow/6m")).toEqual({ filter: "capital-flow", window: "6m" });
  });

  it("falls back safely for unknown subpaths, malformed pipeline encodings, and unsupported capital-flow windows", () => {
    expect(parseBiopharmaRoute("/biopharma/not-a-tab")).toEqual({ filter: "all" });
    expect(parseBiopharmaRoute("/biopharma/pipeline/%E0%A4%A")).toEqual({ filter: "pipeline", pipelineSymbol: "%E0%A4%A" });
    expect(parseBiopharmaRoute("/biopharma/capital-flow/13w")).toEqual({ filter: "capital-flow", window: undefined });
  });
});
