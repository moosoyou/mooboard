import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { importFixtureRows, nfdhFixtureQuarters } from "../fixtures/importFixture";
import { AU_QUARTERS_SHIPPED } from "../importRules";
import * as chartNow from "../importChart";
import * as rowsNow from "../importRows";
import * as shareNow from "../importShare";
import * as shelfNow from "../importShelf";
import { WIRE_FIRST_MARKETS, fromWire, toWire, type ImportWire } from "../importWire";
import type { ShelfMarketRead, ShelfWindow } from "../overview";

/**
 * Korea's share · the answer and the page code of OTHER releases, read with
 * those releases' own modules — importShare, importChart, importRows and
 * importShelf as `git show <rev>:<path>` holds them, written to a temp dir
 * with everything they import and loaded from there.
 *
 * Main's page code since step 1 maps every block in `markets` through its own
 * list of markets and reads that list's entry unguarded (chartLabel), so an
 * Australian block there throws and blanks the page (r3: an open tab after the
 * release, or a rollback while the edge holds the new answer). importWire
 * serves Australia in `addedMarkets` instead. Both directions are checked:
 *  · their page code on THIS answer, as the route serves it — every block it
 *    maps draws, row by row and point by point, in every shelf state;
 *  · THIS page code (useImports → fromWire) on THEIR answer, as their route
 *    served it — what the edge may still hold after this release.
 * Releases: main as live (fca5e06: step 2 as shipped on 20 Oct 2026 in
 * c395336, plus a test-only fix, 5ec2b1c, and Silicon2's universe change —
 * none of them touching these modules or what they import; the page code this
 * answer meets first) and
 * step 1 (bf92c37), still open in a tab loaded before step 2 shipped. (Step
 * 2's earlier head, 92a8c1f, never went live; its four modules are
 * byte-identical to c395336's.) Where git or a revision is missing (a
 * tarball, a shallow clone) there is nothing to load, and the case is skipped.
 */

const ROOT = path.resolve(__dirname, "../../..");
const RELEASES = [
  { rev: "fca5e06", name: "main, step 2 (live)" },
  { rev: "bf92c37", name: "main, step 1 (a tab opened before step 2 shipped)" },
] as const;
const ENTRIES = ["lib/kbeauty/importShare.ts", "lib/kbeauty/importChart.ts", "lib/kbeauty/importRows.ts", "lib/kbeauty/importShelf.ts"];
const WIDTHS = [288, 375, 640, 1280];

function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
  } catch {
    return null;
  }
}

/**
 * `entries` at `rev` and every module they import, relative or through `@/`, written under a fresh temp dir — each `@/`
 * specifier rewritten relative, so nothing resolves into THIS tree. Null when the revision is not here.
 */
function checkout(rev: string): string | null {
  const listed = git(["ls-tree", "-r", "--name-only", rev, "lib"]);
  if (!listed) return null;
  const files = new Set(listed.split("\n"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `kb-imports-${rev}-`));
  const done = new Set<string>();
  const todo = [...ENTRIES];
  while (todo.length) {
    const file = todo.pop()!;
    if (done.has(file)) continue;
    done.add(file);
    const src = git(["show", `${rev}:${file}`]);
    if (src == null) throw new Error(`${rev}:${file} not readable`);
    const out = src.replace(/((?:import|export)\s+(?:type\s+)?[^'"]*?from\s+)(["'])([^"']+)\2/g, (whole, head: string, q: string, spec: string) => {
      if (!spec.startsWith(".") && !spec.startsWith("@/")) return whole;
      const base = spec.startsWith("@/") ? spec.slice(2) : path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
      const hit = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((f) => files.has(f));
      if (!hit) throw new Error(`${rev}:${file} imports ${spec}, not found`);
      todo.push(hit);
      let rel = path.posix.relative(path.posix.dirname(file), hit.replace(/\.tsx?$/, ""));
      if (!rel.startsWith(".")) rel = `./${rel}`;
      return `${head}${q}${rel}${q}`;
    });
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), out);
  }
  return dir;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- another release's modules: their types are not this tree's. */
interface Mods {
  share: any;
  chart: any;
  rows: any;
  shelf: any;
}
const NOW: Mods = { share: shareNow, chart: chartNow, rows: rowsNow, shelf: shelfNow };

