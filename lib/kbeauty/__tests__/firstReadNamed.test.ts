import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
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
 * A branch reaches main as a --no-ff merge — THE SHIP MERGE — and the guard
 * reads git for it (`shipMerge`). It is anchored on main: once origin/main
 * carries the region, its ship merge is pushed and `named` must be that
 * merge's KST day, whatever branch is checked out. A branch cut before the
 * region that later merges main brings the region in with its own merge, but
 * that merge is not the ship: `shipMerge` follows the region down the merge's
 * second parent to main's own merge, and stops at the merge whose second
 * parent's line added the region in a commit of its own. Only while
 * origin/main lacks the region is HEAD's line read — merged, tested, not yet
 * pushed — and then today must be `named` too, or the push lands on a later
 * day. On the region's own branch (no merge yet) there is nothing to check.
 * Where git or the history is missing (a tarball, a shallow clone) it checks
 * nothing: it guards the ship, not the code. A merge tested before midnight
 * KST and pushed after it is not caught: re-run the suite on the push's day.
 */

const ROOT = path.resolve(__dirname, "../../..");
const FILE = "lib/kbeauty/tradeRegions.ts";

/**
 * The environment every git call here runs in: `base` (the process's) less every GIT_* variable. GIT_DIR, GIT_WORK_TREE,
 * GIT_INDEX_FILE, GIT_COMMON_DIR, GIT_OBJECT_DIRECTORY and the rest point git at another repository than its working
 * directory's — and the scratch history below COMMITS. On 20 Oct 2026 a run of this suite with GIT_DIR exported toward the
 * real checkout (so another test could read old revisions from a copy without .git) re-initialised that repository and
 * committed this file's scratch history onto its main. So git here only ever finds a repository from its cwd.
 */
function gitEnv(base: NodeJS.ProcessEnv = process.env, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !k.startsWith("GIT_")));
  return { ...env, ...extra } as NodeJS.ProcessEnv;
}

function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: gitEnv() }).trim();
  } catch {
    return null;
  }
}

const kstDay = (iso: string | number) => new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

interface Commit {
  sha: string;
  parents: string[];
  /** Committer date, ISO. */
  date: string;
}

/** The oldest commit on `rev`'s first-parent line whose diff (a merge: against its first parent) adds the region's entry. */
function addedOn(cwd: string, rev: string, key: string, file: string): Commit | null {
  const log = git(cwd, ["log", rev, "--first-parent", "--diff-merges=first-parent", "--no-patch", "--format=%H %P|%cI", `-S{ key: "${key}", label:`, "--", file]);
  if (!log) return null;
  const [shas, date] = log.split("\n").pop()!.split("|");
  const [sha, ...parents] = shas.split(" ");
  return { sha, parents, date };
}

/**
 * The merge that brought the region into main's line from its own branch, as
 * seen from `rev`: follow the region down second parents while it arrives in
 * a merge; the last merge before the commit that added it is the ship. Null
 * while it is still on its own branch (or not there at all).
 */
function shipMerge(cwd: string, rev: string, key: string, file = FILE): Commit | null {
  let merge: Commit | null = null;
  let at = addedOn(cwd, rev, key, file);
  for (let hop = 0; at && at.parents.length >= 2 && hop < 50; hop++) {
    merge = at;
    at = addedOn(cwd, at.parents[1], key, file);
  }
  return merge;
}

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

  const hasOrigin = git(ROOT, ["rev-parse", "--verify", "--quiet", "origin/main"]) != null;

  for (const r of LATE) {
    it(`${r.label}: equals the KST day of the merge that ships it, and of the push`, () => {
      const named = r.firstRead!.named;
      const pushed = hasOrigin ? shipMerge(ROOT, "origin/main", r.key) : null;
      if (pushed) {
        expect(
          kstDay(pushed.date),
          `${r.label}: merge ${pushed.sha.slice(0, 7)} on origin/main brought it into main on ${kstDay(pushed.date)} (KST), but tradeRegions firstRead.named is ${named}: named must be the KST day that merge was pushed`,
        ).toBe(named);
        return;
      }
      const local = shipMerge(ROOT, "HEAD", r.key);
      if (!local) return; // still on its own branch: no merge has brought it in
      expect(
        kstDay(local.date),
        `${r.label}: merge ${local.sha.slice(0, 7)} brings it into main on ${kstDay(local.date)} (KST), but tradeRegions firstRead.named is ${named}: set named to the KST day this merge is pushed`,
      ).toBe(named);
      if (hasOrigin)
        expect(
          kstDay(Date.now()),
          `${r.label}: merge ${local.sha.slice(0, 7)} is not on origin/main yet and today (KST) is not ${named}: redo the merge today with named set to today, or the push deploys a day the board did not name it`,
        ).toBe(named);
    });
  }
});

/**
 * The scratch history, built in `dir` with `base`'s environment less every GIT_* variable (gitEnv) — and only once git, run
 * there, finds the repository it just made in `dir` itself, never one above it or one an inherited variable points at.
 * Throws otherwise, before any commit.
 */
