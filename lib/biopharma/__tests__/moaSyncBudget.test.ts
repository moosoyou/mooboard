import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  IN_FLIGHT_GRACE_MS,
  LOOKUP_BUDGET_MS,
  dayWindow,
  runWithinBudget,
} from "../../../scripts/sync-moa-budget.mjs";

/**
 * The daily ChEMBL sync used to write its snapshot only at the very end, so a
 * run that hit the job's 25-minute timeout (2026-09-21, 2026-09-22, and four
 * more before them) threw away every lookup it had finished. These pin the
 * budget that now stops it in time: what stops being started, what is kept, and
 * that nothing which did not answer can reach the snapshot.
 */

const ROOT = path.resolve(__dirname, "../../..");
const T0 = Date.UTC(2026, 8, 28, 6, 17);
const MIN = 60_000;

type Answer = { key: string };

/** A lookup that answers after `ms` of (fake) time, honouring the budget's
 *  abort the way getJson does: an aborted request is no answer. */
function answerAfter<V>(ms: number, value: V, signal: AbortSignal): Promise<V | undefined> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(value), ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve(undefined);
      },
      { once: true },
    );
  });
}

const names = (n: number) => Array.from({ length: n }, (_, i) => `asset-${String(i).padStart(4, "0")}`);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("runWithinBudget", () => {
  it("stops starting lookups once the budget has passed, and only ever starts a prefix", async () => {
    const items = names(20);
    const started: string[] = [];
    // Uneven durations, so workers free up out of order.
    const cost = (i: number) => [900, 1_300, 700, 1_100][i % 4];
    const pending = runWithinBudget(
      items,
      (name, signal) => {
        started.push(name);
        return answerAfter(cost(items.indexOf(name)), { key: name }, signal);
      },
      { concurrency: 3, startBy: T0 + 3_000, abandonAt: T0 + 10 * MIN },
    );
    await vi.advanceTimersByTimeAsync(10_000);
    const run = await pending;

    // Nothing starts at or after the budget…
    expect(run.started).toBeGreaterThan(0);
    expect(run.started).toBeLessThan(items.length);
    expect(run.deferred).toBe(items.length - run.started);
    // …and what did start is the head of the list, in order — so the caller's
    // ordering, not completion timing, decides who gets the budget.
    expect(started).toEqual(items.slice(0, run.started));
    // Everything started before the budget was allowed to finish and kept.
    expect(run.abandoned).toBe(0);
    expect(run.results.map((r) => r.value.key)).toEqual(items.slice(0, run.started));
  });

  it("starts nothing when the budget is already spent", async () => {
    vi.setSystemTime(T0 + LOOKUP_BUDGET_MS);
    const lookup = vi.fn(async () => ({ key: "x" }));
    const run = await runWithinBudget(names(5), lookup, {
      concurrency: 8,
      startBy: T0 + LOOKUP_BUDGET_MS,
      abandonAt: T0 + LOOKUP_BUDGET_MS + IN_FLIGHT_GRACE_MS,
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(run).toMatchObject({ started: 0, deferred: 5, abandoned: 0, empty: 0, results: [] });
  });

  it("keeps every answer that finished when the hard stop abandons the rest", async () => {
    const signals: AbortSignal[] = [];
    const durations = [1_000, 2_000, 30 * MIN, 12 * MIN];
    const items = names(durations.length);
    const pending = runWithinBudget(
      items,
      (name, signal) => {
        signals.push(signal);
        return answerAfter(durations[items.indexOf(name)], { key: name }, signal);
      },
      { concurrency: 4, startBy: T0 + 5_000, abandonAt: T0 + 10 * MIN },
    );
    await vi.advanceTimersByTimeAsync(10 * MIN);
    const run = await pending;

    expect(run.results.map((r) => r.value.key)).toEqual(items.slice(0, 2));
    expect(run).toMatchObject({ started: 4, deferred: 0, abandoned: 2, empty: 0 });
    // The in-flight requests were told to stop, not left running.
    expect(signals.every((s) => s.aborted)).toBe(true);
  });

  it("never returns a lookup that did not answer — empty, abandoned, or late", async () => {
    // What the sync does with the pool's output: carry forward, then record
    // only what came back.
    const records: Record<string, Answer> = { carried: { key: "carried" } };
    const pending = runWithinBudget<string, Answer>(
      ["no-reply", "not-in-chembl", "answers", "hangs", "late-despite-abort", "throws-late"],
      async (name, signal) => {
        switch (name) {
          case "no-reply": // getJson ran out of retries → undefined
            return answerAfter(500, undefined, signal);
          case "not-in-chembl": // a definite miss → null
            return answerAfter(500, null, signal);
          case "answers":
            return answerAfter(500, { key: name }, signal);
          case "hangs": // honours the abort: resolves undefined
            return answerAfter(60 * MIN, { key: name }, signal);
          case "late-despite-abort": // ignores the abort and answers anyway, afterwards
            return new Promise((resolve) => setTimeout(() => resolve({ key: name }), 20 * MIN));
          default: // blows up after the pool has already returned
            return new Promise((_, reject) => setTimeout(() => reject(new Error("late")), 20 * MIN));
        }
      },
      { concurrency: 6, startBy: T0 + 1_000, abandonAt: T0 + 5 * MIN },
    );
    await vi.advanceTimersByTimeAsync(5 * MIN);
    const run = await pending;
    for (const { value } of run.results) records[value.key] = value;

    expect(Object.keys(records).sort()).toEqual(["answers", "carried"]);
    expect(run).toMatchObject({ started: 6, deferred: 0, abandoned: 3, empty: 2 });

    // The one that ignored the abort settles later; it must not appear after
    // the fact, and the late rejection must not surface as an unhandled error.
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(run.results.map((r) => r.value.key)).toEqual(["answers"]);
  });

  it("leaves no timer behind when the work finishes early", async () => {
    // A pending hard-stop timer would keep the Actions job alive until
    // abandonAt — the exact timeout this exists to avoid.
    const pending = runWithinBudget(names(4), (name, signal) => answerAfter(100, { key: name }, signal), {
      concurrency: 2,
      startBy: T0 + LOOKUP_BUDGET_MS,
      abandonAt: T0 + LOOKUP_BUDGET_MS + IN_FLIGHT_GRACE_MS,
    });
    await vi.advanceTimersByTimeAsync(1_000);
    const run = await pending;
    expect(run.results).toHaveLength(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("still fails loud when a lookup throws before the hard stop", async () => {
    const pending = runWithinBudget(
      names(3),
      async (name) => {
        if (name === "asset-0001") throw new Error("malformed ChEMBL response");
        return { key: name };
      },
      { concurrency: 1, startBy: T0 + MIN, abandonAt: T0 + 2 * MIN },
    );
    await expect(pending).rejects.toThrow("malformed ChEMBL response");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("dayWindow", () => {
  const key = (s: string) => s;
  const DAY = Math.floor(T0 / 86_400_000);

  it("picks the same names as the plain rotation, only in a different order", () => {
    const sorted = names(1_200);
    const { start, window, deferred } = dayWindow(sorted, DAY, 400, key);
    const start0 = (DAY * 400) % sorted.length;
    const plain = [...sorted.slice(start0), ...sorted.slice(0, start0)].slice(0, 400);
    expect(start).toBe(start0);
    expect(deferred).toBe(800);
    expect([...window].sort()).toEqual([...plain].sort());
    expect(window).not.toEqual(plain);
  });

  it("is deterministic within a day and differs across days", () => {
    const sorted = names(300);
    expect(dayWindow(sorted, DAY, 400, key).window).toEqual(dayWindow(sorted, DAY, 400, key).window);
    expect(dayWindow(sorted, DAY + 1, 400, key).window).not.toEqual(dayWindow(sorted, DAY, 400, key).window);
    expect(dayWindow([], DAY, 400, key)).toEqual({ start: 0, window: [], deferred: 0 });
  });

  it("does not let a budget that keeps cutting runs short starve the same names", () => {
    // N = 1,200 is a multiple of the 400 window, so the window only ever starts
    // at 0, 400 or 800 — the worst case for cutting an alphabetical window. (The
    // real count was 1,222–1,386 on 2026-09-27 and drifts; see dayWindow.) Cut
    // every run to its first 150 lookups for 30 days, with no new records to
    // move N.
    const sorted = names(1_200);
    const reached = new Set<string>();
    const reachedAlphabetically = new Set<string>();
    for (let d = 0; d < 30; d++) {
      const { start, window } = dayWindow(sorted, DAY + d, 400, key);
      for (const n of window.slice(0, 150)) reached.add(n);
      const plain = [...sorted.slice(start), ...sorted.slice(0, start)].slice(0, 400);
      for (const n of plain.slice(0, 150)) reachedAlphabetically.add(n);
    }
    // In window order the cut lands somewhere new each visit…
    expect(reached.size).toBeGreaterThanOrEqual(1_150);
    // …where the alphabetical prefix would have reached the same 450 forever.
    expect(reachedAlphabetically.size).toBe(450);
  });

  it("reaches nearly every name under repeated cuts, whatever the unknown count is", () => {
    // N drifts from run to run and settles wherever the unresolvable names
    // leave it, so the order must not depend on N's arithmetic. Every 25th N
    // from 700 to 1,400 (800 and 1,200 included — the alphabetical order's
    // worst values), 30 days of runs cut to 150 lookups: the full sweep's worst
    // was 97.6% reached.
    for (let n = 700; n <= 1_400; n += 25) {
      const sorted = names(n);
      const reached = new Set<string>();
      for (let d = 0; d < 30; d++) {
        for (const x of dayWindow(sorted, DAY + d, 400, key).window.slice(0, 150)) reached.add(x);
      }
      expect(reached.size / n, `N = ${n}`).toBeGreaterThanOrEqual(0.95);
    }
  });

  it("still tiles the list when nothing is cut", () => {
    const sorted = names(1_200);
    const reached = new Set<string>();
    for (let d = 0; d < 3; d++) for (const n of dayWindow(sorted, DAY + d, 400, key).window) reached.add(n);
    expect(reached.size).toBe(1_200);
  });
});

describe("budget sizing", () => {
  it("finishes inside the workflow's job timeout, with room for the steps around it", () => {
    const yml = fs.readFileSync(path.join(ROOT, ".github/workflows/sync-moa-targets.yml"), "utf8");
    const timeoutMin = Number(yml.match(/timeout-minutes:\s*(\d+)/)?.[1]);
    expect(timeoutMin).toBeGreaterThan(0);
    // Set-up, checkout, setup-node, resume, decide and the PR step took 7–9 s
    // of step time in total on the four runs measured (2026-09-16, 09-24 and
    // two on 09-27). Five minutes covers them, the script's 30 s exit backstop
    // and a slow GitHub API many times over.
    const OTHER_STEPS_MIN = 5;
    expect((LOOKUP_BUDGET_MS + IN_FLIGHT_GRACE_MS) / MIN + OTHER_STEPS_MIN).toBeLessThanOrEqual(timeoutMin);
    // And a grace that outlasts the budget would make the budget meaningless.
    expect(IN_FLIGHT_GRACE_MS).toBeLessThan(LOOKUP_BUDGET_MS);
  });
});
