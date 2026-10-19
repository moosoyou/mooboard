import { describe, expect, it } from "vitest";
import { CONCURRENT_READ_ATTEMPTS, PAGE_SIZE, pageAll, pageAllConcurrent } from "../storePaging";

/** A table of `n` rows served `ceiling` rows at a time, as PostgREST would
 *  with its max-rows set to `ceiling`. Records every range asked for. */
function table(n: number, ceiling = PAGE_SIZE, withCount = true) {
  const rows = Array.from({ length: n }, (_, i) => i);
  const asked: [number, number][] = [];
  const run = async (from: number, to: number) => {
    asked.push([from, to]);
    return { data: rows.slice(from, Math.min(to + 1, from + ceiling)), error: null, count: withCount ? n : null };
  };
  return { rows, asked, run };
}

describe("pageAll", () => {
  it("reads past the 1,000-row ceiling in order", async () => {
    const t = table(2_502);
    expect(await pageAll("t", t.run)).toEqual(t.rows);
    expect(t.asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("starts each page where the rows received end, so a lowered ceiling skips nothing", async () => {
    const t = table(900, 400);
    expect(await pageAll("t", t.run)).toEqual(t.rows);
    expect(t.asked.map(([a]) => a)).toEqual([0, 400, 800]);
  });

  it("throws a short read instead of returning it", async () => {
    const run = async (from: number) => ({ data: from === 0 ? [1, 2, 3] : [], error: null, count: 10 });
    await expect(pageAll("t", run)).rejects.toThrow(/t came back short: 3 of 10 rows/);
  });

  it("without a count, stops at the first short page", async () => {
    const t = table(1_500, PAGE_SIZE, false);
    expect(await pageAll("t", t.run)).toHaveLength(1_500);
  });

  it("fails loud on an error and past its page backstop", async () => {
    await expect(pageAll("t", async () => ({ data: null, error: { message: "boom" }, count: null }))).rejects.toThrow(/t failed: boom/);
    const t = table(5_000);
    await expect(pageAll("t", t.run, 2)).rejects.toThrow(/refusing to page further/);
  });
});

/**
 * A table served the way PostgREST serves it to a concurrent reader: every
 * page answers after its own delay, so pages arrive OUT of the order they were
 * asked for. `delay(page, attempt)` sets each page's wait; `change(attempt)`
 * edits the rows after page 0 of that attempt has been answered — a write
 * landing mid-read. Records every range asked for, the order pages arrive in,
 * and the most requests ever in flight.
 */
function liveTable(initial: number[], opts: { ceiling?: number; withCount?: boolean; delay?: (page: number, attempt: number) => number; change?: (rows: number[], attempt: number) => number[] } = {}) {
  const { ceiling = PAGE_SIZE, withCount = true, delay = () => 0, change } = opts;
  let rows = initial;
  let attempt = -1;
  let inFlight = 0;
  const t = {
    asked: [] as [number, number][],
    arrived: [] as number[],
    maxInFlight: 0,
    get rows() {
      return rows;
    },
    run: async (from: number, to: number) => {
      if (from === 0) attempt++;
      const a = attempt;
      t.asked.push([from, to]);
      inFlight++;
      t.maxInFlight = Math.max(t.maxInFlight, inFlight);
      // The answer is taken when asked for (one statement: rows and count agree), and arrives later.
      const answer = { data: rows.slice(from, Math.min(to + 1, from + ceiling)), error: null, count: withCount ? rows.length : null };
      if (from === 0 && change) rows = change(rows, a);
      await new Promise((r) => setTimeout(r, delay(Math.floor(from / PAGE_SIZE), a)));
      inFlight--;
      t.arrived.push(Math.floor(from / PAGE_SIZE));
      return answer;
    },
  };
  return t;
}

/** Pages arrive late in an order unrelated to the order asked for — the last asked often first. */
const shuffled = (page: number) => [9, 2, 14, 5, 0, 11, 7, 3, 13, 1, 8, 12, 4, 10, 6][page % 15];

const range = (n: number, base = 0) => Array.from({ length: n }, (_, i) => base + i);

describe("pageAllConcurrent", () => {
  it("returns exactly pageAll's rows, in order, when pages arrive shuffled — the US's 14,282 rows in 15 pages", async () => {
    const t = liveTable(range(14_282), { delay: shuffled });
    const rows = await pageAllConcurrent("t", t.run, 60);
    expect(rows).toEqual(t.rows);
    expect(rows).toEqual(await pageAll("t", table(14_282).run, 60));
    // Arrival really was out of order, and every page was asked for once.
    expect(t.arrived).not.toEqual([...t.arrived].sort((a, b) => a - b));
    expect(t.asked.map(([a]) => a).sort((a, b) => a - b)).toEqual(range(15).map((p) => p * PAGE_SIZE));
    expect(new Set(t.asked.map(([a]) => a)).size).toBe(15);
    expect(t.asked.every(([a, b]) => b === a + PAGE_SIZE - 1)).toBe(true);
  });

  it("asks for page 0 alone, then keeps at most `concurrency` pages in flight", async () => {
    const t = liveTable(range(14_282), { delay: (p) => (p === 0 ? 5 : shuffled(p)) });
    await pageAllConcurrent("t", t.run, 60, 6);
    expect(t.asked[0]).toEqual([0, 999]);
    expect(t.arrived[0]).toBe(0);
    expect(t.maxInFlight).toBe(6);
    const one = liveTable(range(3_500), { delay: shuffled });
    expect(await pageAllConcurrent("t", one.run, 60, 1)).toEqual(range(3_500));
    expect(one.maxInFlight).toBe(1);
    expect(one.asked.map(([a]) => a)).toEqual([0, 1000, 2000, 3000]);
  });

  it("matches pageAll at every edge of a page", async () => {
    for (const n of [0, 1, 999, 1_000, 1_001, 1_999, 2_000, 2_001, 6_126, 8_983, 60_000]) {
      const t = liveTable(range(n), { delay: shuffled });
      expect(await pageAllConcurrent("t", t.run, 60), `${n} rows`).toEqual(await pageAll("t", table(n).run, 60));
    }
  });

  it("keeps the page backstop: a count past maxPages pages throws pageAll's message without asking for another page", async () => {
    const t = liveTable(range(60_001));
    await expect(pageAllConcurrent("t", t.run, 60)).rejects.toThrow("t exceeded 60000 rows — refusing to page further");
    expect(t.asked).toEqual([[0, 999]]);
    await expect(pageAll("t", table(60_001).run, 60)).rejects.toThrow("t exceeded 60000 rows — refusing to page further");
  });

  it("a failing page fails the read with pageAll's message — the lowest failing page's, though a later one failed first", async () => {
    const base = liveTable(range(14_282), { delay: (p) => (p === 4 ? 40 : 1) });
    const run = async (from: number, to: number) => {
      const page = from / PAGE_SIZE;
      const answer = await base.run(from, to);
      return page === 4 || page === 6 ? { data: null, error: { message: `boom on page ${page}` }, count: null } : answer;
    };
    await expect(pageAllConcurrent("t", run, 60)).rejects.toThrow("t failed: boom on page 4");
    // Page 6 failed first (page 4 was slow); nothing past the pages already in flight was asked for.
    expect(base.arrived.indexOf(6)).toBeLessThan(base.arrived.indexOf(4));
    expect(base.asked.length).toBeLessThan(15);
    // pageAll, reading in order, meets the same page first.
    await expect(pageAll("t", run, 60)).rejects.toThrow("t failed: boom on page 4");
  });

  it("a page whose request throws rethrows that very error, as pageAll would", async () => {
    const boom = new Error("socket hang up");
    const t = liveTable(range(5_000));
    const run = async (from: number, to: number) => {
      if (from === 3_000) throw boom;
      return t.run(from, to);
    };
    await expect(pageAllConcurrent("t", run, 60)).rejects.toBe(boom);
    // Page 0's own failure is pageAll's, unchanged.
    await expect(pageAllConcurrent("t", async () => ({ data: null, error: { message: "boom" }, count: null }))).rejects.toThrow(/^t failed: boom$/);
  });

  it("rows written mid-read (the count moves): the read is made again from page 0, never returned doubled", async () => {
    // After the first attempt's page 0, 5 rows land at the front: every later page of that attempt is shifted by 5.
    const t = liveTable(range(14_282), { delay: shuffled, change: (rows, attempt) => (attempt === 0 ? [...range(5, -5), ...rows] : rows) });
    const rows = await pageAllConcurrent("t", t.run, 60);
    expect(rows).toEqual(range(14_287, -5));
    expect(new Set(rows).size).toBe(rows.length);
    expect(t.asked.filter(([a]) => a === 0)).toHaveLength(2);
  });

  it("rows deleted mid-read: read again, the smaller set returned whole", async () => {
    const t = liveTable(range(4_200), { delay: shuffled, change: (rows, attempt) => (attempt === 0 ? rows.slice(0, 4_100) : rows) });
    expect(await pageAllConcurrent("t", t.run, 60)).toEqual(range(4_100));
  });

  it("a table that keeps changing throws after CONCURRENT_READ_ATTEMPTS reads — never a partial or doubled set", async () => {
    let n = 0;
    const t = liveTable(range(3_000), { change: (rows) => [...rows, 10_000 + n++] });
    await expect(pageAllConcurrent("t", t.run, 60)).rejects.toThrow(
      `t changed while it was read: page 0 counted 3002 rows, page 1 3003 on ${CONCURRENT_READ_ATTEMPTS} reads in a row — refusing a partial or doubled set`,
    );
    expect(t.asked.filter(([a]) => a === 0)).toHaveLength(CONCURRENT_READ_ATTEMPTS);
  });

  it("a page short of its rows with the count unchanged is read again, and throws if it stays short", async () => {
    let shortOnce = true;
    const t = liveTable(range(3_000));
    const run = async (from: number, to: number) => {
      const a = await t.run(from, to);
      if (from === 1_000 && shortOnce) {
        shortOnce = false;
        return { ...a, data: a.data.slice(0, 900) };
      }
      return a;
    };
    expect(await pageAllConcurrent("t", run, 60)).toEqual(range(3_000));
    const always = async (from: number, to: number) => {
      const a = await t.run(from, to);
      return from === 2_000 ? { ...a, data: [] } : a;
    };
    await expect(pageAllConcurrent("t", always, 60)).rejects.toThrow(`t came back short: page 2 held 0 of 1000 rows on ${CONCURRENT_READ_ATTEMPTS} reads in a row`);
  });

  it("stays pageAll's own sequential read with no count, or under a lowered ceiling — page 0 not asked for twice", async () => {
    const noCount = liveTable(range(2_500), { withCount: false });
    expect(await pageAllConcurrent("t", noCount.run, 60)).toEqual(range(2_500));
    expect(noCount.asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    const low = liveTable(range(900), { ceiling: 400 });
    expect(await pageAllConcurrent("t", low.run, 60)).toEqual(range(900));
    expect(low.asked.map(([a]) => a)).toEqual([0, 400, 800]);
    const run = async (from: number) => ({ data: from === 0 ? [1, 2, 3] : [], error: null, count: 10 });
    await expect(pageAllConcurrent("t", run, 60)).rejects.toThrow(/t came back short: 3 of 10 rows/);
    // A server that ignores the range and answers page 0 with more than PAGE_SIZE rows: pageAll's loop, from where the rows end.
    const loose = liveTable(range(2_500));
    const over = async (from: number, to: number) => {
      const a = await loose.run(from, to);
      return from === 0 ? { ...a, data: loose.rows.slice(0, 1_500) } : a;
    };
    expect(await pageAllConcurrent("t", over, 60)).toEqual(range(2_500));
    expect(loose.asked.map(([a]) => a)).toEqual([0, 1500]);
    expect(await pageAll("t", over, 60)).toEqual(range(2_500));
  });
});