/** What a page's ImportSharePanel imports from the four modules, as its source at that release says — values only, never types. */
function panelCalls(src: string): string[] {
  const names: string[] = [];
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/lib\/kbeauty\/(importChart|importShare|importRows|importShelf)"/g))
    for (const n of m[1].split(",").map((x) => x.trim()))
      if (n && !n.startsWith("type ")) names.push(n);
  return names;
}
/** Everything `drawBlock` and `drawBoard` call or read: a panel importing anything else from the four modules fails the check below. */
const COVERED = new Set([
  "CHART_H",
  "OTHER_DASH",
  "chartLabel",
  "hasImportChart",
  "importChartLayout",
  "othersKey",
  "readout",
  "readouts",
  "stepPoint",
  "windowKey",
  "pctText",
  "blockRows",
  "hasWeightRow",
  "listSep",
  "AMAZON_ROW_LABEL",
  "AMAZON_ROWS_NOTE",
  "amazonChange",
  "amazonLevelParts",
]);

const win = (from: string, to: string, k: number, days = 7): ShelfWindow => ({ from, to, days, k, bare: 0 });
function store(market: string): ShelfMarketRead {
  return {
    market,
    label: market,
    latest: { date: "2026-10-16", k: 17, kt: 10, bare: 0 },
    coverage: { read: 70, span: 70, low: false },
    lagDays: 0,
    change: { delta: 2.1, why: null, detail: null, caution: false, now: win("2026-10-10", "2026-10-16", 17.3), then: win("2026-09-10", "2026-09-16", 15.2) },
    turnovers: { dates: [], after: null },
    brands: [],
  };
}
const SHELF = [{ state: "pending" }, { state: "failed" }, { state: "read", markets: ["US", "UK", "DE", "FR", "ES", "JP", "AU"].map(store), events: [] }];

/**
 * One block as the page's MarketBlock, ShareChart and BlockRows draw it: every string they print, every chart point at
 * every width (its readout, its y, both arrow keys), and rows B, C and D in every shelf state.
 */
function drawBlock(mods: Mods, m: any): string[] {
  const out: string[] = [];
  const share = mods.share.pctText(m.latest.korea);
  out.push(...m.title.split(" · "), m.text.figure.slice(share.length), m.text.rank, m.text.change ?? "", m.text.longRun ?? "", m.text.readsAs.join(" "), m.notice ?? "", m.subLine ?? "");
  if (mods.chart.hasImportChart(m)) {
    out.push(...mods.chart.readouts(m), mods.chart.chartLabel(m), mods.chart.windowKey(m), mods.chart.othersKey(m) ?? "");
    for (const w of WIDTHS) {
      const geo = mods.chart.importChartLayout(m, w);
      geo.points.forEach((p: any, i: number) => {
        out.push(mods.chart.readout(m, p.point));
        for (const v of [p.point.korea, ...p.point.others]) expect(Number.isFinite(geo.y(v))).toBe(true);
        mods.chart.stepPoint(geo, i, -1);
        mods.chart.stepPoint(geo, i, 1);
      });
      out.push(...geo.ticks.map((t: any) => t.text), ...geo.endLabels.map((l: any) => l.text), ...geo.yearLabels.map((l: any) => l.text), ...geo.rankLabels.map((l: any) => l.text));
      if (geo.windowLabel) out.push(geo.windowLabel.text);
      if (geo.windowRank) out.push(geo.windowRank.text);
      expect(geo.zones.length).toBe(geo.points.length);
    }
  }
  for (const shelf of SHELF) {
    const r = mods.rows.blockRows(m, shelf);
    if (!r) continue;
    if (r.fell) out.push(r.fell.label, r.fell.readsAs ?? "", ...r.fell.spans.flatMap((f: any) => [f.head, ...f.items.map((it: string, i: number) => `${mods.rows.listSep(i, f.items.length)}${it}`)]));
    if (r.weight) out.push(r.weight.label, r.weight.text, r.weight.tail, r.weight.shares, ...r.weight.textPhrases.map((p: any) => p.text), ...r.weight.sharesPhrases.map((p: any) => p.text));
    if (r.amazon) {
      for (const l of r.amazon.lines) {
        const level = mods.shelf.amazonLevelParts(l);
        const c = mods.shelf.amazonChange(l);
        out.push(mods.shelf.AMAZON_ROW_LABEL, level.lead, level.mean, level.when, level.read ?? "", c?.value ?? "", c?.words ?? "");
      }
      out.push(r.amazon.turnover ?? "");
    }
  }
  for (const s of out) expect(typeof s).toBe("string");
  return out;
}

