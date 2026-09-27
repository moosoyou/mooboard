import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// getPipelineResult resolves the sponsor and molecular targets through modules
// that reach the network; pin both so these tests exercise only the CT.gov read.
vi.mock("../catalystCalendar", () => ({
  sponsorForSymbol: vi.fn(async (symbol: string) =>
    symbol === "AZN" ? { company: "AstraZeneca", queries: ["AstraZeneca"], matchName: "AstraZeneca" } : null,
  ),
}));
vi.mock("../moaResolve", () => ({ resolveTargets: vi.fn(async () => new Map()) }));

import { PIPELINE_FIELDS, fetchPipelineStudies, getPipelineResult, type CtStudy } from "../pipeline";

const study = (n: number, sponsor = "AstraZeneca"): CtStudy => ({
  protocolSection: {
    identificationModule: { nctId: `NCT${String(n).padStart(8, "0")}`, briefTitle: `Trial ${n}` },
    statusModule: { overallStatus: "RECRUITING" },
    designModule: { phases: ["PHASE2"] },
    conditionsModule: { conditions: [`Condition ${n}`] },
    armsInterventionsModule: { interventions: [{ name: `AZD${n}`, type: "DRUG" }] },
    sponsorCollaboratorsModule: { leadSponsor: { name: sponsor } },
  },
});

type Page = { studies: CtStudy[]; nextPageToken?: string; totalCount?: number } | number | Error;

/**
 * A scripted CT.gov: `pages[sponsor]` is the sequence of responses for that
 * sponsor query — a body, an HTTP status, or a thrown network error. The page
 * served is picked by pageToken ("p1", "p2", …), so a reader that ignores the
 * token keeps getting page one.
 */
