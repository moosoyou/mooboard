import { describe, expect, it } from "vitest";
import { PAGE_SIZE, pageAll } from "../storePaging";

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
