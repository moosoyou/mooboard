import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SLOT_FROM_MIN, SLOT_START_UNTIL_MIN, SLOT_UNTIL_MIN } from "../badgeGate";
import { BADGE_PAUSE_MS, BADGE_TIME_BUDGET_MS } from "../badgeRun";
import { FETCH_TIMEOUT_MS } from "../collector";
import { SUPABASE_FETCH_TIMEOUT_MS } from "@/lib/biopharma/supabaseClient";

/**
 * B9 — source pins for the badge pilot: the schedule, the one request and
 * what it may never carry, the route's gate order and the env it reads, and
 * that nothing public can reach the pilot (an import graph over app/ and
 * components/, and a scan for the table names).
 */

const ROOT = path.resolve(__dirname, "../../..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const ROUTE = "app/api/cron/kbeauty-badge/route.ts";
const BADGE_MODULES = fs
  .readdirSync(path.join(ROOT, "lib/kbeauty"))
  .filter((f) => /^badge.*\.ts$/.test(f))
  .map((f) => `lib/kbeauty/${f}`);

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      walk(rel, out);
    } else if (/\.(ts|tsx|mjs|js)$/.test(e.name)) out.push(rel);
  }
  return out;
}

describe("B9 — the schedule", () => {
  const crons = JSON.parse(read("vercel.json")).crons as { path: string; schedule: string }[];

  it("is two entries: the US at 10:00 UTC and Japan at 10:30 UTC, Wednesdays and Saturdays (19:00 / 19:30 KST)", () => {
    expect(crons.filter((c) => c.path.startsWith("/api/cron/kbeauty-badge"))).toEqual([
      { path: "/api/cron/kbeauty-badge?market=US", schedule: "0 10 * * 3,6" },
      { path: "/api/cron/kbeauty-badge?market=JP", schedule: "30 10 * * 3,6" },
    ]);
    expect(crons).toHaveLength(12);
  });

  it("falls inside the slot hours the route and the database hold, and never inside 21:00–23:59 UTC (06:00–08:59 KST, the collector's runs)", () => {
    for (const c of crons.filter((x) => x.path.startsWith("/api/cron/kbeauty-badge"))) {
      const [min, hour, dom, mon, dow] = c.schedule.split(" ");
      const at = Number(hour) * 60 + Number(min);
      expect([dom, mon, dow]).toEqual(["*", "*", "3,6"]);
      expect(at).toBeGreaterThanOrEqual(SLOT_FROM_MIN);
      expect(at).toBeLessThan(SLOT_START_UNTIL_MIN);
      expect(Number(hour) >= 21 && Number(hour) <= 23).toBe(false);
    }
    // Twenty requests at the fixed pause fit the time budget, with each request's timeout.
    expect(19 * BADGE_PAUSE_MS + 20 * 2_000).toBeLessThan(BADGE_TIME_BUDGET_MS);
    // The last iteration after the budget's edge — the attempt, the request and the observation (the store's 15 s
    // timeout on each write; no page is kept, so there is no third write) — then the fixed pause before the budget
    // check that ends the loop, then the end row: all inside maxDuration (251 s of 300), so the end row is never lost to it.
    const maxDuration = Number(/export const maxDuration = (\d+);/.exec(read(ROUTE))![1]);
    expect(maxDuration).toBe(300);
    expect(SUPABASE_FETCH_TIMEOUT_MS).toBe(15_000);
    const worst = BADGE_TIME_BUDGET_MS + 2 * SUPABASE_FETCH_TIMEOUT_MS + FETCH_TIMEOUT_MS + BADGE_PAUSE_MS + SUPABASE_FETCH_TIMEOUT_MS;
    expect(worst).toBe(251_000);
    expect(read("lib/kbeauty/badgeRun.ts")).toContain("180 + 30 + 20 + 6\n * + 15 = 251 s");
    expect(worst).toBeLessThan(maxDuration * 1_000);
    // The gates' and the selection's reads are held to the same budget (the route's deadline), then the end row.
    expect(read(ROUTE)).toContain("const due = startedAt + BADGE_TIME_BUDGET_MS;");
    expect(BADGE_TIME_BUDGET_MS + SUPABASE_FETCH_TIMEOUT_MS).toBeLessThan(maxDuration * 1_000);
    // The latest start, plus the time budget (no request starts after it), is inside the database's slot hours:
    // a late start stands down at gate 4 instead of meeting the database's 11:30 refusal mid-run (a stop, and a halt).
    expect(SLOT_START_UNTIL_MIN * 60_000 + BADGE_TIME_BUDGET_MS).toBeLessThan(SLOT_UNTIL_MIN * 60_000);
    expect(read("scripts/kbeauty-badge-pilot.sql")).toContain("if v_time < time '10:00' or v_time >= time '11:30' then");
    expect(SLOT_UNTIL_MIN).toBe(11 * 60 + 30);
  });
});

