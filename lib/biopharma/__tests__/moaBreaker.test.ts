import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveBreakerState, resetLiveBreaker, resolveTargets } from "../moaResolve";

/**
 * ChEMBL answered in ~6.5s against a 6s per-request timeout for days: every
 * lookup aborted, every pipeline request burned its full 8s live budget, and the
 * targets came from the offline snapshot regardless. These pin the breaker that
 * stops us paying for an upstream we cannot use — and, just as importantly, that
 * lets the live tier come back on its own.
 */

/** A ChEMBL that never answers — the abort path, exactly like a 6.5s upstream. */
const hangingFetch = () =>
  vi.fn(
    (_u: string, init?: { signal?: AbortSignal }) =>
      new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted")))) as Promise<Response>,
  );

const workingFetch = () =>
  vi.fn(async (url: string) => {
    const json = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as unknown as Response;
    if (url.includes("/molecule?")) return json({ molecules: [{ molecule_chembl_id: "CHEMBL_T" }] });
    if (url.includes("/mechanism?")) return json({ mechanisms: [{ target_chembl_id: "T1", mechanism_of_action: "EGFR inhibitor", action_type: "INHIBITOR" }] });
    if (url.includes("/target/")) return json({ pref_name: "EGFR", target_components: [{ target_component_synonyms: [{ syn_type: "GENE_SYMBOL", component_synonym: "EGFR" }] }] });
    return json({});
  });

beforeEach(() => resetLiveBreaker());
afterEach(() => { vi.unstubAllGlobals(); resetLiveBreaker(); });

describe("live ChEMBL circuit breaker", () => {
  it("opens after a run of upstream timeouts", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    expect(liveBreakerState().open).toBe(false);
    await resolveTargets(
      Array.from({ length: 8 }, (_, i) => `Breaker Probe ${i}`),
      { deadlineMs: 400 },
    );
    expect(liveBreakerState().open).toBe(true);
  });

  /** The whole point: once open, a request costs nothing instead of the full
   *  live budget. Before the breaker this was 8s of latency for zero targets. */
  it("makes subsequent requests fast instead of paying the budget again", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    await resolveTargets(Array.from({ length: 8 }, (_, i) => `Trip ${i}`), { deadlineMs: 400 });
    expect(liveBreakerState().open).toBe(true);

    const fetchMock = hangingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const started = Date.now();
    const out = await resolveTargets(Array.from({ length: 30 }, (_, i) => `After ${i}`), { deadlineMs: 8000 });
    const elapsed = Date.now() - started;

    expect(fetchMock).not.toHaveBeenCalled(); // no network attempted at all
    expect(elapsed).toBeLessThan(150);
    expect(out.size).toBe(30);
  });

  /**
   * An outage must not leave permanent holes behind it. A skipped lookup goes
   * through the same path as an exhausted budget, so it is never cached as
   * "definitively has no target" — otherwise ChEMBL recovering would fix nothing.
   */
  it("never caches a breaker-skipped lookup as a definitive miss", async () => {
    const name = "Breaker Cache Probe";
    vi.stubGlobal("fetch", hangingFetch());
    await resolveTargets(Array.from({ length: 8 }, (_, i) => `Trip2 ${i}`), { deadlineMs: 400 });
    await resolveTargets([name], { deadlineMs: 400 });
    expect(liveBreakerState().open).toBe(true);

    // ChEMBL is healthy again and the breaker is manually closed (as the cooldown
    // would do). The name must resolve — proving pass 1 recorded no answer.
    resetLiveBreaker();
    const fetchMock = workingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const out = await resolveTargets([name], { deadlineMs: 5000 });
    expect(fetchMock).toHaveBeenCalled();
    expect(out.get(name)?.label).toContain("EGFR");
  });

  it("closes as soon as the upstream answers again", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    await resolveTargets(Array.from({ length: 8 }, (_, i) => `Trip3 ${i}`), { deadlineMs: 400 });
    expect(liveBreakerState().open).toBe(true);

    resetLiveBreaker(); // stand-in for the cooldown elapsing
    vi.stubGlobal("fetch", workingFetch());
    await resolveTargets(["Recovery Probe"], { deadlineMs: 5000 });
    expect(liveBreakerState().open).toBe(false);
    expect(liveBreakerState().consecutiveFailures).toBe(0);
  });

  it("does not trip on a 404 — that is an answer, not an outage", async () => {
    const notFound = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }) as unknown as Response);
    vi.stubGlobal("fetch", notFound);
    await resolveTargets(Array.from({ length: 10 }, (_, i) => `Missing ${i}`), { deadlineMs: 5000 });
    expect(liveBreakerState().open).toBe(false);
  });

  it("keeps serving the offline file tier while open", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    await resolveTargets(Array.from({ length: 8 }, (_, i) => `Trip4 ${i}`), { deadlineMs: 400 });
    expect(liveBreakerState().open).toBe(true);
    // `abatacept` is in the committed snapshot — no network needed, ever.
    const out = await resolveTargets(["abatacept"], { deadlineMs: 400 });
    expect(out.get("abatacept")).toBeTruthy();
  });
});
