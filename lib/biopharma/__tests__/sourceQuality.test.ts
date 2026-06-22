import { describe, it, expect } from "vitest";
import { sourceQuality } from "../sourceQuality";

describe("sourceQuality", () => {
  it("recognizes official PR wires", () => {
    expect(sourceQuality("Business Wire")).toBe("official-pr");
    expect(sourceQuality("GlobeNewswire")).toBe("official-pr");
    expect(sourceQuality("PR Newswire")).toBe("official-pr");
  });

  it("recognizes regulatory filings", () => {
    expect(sourceQuality("SEC")).toBe("regulatory-filing");
    expect(sourceQuality("8-K filing")).toBe("regulatory-filing");
  });

  it("recognizes reputable media", () => {
    expect(sourceQuality("Reuters")).toBe("reputable-media");
    expect(sourceQuality("Bloomberg")).toBe("reputable-media");
    expect(sourceQuality("STAT")).toBe("reputable-media");
  });

  it("recognizes conference sources", () => {
    expect(sourceQuality("ASCO abstract")).toBe("conference");
  });

  it("defaults a named-but-unknown source to reputable-media", () => {
    expect(sourceQuality("Some Niche Outlet")).toBe("reputable-media");
  });

  it("defaults empty/missing source to unverified", () => {
    expect(sourceQuality("")).toBe("unverified");
    expect(sourceQuality(undefined)).toBe("unverified");
    expect(sourceQuality(null)).toBe("unverified");
  });
});
