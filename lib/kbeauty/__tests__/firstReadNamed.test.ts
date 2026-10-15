import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REGIONS } from "../tradeRegions";

/**
 * A destination named after the initial load carries `firstRead.named`, the
 * first KST day the board showed it (tradeRegions `regionsOn`). Every past
 * day is rebuilt on it (companies ?asOf=, served with a day-long cache): a
 * `named` earlier than the day the change went live rebuilds days the board
 * never showed with the destination, and a later one rebuilds days it did
 * show without it. So `named` must be the KST day the change deploys — and
 * main deploys on push.
 *
 * A branch reaches main as a --no-ff merge, so the guard reads git: the
 * merge on the first-parent line that brings the region into tradeRegions.ts
 * must be dated (KST) on `named`, and while that merge is not yet on
 * origin/main — merged, tested, not pushed — today must be `named` too, or
 * the push lands on a later day. On the branch itself (no such merge yet)
 * there is nothing to check. Where git or the history is missing (a tarball,
 * a shallow clone) it checks nothing: it guards the ship, not the code.
 */

const ROOT = path.resolve(__dirname, "../../..");
const FILE = "lib/kbeauty/tradeRegions.ts";

function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

const kstDay = (iso: string | number) => new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

const LATE = REGIONS.filter((r) => r.firstRead);

describe("firstRead.named is the KST day the destination went live", () => {
  it("is an ISO day, after the day it was first read", () => {
    expect(LATE.length).toBeGreaterThan(0);
    for (const r of LATE) {
      const { on, named } = r.firstRead!;
      expect(named, r.key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(named > kstDay(`${on} 00:00 UTC`), r.key).toBe(true);
    }
  });

  for (const r of LATE) {
    it(`${r.label}: equals the KST day of the merge that brings it into main, and of the push`, () => {
      const named = r.firstRead!.named;
      // Oldest first-parent commit whose diff (merges: against the first parent) adds the region's entry.
      const log = git(["log", "--first-parent", "--diff-merges=first-parent", "--no-patch", "--format=%H %P|%cI", `-S{ key: "${r.key}", label:`, "--", FILE]);
      if (!log) return;
      const [shas, date] = log.split("\n").pop()!.split("|");
      const [sha, ...parents] = shas.split(" ");
      if (parents.length < 2) return; // still on its own branch: no merge has brought it in
      expect(
        kstDay(date),
        `${r.label}: merge ${sha.slice(0, 7)} brings it into main on ${kstDay(date)} (KST), but tradeRegions firstRead.named is ${named}: set named to the KST day this merge deploys`,
      ).toBe(named);
      const pushed = spawnSync("git", ["merge-base", "--is-ancestor", sha, "origin/main"], { cwd: ROOT, stdio: "ignore" }).status;
      if (pushed === 1)
        expect(
          kstDay(Date.now()),
          `${r.label}: merge ${sha.slice(0, 7)} is not on origin/main yet and today (KST) is not ${named}: redo the merge today with named set to today, or the push deploys a day the board did not name it`,
        ).toBe(named);
    });
  }
});