/** The page's Board: the blocks it maps (`data.markets`), and the Method's row-C switches where the page has them. */
function drawBoard(mods: Mods, data: any): string[] {
  if (mods.rows.hasWeightRow) {
    mods.rows.hasWeightRow(data.markets);
    mods.rows.hasWeightRow(data.markets.filter((m: any) => m.reporter === "US"));
  }
  // The header's line on the Amazon rows (a constant, where the page has one), then every block.
  const head = typeof mods.shelf.AMAZON_ROWS_NOTE === "string" ? [mods.shelf.AMAZON_ROWS_NOTE as string] : [];
  return [...head, ...data.markets.flatMap((m: any) => drawBlock(mods, m))];
}

const storeMock = vi.hoisted(() => ({
  readAllImportObs: vi.fn(),
  readImportQtrs: vi.fn(),
  importStoreNotProvisioned: (m: string) => /not configured|not provisioned|does not exist|schema cache|42P01/i.test(m),
}));
vi.mock("@/lib/kbeauty/importStore.supabase", () => storeMock);
beforeEach(() => {
  storeMock.readAllImportObs.mockResolvedValue(importFixtureRows());
  storeMock.readImportQtrs.mockResolvedValue(nfdhFixtureQuarters());
  delete process.env.KB_IMPORTS_FIXTURE;
  delete process.env.KB_IMPORTS_US_FIXTURE;
});

/** This release's answer, exactly as the route serves it from the bank (the fixture rows and quarters standing in for it). */
async function servedNow(): Promise<ImportWire> {
  const { GET } = await import("@/app/api/kbeauty/imports/route");
  const res = await GET();
  expect(res.status).toBe(200);
  return (await res.json()) as ImportWire;
}

