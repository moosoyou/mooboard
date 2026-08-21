import { afterEach, describe, expect, it, vi } from "vitest";
import { resetLiveBreaker, resolveTargets } from "../moaResolve";

/**
 * These cover the failure that took /api/biopharma/pipeline down on 2026-08-12.
 *
 * ChEMBL did not break — it slowed to ~1.7-4.8s per call against a normal
 * ~300ms. Target resolution is OPTIONAL enrichment wrapped in a try/catch
 * commented "never fails the pipeline", but it only had per-request timeouts, so
 * a 120-lookup budget became ~42s of work against the route's 30s maxDuration.
 * Nothing threw; the route simply died around it, and every symbol 504'd while
 * CT.gov had already returned the trial data in ~1.4s.
 *
 * The invariant these lock in: this function is bounded in TIME, and a lookup it
 * never got to is never recorded as an answer.
 */

const hangingFetch = () =>
  vi.fn(
    (_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        // Behave like a real fetch: reject when the caller's signal aborts.
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }) as Promise<Response>,
  );

/** A ChEMBL that answers correctly and instantly. */
const workingFetch = () =>
  vi.fn(async (url: string) => {
    const json = (body: unknown) =>
      ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
    if (url.includes("/molecule?"))
      return json({ molecules: [{ molecule_chembl_id: "CHEMBL_TEST" }] });
    if (url.includes("/mechanism?"))
      return json({
        mechanisms: [
          { target_chembl_id: "CHEMBL_TGT", mechanism_of_action: "EGFR inhibitor", action_type: "INHIBITOR" },
        ],
      });
    if (url.includes("/target/"))
      return json({
        pref_name: "Epidermal growth factor receptor",
        target_components: [
          { target_component_synonyms: [{ syn_type: "GENE_SYMBOL", component_synonym: "EGFR" }] },
        ],
      });
    return json({});
  });

afterEach(() => {
  vi.unstubAllGlobals();
  // The circuit breaker is module-global on purpose — it has to persist across
  // requests to be worth anything. That makes it shared state between tests:
  // the hanging-fetch cases above trip it, and without this reset the later
  // cases find live lookups already skipped and no fetch attempted.
  resetLiveBreaker();
});

describe("resolveTargets — time bound", () => {
  it("returns within its deadline even when ChEMBL never responds", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const names = Array.from({ length: 60 }, (_, i) => `Deadline Probe Asset ${i}`);

    const started = Date.now();
    const out = await resolveTargets(names, { deadlineMs: 300 });
    const elapsed = Date.now() - started;

    // Generous ceiling: the point is that it is bounded at all. Before the fix
    // this ran until the 6s per-request timeout times the whole budget.
    expect(elapsed).toBeLessThan(3000);
    expect(out.size).toBe(names.length);
    expect([...out.values()].every((v) => v === null)).toBe(true);
  });

  it("does not let an in-flight request outlive the deadline", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const started = Date.now();
    // A single name, so the only thing that can end this is the abort.
    await resolveTargets(["Single Hanging Asset"], { deadlineMs: 200 });
    // FETCH_TIMEOUT is 6000ms; the clamp must cut it to the remaining budget.
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("keeps resolving the offline file tier after the live deadline has passed", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    // `abatacept` is in the committed ChEMBL snapshot, so it needs no network.
    const out = await resolveTargets(["abatacept", "Some Unknown Asset"], { deadlineMs: 0 });
    expect(out.get("abatacept")).toBeTruthy();
    expect(out.get("abatacept")?.source).toBe("chembl");
    expect(out.get("Some Unknown Asset")).toBeNull();
  });
});

describe("resolveTargets — cache integrity", () => {
  /**
   * THE POISONING BUG. `resolveOne` cached `null` — "definitively has no
   * target" — whenever it fell out of the candidate loop without seeing a
   * transient error. Breaking out because the budget was exhausted took exactly
   * that path, so the first over-budget name and every name after it were
   * recorded as permanent misses for the life of the serverless instance. The
   * comment on the break said "retry next cache window"; the code guaranteed it
   * never would. Adding a deadline hits that same break far more often, so this
   * had to be fixed alongside it or a slow ChEMBL would have left targets
   * permanently blank long after it recovered.
   */
  it("never caches a skipped lookup as a definitive miss", async () => {
    const name = "Cache Integrity Probe Alpha";

    // Pass 1: deadline already expired, so the name is never actually checked.
    vi.stubGlobal("fetch", hangingFetch());
    const first = await resolveTargets([name], { deadlineMs: 0 });
    expect(first.get(name)).toBeNull();

    // Pass 2: ChEMBL is healthy again. If pass 1 had cached a miss, this would
    // still return null without ever calling fetch.
    const fetchMock = workingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const second = await resolveTargets([name], { deadlineMs: 5000 });

    expect(fetchMock).toHaveBeenCalled();
    expect(second.get(name)).toBeTruthy();
    expect(second.get(name)?.label).toContain("EGFR");
  });

  it("still caches a genuine miss, so a real absence is not re-fetched forever", async () => {
    const name = "Cache Integrity Probe Beta";
    const miss = vi.fn(
      async () => ({ ok: true, status: 200, json: async () => ({ molecules: [] }) }) as unknown as Response,
    );
    vi.stubGlobal("fetch", miss);

    const first = await resolveTargets([name], { deadlineMs: 5000 });
    expect(first.get(name)).toBeNull();
    const callsAfterFirst = miss.mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);

    // Second pass must be served from cache — a definitive miss IS an answer.
    const second = await resolveTargets([name], { deadlineMs: 5000 });
    expect(second.get(name)).toBeNull();
    expect(miss.mock.calls.length).toBe(callsAfterFirst);
  });
});