function scratchHistory(dir: string, F: string, base: NodeJS.ProcessEnv = process.env): void {
  const run = (args: string[], when?: string) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
      { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: gitEnv(base, when ? { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } : {}) },
    ).trim();
  const write = (body: string) => fs.writeFileSync(path.join(dir, F), body);
  run(["init", "-q", "-b", "main"]);
  const top = run(["rev-parse", "--show-toplevel"]);
  if (fs.realpathSync(top) !== fs.realpathSync(dir)) throw new Error(`git in ${dir} finds the repository at ${top}: not building a scratch history there`);
  write('{ key: "US", label: "United States" }\n');
  run(["add", F]);
  run(["commit", "-q", "-m", "base"], "2026-10-10T10:00:00+09:00");
  run(["checkout", "-q", "-b", "pre"]);
  fs.writeFileSync(path.join(dir, "other.ts"), "x\n");
  run(["add", "other.ts"]);
  run(["commit", "-q", "-m", "pre-region work"], "2026-10-12T10:00:00+09:00");
  run(["checkout", "-q", "main"]);
  run(["checkout", "-q", "-b", "au"]);
  write('{ key: "US", label: "United States" }\n{ key: "AU", label: "Australia" }\n');
  run(["commit", "-q", "-am", "add AU"], "2026-10-15T20:00:00+09:00");
  run(["checkout", "-q", "main"]);
  run(["merge", "-q", "--no-ff", "-m", "Merge: AU", "au"], "2026-10-16T09:00:00+09:00");
  run(["checkout", "-q", "pre"]);
  run(["merge", "-q", "--no-ff", "-m", "Merge branch 'main' into pre", "main"], "2026-10-18T09:00:00+09:00");
}

/**
 * `shipMerge` on a scratch history: the region's branch, its --no-ff merge
 * into main on 16 Oct, and a branch cut before the region that merges main
 * on 18 Oct. The later merge also adds the region on its own first-parent
 * line, but the ship is still main's merge of 16 Oct.
 */
describe("the ship merge, on a scratch history", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "first-read-named-"));
  const F = "regions.ts";
  let ok = true;
  try {
    scratchHistory(dir, F);
  } catch {
    ok = false; // no git here: nothing to show
  }
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const day = (c: Commit | null) => (c ? kstDay(c.date) : null);

  it.skipIf(!ok)("is main's merge of the region's branch, seen from main", () => {
    expect(day(shipMerge(dir, "main", "AU", F))).toBe("2026-10-16");
  });

  it.skipIf(!ok)("is still main's merge, seen from a pre-region branch that merged main two days later", () => {
    expect(day(addedOn(dir, "pre", "AU", F))).toBe("2026-10-18");
    expect(day(shipMerge(dir, "pre", "AU", F))).toBe("2026-10-16");
  });

  it.skipIf(!ok)("is none on the region's own branch", () => {
    expect(shipMerge(dir, "au", "AU", F)).toBeNull();
  });
});

/**
 * The guard on the guard: a scratch history built while GIT_DIR, GIT_WORK_TREE and GIT_INDEX_FILE point at another
 * repository — the environment that rewrote the real checkout's main on 20 Oct 2026 — leaves that repository exactly as it
 * was, and is built, and read, in its own directory.
 */
describe("the scratch history, with git's variables pointing at another repository", () => {
  it("leaves that repository untouched, and is built and read in its own directory", (ctx) => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "first-read-other-"));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "first-read-named-"));
    const saved = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE };
    const g = (args: string[], env = gitEnv()) =>
      execFileSync("git", ["-c", "user.name=o", "-c", "user.email=o@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], {
        cwd: other,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env,
      }).trim();
    try {
      try {
        g(["init", "-q", "-b", "main"]);
      } catch {
        ctx.skip(); // no git here: nothing to show
      }
      fs.writeFileSync(path.join(other, "keep.txt"), "keep\n");
      g(["add", "keep.txt"]);
      g(["commit", "-q", "-m", "the other repository"]);
      const state = () => ({
        refs: g(["for-each-ref", "--format=%(refname) %(objectname)"]),
        head: g(["symbolic-ref", "HEAD"]),
        status: g(["status", "--porcelain", "--untracked-files=all"]),
        reflog: g(["reflog", "show", "--all", "--format=%H %gs"]),
        files: fs.readdirSync(other).sort(),
      });
      const before = state();
      const hostile = { GIT_DIR: path.join(other, ".git"), GIT_WORK_TREE: other, GIT_INDEX_FILE: path.join(other, ".git", "index") };
      // The control: with these variables, git run in `dir` reaches the other repository.
      expect(fs.realpathSync(execFileSync("git", ["rev-parse", "--absolute-git-dir"], { cwd: dir, encoding: "utf8", env: { ...process.env, ...hostile } }).trim())).toBe(
        fs.realpathSync(path.join(other, ".git")),
      );
      // Exported, as on 20 Oct: the history is built and read from the process's own environment.
      Object.assign(process.env, hostile);
      scratchHistory(dir, "regions.ts");
      expect(kstDay(shipMerge(dir, "main", "AU", "regions.ts")!.date)).toBe("2026-10-16");
      for (const k of Object.keys(hostile)) delete process.env[k];
      expect(state()).toEqual(before);
      expect(fs.realpathSync(execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: dir, encoding: "utf8", env: gitEnv() }).trim())).toBe(fs.realpathSync(dir));
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      fs.rmSync(other, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