function fakeCtGov(pages: Record<string, Page[]>) {
  const calls: URLSearchParams[] = [];
  const fetchMock = vi.fn(async (input: string | URL) => {
    const params = new URL(String(input)).searchParams;
    calls.push(params);
    const sponsor = /"([^"]+)"/.exec(params.get("query.term") ?? "")?.[1] ?? "";
    const token = params.get("pageToken");
    const index = token ? Number(token.slice(1)) : 0;
    const page = pages[sponsor]?.[index] ?? 404;
    if (page instanceof Error) throw page;
    if (typeof page === "number") return new Response("{}", { status: page });
    return new Response(JSON.stringify(page), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => study(from + i));

beforeEach(() => {
  vi.unstubAllGlobals();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchPipelineStudies — paging", () => {
  it("follows nextPageToken to the end, at max page size, sorted, fields-limited", async () => {
    const { calls } = fakeCtGov({
      AstraZeneca: [
        { studies: range(0, 3), nextPageToken: "p1", totalCount: 7 },
        { studies: range(3, 6), nextPageToken: "p2" },
        { studies: range(6, 7) },
      ],
    });
    const read = await fetchPipelineStudies(["AstraZeneca"]);

    expect(read.studies).toHaveLength(7);
    expect(read).toMatchObject({ total: 7, truncated: false, pages: 3 });
    expect(calls.map((c) => c.get("pageToken"))).toEqual([null, "p1", "p2"]);
    for (const c of calls) {
      expect(c.get("pageSize")).toBe("1000");
      // An immutable sort key, so a trial updated mid-read can't hop a page.
      expect(c.get("sort")).toBe("StudyFirstPostDate:asc");
      expect(c.get("fields")).toBe(PIPELINE_FIELDS);
      expect(c.get("query.term")).toContain('AREA[LeadSponsorName]"AstraZeneca"');
    }
    expect(calls[0].get("countTotal")).toBe("true");
  });

  it("requests every field the aggregation reads, and nothing it doesn't", () => {
    expect(PIPELINE_FIELDS.split(",").sort()).toEqual(
      [
        "protocolSection.armsInterventionsModule.interventions.name",
        "protocolSection.armsInterventionsModule.interventions.type",
        "protocolSection.conditionsModule.conditions",
        "protocolSection.designModule.phases",
        "protocolSection.identificationModule.briefTitle",
        "protocolSection.identificationModule.nctId",
        "protocolSection.sponsorCollaboratorsModule.leadSponsor.name",
        "protocolSection.statusModule.overallStatus",
      ].sort(),
    );
  });

  it("returns studies in NCT order with a repeat across a page boundary counted once", async () => {
    fakeCtGov({
      AstraZeneca: [
        { studies: [study(5), study(2)], nextPageToken: "p1", totalCount: 3 },
        { studies: [study(2), study(9)] },
      ],
    });
    const read = await fetchPipelineStudies(["AstraZeneca"]);
    expect(read.studies.map((s) => s.protocolSection?.identificationModule?.nctId)).toEqual([
      "NCT00000002",
      "NCT00000005",
      "NCT00000009",
    ]);
  });

  it("moves to the next sponsor candidate on a non-2xx or an empty first page", async () => {
    const { calls } = fakeCtGov({
      "Zai Laboratory": [{ studies: [], totalCount: 0 }],
      Zai: [503],
      "Zai Lab": [{ studies: range(0, 2), totalCount: 2 }],
    });
    const read = await fetchPipelineStudies(["Zai Laboratory", "Zai", "Zai Lab"]);
    expect(read).toMatchObject({ total: 2, truncated: false, pages: 1 });
    expect(calls).toHaveLength(3);
  });

  it("throws when no candidate got a 2xx — an outage, not an empty registry", async () => {
    fakeCtGov({ AstraZeneca: [429] });
    await expect(fetchPipelineStudies(["AstraZeneca"])).rejects.toThrow(/unavailable/);
  });

  it("reports a genuine empty as complete", async () => {
    fakeCtGov({ Zoetis: [{ studies: [], totalCount: 0 }] });
    expect(await fetchPipelineStudies(["Zoetis"])).toEqual({ studies: [], total: 0, truncated: false, pages: 0 });
  });
});

describe("fetchPipelineStudies — truncation", () => {
  it("stops at the page cap with a page outstanding and says so", async () => {
    const { calls } = fakeCtGov({
      AstraZeneca: [
        { studies: range(0, 3), nextPageToken: "p1", totalCount: 9 },
        { studies: range(3, 6), nextPageToken: "p2" },
        { studies: range(6, 9) },
      ],
    });
    const read = await fetchPipelineStudies(["AstraZeneca"], { maxPages: 2 });
    expect(read).toMatchObject({ total: 9, truncated: true, pages: 2 });
    expect(read.studies).toHaveLength(6);
    expect(calls).toHaveLength(2);
  });

  it("is not truncated when the last page lands exactly on the cap", async () => {
    fakeCtGov({
      AstraZeneca: [{ studies: range(0, 3), nextPageToken: "p1", totalCount: 6 }, { studies: range(3, 6) }],
    });
    expect(await fetchPipelineStudies(["AstraZeneca"], { maxPages: 2 })).toMatchObject({ truncated: false, pages: 2 });
  });

  it("stops when the time budget is spent", async () => {
    const { calls } = fakeCtGov({
      AstraZeneca: [{ studies: range(0, 3), nextPageToken: "p1", totalCount: 6 }, { studies: range(3, 6) }],
    });
    const read = await fetchPipelineStudies(["AstraZeneca"], { budgetMs: 0 });
    expect(read).toMatchObject({ truncated: true, pages: 1 });
    expect(read.studies).toHaveLength(3);
    expect(calls).toHaveLength(1);
  });

  it("keeps the pages already read when a later page fails, as truncated", async () => {
    fakeCtGov({
      AstraZeneca: [
        { studies: range(0, 3), nextPageToken: "p1", totalCount: 9 },
        { studies: range(3, 6), nextPageToken: "p2" },
        500,
      ],
    });
    expect(await fetchPipelineStudies(["AstraZeneca"])).toMatchObject({ truncated: true, pages: 2 });

    fakeCtGov({
      AstraZeneca: [{ studies: range(0, 3), nextPageToken: "p1", totalCount: 6 }, new TypeError("fetch failed")],
    });
    const read = await fetchPipelineStudies(["AstraZeneca"]);
    expect(read).toMatchObject({ truncated: true, pages: 1 });
    expect(read.studies).toHaveLength(3);
  });
});

describe("getPipelineResult — coverage", () => {
  it("attaches what the matrix was built from", async () => {
    fakeCtGov({
      AstraZeneca: [
        // A collaborator-led trial the attribution guard drops still counts as read.
        { studies: [...range(0, 3), study(3, "Some Hospital")], nextPageToken: "p1", totalCount: 5 },
        { studies: range(4, 5) },
      ],
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-28T00:00:00Z"));
    const { pipeline, failed } = await getPipelineResult("AZN");
    expect(failed).toBe(false);
    expect(pipeline?.coverage).toEqual({ read: 5, total: 5, truncated: false });
    expect(pipeline?.programCount).toBe(4);
  });

  it("serves a truncated read labelled partial, and re-reads it within minutes rather than hours", async () => {
    const { fetchMock } = fakeCtGov({
      AstraZeneca: [{ studies: range(0, 3), nextPageToken: "p1", totalCount: 2400 }, 503],
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    // A fresh clock far past the previous test's cache entry for AZN.
    vi.setSystemTime(new Date("2026-10-05T00:00:00Z"));
    const first = await getPipelineResult("AZN");
    expect(first.failed).toBe(false);
    expect(first.pipeline?.coverage).toEqual({ read: 3, total: 2400, truncated: true });

    const callsAfterFirst = fetchMock.mock.calls.length;
    vi.setSystemTime(new Date("2026-10-05T00:02:00Z"));
    await getPipelineResult("AZN");
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst);
  });

  it("treats a truncated read that aggregated to nothing as a failed read, not an empty pipeline", async () => {
    fakeCtGov({
      AstraZeneca: [{ studies: [study(1, "Some Hospital")], nextPageToken: "p1", totalCount: 2400 }, 503],
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T00:00:00Z"));
    expect(await getPipelineResult("AZN")).toEqual({ pipeline: null, failed: true });
  });
});