describe("the answer on the wire (importWire)", () => {
  it("carries only Japan, the EU-27 and the US in `markets` and Australia in `addedMarkets`; read back, the four in the declared order", async () => {
    const body = await servedNow();
    expect(body.markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US"]);
    expect(body.addedMarkets!.map((m) => m.reporter)).toEqual(["AU"]);
    expect(WIRE_FIRST_MARKETS).toEqual(["JP", "EU27", "US"]);
    // The route passes the fold Australia's quarters only while its history is shown (importRules.AU_QUARTERS_SHIPPED).
    const full = shareNow.buildImportPayload({ rows: importFixtureRows(), quarters: AU_QUARTERS_SHIPPED ? nfdhFixtureQuarters() : [], now: new Date(body.generatedAt), source: "banked", provisioned: true });
    expect(fromWire(body)).toEqual(JSON.parse(JSON.stringify(full)));
    expect(toWire(full).markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US"]);
    // No market at all, or none added: no `addedMarkets` field.
    expect("addedMarkets" in toWire({ ...full, markets: [] })).toBe(false);
    expect("addedMarkets" in toWire({ ...full, markets: full.markets.filter((m) => m.reporter !== "AU") })).toBe(false);
  });

  it("read back, keeps only the markets this code declares, once each, in the declared order — a block a newer answer adds is left out, never thrown on", async () => {
    const body = await servedNow();
    const au = body.addedMarkets![0];
    const stranger = { ...au, reporter: "NZ" } as unknown as shareNow.ImportMarketView;
    const read = fromWire({ ...body, markets: [body.markets[2], ...body.markets.slice(0, 2), stranger], addedMarkets: [stranger, au, au] });
    expect(read.markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US", "AU"]);
    // The chart's label never throws on a market this code does not declare: it takes the figure line's own words.
    expect(chartNow.chartLabel(stranger)).toBe(
      "Korea's share of Australia's make-up and skin-care imports by calendar year, and the latest 12 months. Use the arrow keys to read each year and window.",
    );
    expect(chartNow.chartLabel(au)).toBe(chartNow.chartLabel(stranger));
  });

  it("is what the page reads: useImports reads the answer back through fromWire, and the panel maps the joined markets", () => {
    const hook = fs.readFileSync(path.join(ROOT, "lib/kbeauty/useImports.ts"), "utf8");
    expect(hook).toContain("return fromWire((await res.json()) as ImportWire);");
    const route = fs.readFileSync(path.join(ROOT, "app/api/kbeauty/imports/route.ts"), "utf8");
    expect(route.match(/NextResponse\.json\(payload/g)).toBeNull();
    expect(route.match(/NextResponse\.json\(toWire\(payload\)/g)!.length).toBe(4);
    const panel = fs.readFileSync(path.join(ROOT, "components/kbeauty/ImportSharePanel.tsx"), "utf8");
    expect(panel).toContain("data.markets.map((m) => <MarketBlock key={m.reporter} m={m} shelf={shelf} />)");
    for (const n of panelCalls(panel)) expect(COVERED, `the panel imports ${n}: draw it in drawBlock`).toContain(n);
  });

  it("this page code draws every block of this answer, Australia's included, in every shelf state", async () => {
    const data = fromWire(await servedNow());
    const out = drawBoard(NOW, data);
    expect(out).toContain("Korea's share of Australia's make-up and skin-care imports by calendar year, and the latest 12 months. Use the arrow keys to read each year and window.");
  });
});

for (const { rev, name } of RELEASES) {
  const dir = git(["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]) ? checkout(rev) : null;
  describe.skipIf(!dir)(`${name} — ${rev}`, () => {
    let old: Mods;
    beforeAll(async () => {
      const load = (f: string) => import(/* @vite-ignore */ path.join(dir!, f));
      const [share, chart, rows, shelf] = await Promise.all(ENTRIES.map(load));
      old = { share, chart, rows, shelf };
    });
    afterAll(() => fs.rmSync(dir!, { recursive: true, force: true }));

    it("is that release's code, not this tree's: it declares no Australia", () => {
      expect(old.share.IMPORT_MARKETS.map((d: any) => d.reporter)).toEqual(["JP", "EU27", "US"]);
      expect(old.share).not.toBe(shareNow);
      // Everything its panel imports from the four modules is drawn below.
      const panel = git(["show", `${rev}:components/kbeauty/ImportSharePanel.tsx`])!;
      expect(panel).toContain("data.markets.map((m) => <MarketBlock key={m.reporter} m={m} shelf={shelf} />)");
      expect(panel).not.toContain("addedMarkets");
      for (const n of panelCalls(panel)) expect(COVERED, `${rev}'s panel imports ${n}`).toContain(n);
    });

    it("its page code draws every block of THIS answer as served — Japan, the EU-27 and the US, every row, every point, every shelf state — and never meets Australia", async () => {
      const body = await servedNow();
      expect(body.markets.every((m) => old.share.IMPORT_MARKETS.some((d: any) => d.reporter === m.reporter))).toBe(true);
      const out = drawBoard(old, body);
      expect(out.join(" ")).not.toMatch(/Australia/);
      // The same figures this code prints for those blocks.
      for (const m of body.markets) expect(old.chart.readouts(m)).toEqual(chartNow.readouts(m));
    });

    it("the control: Australia's block in `markets`, as the branch served it before importWire, throws in its page code — the crash this layout prevents", async () => {
      const body = await servedNow();
      const au = body.addedMarkets![0];
      expect(() => drawBlock(old, au)).toThrow(TypeError);
      expect(() => drawBoard(old, { ...body, markets: [...body.markets, au] })).toThrow(/figureOf/);
    });

    it("THIS page code draws every block of ITS answer, as its route served it from the same bank (Australian rows in it, which it ignored)", async () => {
      // Its route: buildImportPayload over every stored row, then JSON — no quarters, no wire fields.
      const served = JSON.parse(JSON.stringify(old.share.buildImportPayload({ rows: importFixtureRows(), now: new Date("2026-10-19T00:00:00Z"), source: "banked", provisioned: true })));
      expect("addedMarkets" in served).toBe(false);
      const data = fromWire(served);
      expect(data.markets.map((m) => m.reporter)).toEqual(["JP", "EU27", "US"]);
      const out = drawBoard(NOW, data);
      expect(out.length).toBeGreaterThan(100);
      // Row C only where that answer carried a weight: none before step 2.
      const weighed = rowsNow.hasWeightRow(data.markets);
      expect(weighed).toBe(served.markets.some((m: any) => m.weight));
      expect(weighed).toBe(rev !== "bf92c37");
      // Its blocks read as that release drew them: the same readouts.
      for (const m of data.markets) expect(chartNow.readouts(m)).toEqual(old.chart.readouts(m));
    });
  });
}