describe("B9 — the one request, and what it never carries", () => {
  const sources = [...BADGE_MODULES, ROUTE].map((f) => [f, read(f)] as const);

  it("covers every badge module", () => {
    expect(BADGE_MODULES.sort()).toEqual(
      ["lib/kbeauty/badge.ts", "lib/kbeauty/badgeFetch.ts", "lib/kbeauty/badgeGate.ts", "lib/kbeauty/badgeReport.ts", "lib/kbeauty/badgeRun.ts", "lib/kbeauty/badgeSelect.ts", "lib/kbeauty/badgeStore.supabase.ts"].sort(),
    );
  });

  it("no randomness, no dispatcher or agent, no proxy of any kind, no proxy setting from the environment", () => {
    for (const [f, src] of sources) {
      expect(src, f).not.toMatch(/\bMath\.random\b/);
      expect(src, f).not.toMatch(/\b(dispatcher|agent)\s*:/);
      expect(src, f).not.toMatch(/ProxyAgent|HttpsProxyAgent|undici/);
      expect(src, f).not.toMatch(/process\.env\.\w*PROXY/);
    }
  });

  it("no fetch anywhere in the pilot: exactly one request call, node:https's, in badgeFetch.ts — a GET with the pilot's own headers and a timeout, and nothing else", () => {
    // Node's fetch re-sends a request answered 421 (review round 2): the pilot never calls it.
    for (const [f, src] of sources) expect(src.match(/(?<![\w.$])fetch\s*\(/g) ?? [], f).toEqual([]);
    const calls = sources.flatMap(([f, src]) => [...src.matchAll(/\.request\s*\(/g)].map(() => f));
    expect(calls).toEqual(["lib/kbeauty/badgeFetch.ts"]);
    // The HTTP client modules are imported by badgeFetch.ts alone.
    const importers = sources.filter(([, src]) => /from\s+["'](?:node:)?(?:https?|http2|net|tls|dgram)["']|require\(\s*["'](?:node:)?(?:https?|http2|net|tls)["']/.test(src)).map(([f]) => f);
    expect(importers).toEqual(["lib/kbeauty/badgeFetch.ts"]);
    const src = read("lib/kbeauty/badgeFetch.ts");
    const call = src.slice(src.search(/client\.request\s*\(/));
    const opts = call.slice(0, call.indexOf("(res) =>"));
    expect(opts).toContain('{ method: "GET", headers: { ...headers }, signal }');
    expect(src).toContain("const signal = AbortSignal.timeout(timeoutMs);");
    expect(src).toContain("return requestOnce(url, badgeRequestHeaders(cfg), timeoutMs);");
    expect(src).toMatch(/timeoutMs: number = FETCH_TIMEOUT_MS/);
    // https, or plain http to this machine only (the module's own local test).
    expect(src).toContain('u.protocol === "https:" ? https : u.protocol === "http:" && THIS_MACHINE.has(u.hostname) ? http : null');
    // A 3xx is destroyed unread; nothing in the module follows a Location.
    expect(src).toMatch(/if \(status >= 300 && status < 400\) \{[^}]*res\.destroy\(\);/);
    expect(src).not.toMatch(/headers\.location|\.location\b/);
    // The collector's own fetch keeps its own headers (unchanged by the pilot's decision).
    expect(read("lib/kbeauty/collector.ts")).toMatch(/headers: amazonRequestHeaders\(cfg\),\s*signal: AbortSignal\.timeout\(timeoutMs\)/);
  });

  it("the pilot names itself (owner decision, 27 Oct): User-Agent exactly MooboardBot/1.0 (+https://mooboard.xyz), never the collector's headers, nothing that imitates a browser, no fallback", () => {
    const src = read("lib/kbeauty/badgeFetch.ts");
    expect(src).toContain('export const BADGE_USER_AGENT = "MooboardBot/1.0 (+https://mooboard.xyz)";');
    // The three headers, written out: the bot's name, then the collector's Accept-Language and Accept for that market.
    expect(src).toContain(
      'return {\n    "User-Agent": BADGE_USER_AGENT,\n    "Accept-Language": `${cfg.locale},en;q=0.8`,\n    Accept: "text/html,application/xhtml+xml",\n  };',
    );
    // badgeFetch never imports or calls the collector's headers (its browser User-Agent among them).
    const imports = src.match(/^import[\s\S]*?from\s+["'][^"']+["'];/gm) ?? [];
    expect(imports.filter((i) => /amazonRequestHeaders/.test(i))).toEqual([]);
    expect(src).not.toMatch(/amazonRequestHeaders\s*\(/);
    // No pilot module calls them or carries a User-Agent of its own besides the bot's.
    for (const [f, s] of sources) {
      expect(s, f).not.toMatch(/amazonRequestHeaders\s*\(/);
      expect(s, f).not.toMatch(/Mozilla\/|Chrome\/|AppleWebKit|Safari\/|Gecko\/|Firefox\//);
      expect(s, f).not.toMatch(/["'](?:sec-[\w-]+|dnt|upgrade-insecure-requests)["']\s*:/i);
    }
    expect((src.match(/"User-Agent"/g) ?? []).length).toBe(1);
  });

  it("a fixed pause, never varied; no retry loop around the request", () => {
    expect(BADGE_PAUSE_MS).toBe(6_000);
    const run = read("lib/kbeauty/badgeRun.ts");
    expect(run).toMatch(/await deps\.sleep\(BADGE_PAUSE_MS\)/);
    expect((run.match(/deps\.fetchPage\(/g) ?? []).length).toBe(1);
    expect((run.match(/deps\.sleep\(/g) ?? []).length).toBe(1);
  });
});

describe("B9 — the route: its gates in order, and the env it reads", () => {
  const src = read(ROUTE);

  it("checks auth first, then VERCEL_ENV === 'production', then KB_BADGE_PILOT", () => {
    const auth = src.indexOf("process.env.CRON_SECRET");
    const prod = src.indexOf('process.env.VERCEL_ENV !== "production"');
    const pilot = src.indexOf('process.env.KB_BADGE_PILOT !== "on"');
    expect(auth).toBeGreaterThan(0);
    expect(prod).toBeGreaterThan(auth);
    expect(pilot).toBeGreaterThan(prod);
    expect(src).toContain('process.env.VERCEL !== "1"');
    // A runtime-only variable: a production env pulled to a local file does not carry it.
    const region = src.indexOf("!process.env.VERCEL_REGION");
    expect(region).toBeGreaterThan(auth);
    expect(region).toBeLessThan(pilot);
    // `vercel dev` sets VERCEL_REGION to "dev1" (localhost): that is not production either.
    const dev = src.indexOf('process.env.VERCEL_REGION === "dev1"');
    expect(dev).toBeGreaterThan(region);
    expect(dev).toBeLessThan(pilot);
    // Gate 4 before the claim, and the claim before any other store call.
    expect(src.indexOf("slotClock(")).toBeGreaterThan(pilot);
    expect(src.indexOf("await claimRun(")).toBeGreaterThan(src.indexOf("slotClock("));
    for (const call of ["readControl(", "readAttempts(", "readPilotRuns(", "readHaltInputs(", "laneRunsSince(", "refusedMarkets(", "getHistory(", "readLaneDays(", "runSlot("])
      expect(src.indexOf(call), call).toBeGreaterThan(src.indexOf("await claimRun("));
  });

  it("reads no env but CRON_SECRET, VERCEL, VERCEL_ENV, KB_BADGE_PILOT and VERCEL_REGION; the badge modules read none", () => {
    const names = [...src.matchAll(/process\.env(?:\.(\w+)|\[)/g)].map((m) => m[1] ?? "[dynamic]");
    expect([...new Set(names)].sort()).toEqual(["CRON_SECRET", "KB_BADGE_PILOT", "VERCEL", "VERCEL_ENV", "VERCEL_REGION"]);
    for (const f of BADGE_MODULES) expect(read(f), f).not.toMatch(/process\.env/);
  });

  it("takes the market from the query and nothing else: no dry run, no clock, fetch or market override", () => {
    expect([...src.matchAll(/searchParams\.get\("(\w+)"\)/g)].map((m) => m[1])).toEqual(["market"]);
    expect(src).not.toMatch(/dry|searchParams\.(has|entries|keys)/);
    expect(src).toMatch(/export const runtime = "nodejs";/);
    expect(src).toMatch(/export const dynamic = "force-dynamic";/);
    expect(src).toMatch(/export const maxDuration = 300;/);
  });
});

describe("B9 — nothing public reaches the pilot", () => {
  const RESOLVE_EXT = ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.tsx"];
  function resolveImport(from: string, spec: string): string | null {
    let base: string;
    if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
    else if (spec.startsWith(".")) base = path.resolve(path.dirname(path.join(ROOT, from)), spec);
    else return null;
    for (const ext of RESOLVE_EXT) {
      const p = base + ext;
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return path.relative(ROOT, p);
    }
    return null;
  }
  function importsOf(file: string): string[] {
    const src = read(file);
    const specs = [
      ...src.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[^'"`;]*?\s+from\s+)?["']([^"']+)["']/g),
      ...src.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g),
    ].map((m) => m[1]);
    return specs.map((s) => resolveImport(file, s)).filter((x): x is string => !!x);
  }

  it("no file under app/ (but the cron route) or components/ imports a badge module, directly or through anything", () => {
    const entries = [...walk("app"), ...walk("components")].filter((f) => f !== ROUTE && /\.(ts|tsx)$/.test(f));
    expect(entries.length).toBeGreaterThan(20);
    const seen = new Set<string>();
    const queue = [...entries];
    const reached: string[] = [];
    while (queue.length) {
      const f = queue.pop()!;
      if (seen.has(f)) continue;
      seen.add(f);
      if (/^lib\/kbeauty\/badge[^/]*\.ts$/.test(f)) reached.push(f);
      queue.push(...importsOf(f));
    }
    expect(reached).toEqual([]);
    // The walk does reach the board's own modules (it is not vacuous).
    expect(seen.has("lib/kbeauty/history.ts")).toBe(true);
    expect(seen.has("lib/kbeauty/collector.ts")).toBe(true);
    expect(seen.has("lib/kbeauty/shelfStore.supabase.ts")).toBe(true);
  });

  it("the cron route does import them (the walk would see it)", () => {
    expect(importsOf(ROUTE)).toEqual(expect.arrayContaining(["lib/kbeauty/badgeStore.supabase.ts", "lib/kbeauty/badgeFetch.ts", "lib/kbeauty/badgeGate.ts"]));
  });

  it("the tables are named only in the store, the cron route, scripts/ and tests", () => {
    const named = [...walk("app"), ...walk("components"), ...walk("lib")].filter((f) => !f.includes("/__tests__/") && read(f).includes("kb_badge"));
    expect(named).toContain("lib/kbeauty/badgeStore.supabase.ts");
    for (const f of named) expect([ROUTE, "lib/kbeauty/badgeStore.supabase.ts"], f).toContain(f);
  });

  it("no public route under app/api/kbeauty reads the pilot's store, and no component names it", () => {
    for (const f of walk("app/api/kbeauty")) expect(read(f), f).not.toMatch(/badge(Store|Gate|Run|Fetch|Select)|lib\/kbeauty\/badge/);
    for (const f of walk("components")) expect(read(f), f).not.toMatch(/lib\/kbeauty\/badge|kb_badge/);
  });

  it("the private report is read-only: it never requests a product page and never writes", () => {
    const src = read("scripts/kbeauty-badge-report.mjs");
    expect(src).not.toMatch(/badgeFetch|fetchProductPage|(?<![\w.$])fetch\s*\(/);
    expect(src).not.toMatch(/\.(insert|upsert|update|delete|upload|download|remove)\(|claimRun|insertAttempt|endRun|putBadge|readBadgeEvidence/);
    expect(src).toMatch(/never the repo/i);
    // The output path is checked before anything is read.
    const report = src.slice(src.indexOf("async function report("));
    expect(report.indexOf("outsideRepo(")).toBeGreaterThan(0);
    expect(report.indexOf("outsideRepo(")).toBeLessThan(report.indexOf("readControl()"));
    // No page is kept, so none is read, written beside the report or linked: the report file is its only output.
    expect(src.match(/fs\.writeFileSync\(/g) ?? []).toHaveLength(1);
    expect(src).toContain("fs.writeFileSync(out, html);");
    expect(src).not.toMatch(/mkdirSync|evidence/);
  });
});
