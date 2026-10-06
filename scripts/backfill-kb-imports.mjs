/**
 * Backfill the import-share bank (kb_import_obs) — Japan 2015 on, from the
 * Ministry of Finance files on e-Stat (one listing and one file a year), and
 * the EU-27 2021 on, from ONE Eurostat Comext call. Both keyless: no key, no
 * account. About 25 calls in all, at least 2 s apart per host.
 *
 * Run locally with the Supabase config in .env.local (scripts run under plain
 * node; the npm script's --env-file-if-exists loads it):
 *
 *   npm run backfill:kb-imports -- --dry          read and compare, write NOTHING;
 *                                                 prints the headlines the bank would give
 *   npm run backfill:kb-imports                   Japan 2015 → this year, then the EU-27
 *   npm run backfill:kb-imports -- --only jp --from 2015 --until 2020
 *   npm run backfill:kb-imports -- --verify       read the bank only, print every headline
 *   npm run backfill:kb-imports -- --fixture      no calls, no store: the same headlines from the
 *                                                 captured files under the test fixtures, to compare
 *
 * --dry         every call is made and parsed, and compared with the bank if the
 *               tables exist; nothing is written (not even a run row).
 * --from Y      Japan's first year (default 2015, the first like-for-like year).
 * --until Y     Japan's last year (default this year, KST).
 * --only jp|eu  one source.
 * --force       re-read files already banked.
 * --max-calls N stop after N calls (default 60).
 * --verify      no calls: read kb_import_obs and print each market's figures,
 *               ranks and sentences, as the view will show them.
 * --fixture     no calls and no store: print the same from the public files
 *               captured under lib/kbeauty/__tests__/fixtures/imports. After the
 *               backfill, --verify must match it for every month both hold.
 *
 * RESUMABLE. Every banked Japanese file is named in its run row
 * ("year:statInfId@update-date"), so re-running the same command skips the
 * years already banked and picks up where a throttled or capped run stopped;
 * the writer compares with the bank and writes only what differs, so nothing
 * is ever duplicated. A throttling answer (HTTP 429, 403 or 503) stops the
 * source at once: wait, then re-run.
 *
 * REFUSES TO WRITE until scripts/kbeauty-imports.sql has been run (--dry still
 * works, comparing with an empty bank).
 *
 * The TypeScript modules are loaded through jiti (installed with Tailwind v4's
 * toolchain), so this runs the SAME source parsers, writer and fold as the cron
 * and the read route — nothing here re-implements a rule.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function loadModules() {
  let createJiti;
  try {
    ({ createJiti } = await import("jiti"));
  } catch {
    console.error("jiti is not installed (it ships with Tailwind v4's toolchain) — run `npm install` first.");
    process.exit(1);
  }
  const jiti = createJiti(import.meta.url, {
    alias: { "@": ROOT, "server-only": path.join(ROOT, "test/stubs/server-only.ts") },
  });
  const load = (p) => jiti.import(path.join(ROOT, p));
  return {
    refresh: await load("lib/kbeauty/importRefresh.ts"),
    store: await load("lib/kbeauty/importStore.supabase.ts"),
    share: await load("lib/kbeauty/importShare.ts"),
    fixture: await load("lib/kbeauty/fixtures/importFixture.ts"),
  };
}

function parseArgs(argv) {
  const out = { dry: false, force: false, verify: false, fixture: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry") out.dry = true;
    else if (a === "--force") out.force = true;
    else if (a === "--verify") out.verify = true;
    else if (a === "--fixture") out.fixture = true;
    else if (a === "--from") out.from = Number(argv[++i]);
    else if (a === "--until") out.until = Number(argv[++i]);
    else if (a === "--only") out.only = argv[++i];
    else if (a === "--max-calls") out.maxCalls = Number(argv[++i]);
    else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return out;
}

/** Print each market as the view will show it, and the calendar-year ranks behind the rank trail. */
function printHeadlines(m, rows, label) {
  const payload = m.share.buildImportPayload({ rows, now: new Date(), source: "banked", provisioned: true });
  const byReporter = rows.reduce((a, r) => ((a[r.reporter] = (a[r.reporter] ?? 0) + 1), a), {});
  console.log(`\n${label}: ${rows.length} rows (${Object.entries(byReporter).map(([k, n]) => `${k} ${n}`).join(", ")})`);
  if (!payload.markets.length) console.log("  no market has a full 12-month window");
  for (const v of payload.markets) {
    const pct = (x) => (Math.round(x * 1000) / 10).toFixed(1);
    console.log(`\n  ${v.title}`);
    console.log(`    ${v.text.figure}`);
    console.log(`    ${v.text.rank}${v.text.change ? ` · ${v.text.change}` : ""}`);
    console.log(`    Reads as: ${v.text.readsAs.join(" ")}`);
    console.log(`    others (fixed): ${v.others.map((o, k) => `${o.name} ${pct(v.latest.others[k])}`).join(", ")}`);
    console.log(`    years: ${v.years.map((y) => `${y.label} ${pct(y.korea)} (${y.rank.n})`).join(" · ")}`);
    console.log(`    rank trail: ${v.years.map((y) => y.rank.n).join(" ")} | ${v.latest.rank.n}`);
  }
}

/** A store that reads from `base` (or nothing) and keeps every write in memory — the dry run. */
function memoryStore(base) {
  const written = new Map();
  return {
    written,
    readMonths: async (q) => (base ? base.readMonths(q) : []),
    readRuns: async (limit) => (base ? base.readRuns(limit) : []),
    upsertObs: async (rows) => {
      for (const r of rows) written.set(`${r.source}|${r.reporter}|${r.partner}|${r.period}`, r);
    },
    putRun: async () => {},
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const m = await loadModules();

  if (args.fixture) {
    printHeadlines(m, m.fixture.importFixtureRows(ROOT), "Fixture (captured public files)");
    process.exit(0);
  }
  if (args.verify) {
    const rows = await m.store.readAllImportObs();
    printHeadlines(m, rows, "Bank (kb_import_obs)");
    process.exit(0);
  }

  const kstYear = new Date(Date.now() + 9 * 3_600_000).getUTCFullYear();
  const from = Number.isFinite(args.from) ? args.from : 2015;
  const until = Number.isFinite(args.until) ? args.until : kstYear;
  if (from < 2015 || until > kstYear || until < from) {
    console.error(`--from/--until must satisfy 2015 ≤ from ≤ until ≤ ${kstYear} (got ${from}–${until}); Japan's series is like for like from 2015 only.`);
    process.exit(2);
  }
  if (args.only && !["jp", "eu"].includes(args.only)) {
    console.error(`--only must be jp or eu, got ${args.only}`);
    process.exit(2);
  }

  let ready = false;
  try {
    ready = await m.store.importTablesReady();
  } catch (e) {
    console.error(`The store answered, but not as expected: ${e.message}`);
    process.exit(1);
  }
  if (!ready && !args.dry) {
    console.error("The import tables do not exist yet — run scripts/kbeauty-imports.sql in the Supabase SQL editor first (or pass --dry).");
    process.exit(1);
  }

  const dryStore = args.dry ? memoryStore(ready ? m.store.supabaseImportStore : null) : null;
  const years = [];
  for (let y = from; y <= until; y++) years.push(y);
  const summary = await m.refresh.runImportRefresh({
    store: dryStore ?? m.store.supabaseImportStore,
    jpYears: args.only === "eu" ? [] : years,
    eu: args.only !== "jp",
    force: args.force,
    maxCalls: Number.isFinite(args.maxCalls) && args.maxCalls > 0 ? args.maxCalls : 60,
    log: (line) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`),
  });
  console.log(JSON.stringify(summary, null, 2));
  if (args.dry) console.log(`\nDRY RUN — nothing was written${ready ? "" : " (the tables do not exist yet, so nothing was compared)"}.`);

  if (summary.sources.some((s) => s.status === "throttled")) {
    console.log("\nA source answered as throttled and was stopped. Wait, then re-run the same command — it resumes after the years already banked.");
  }
  try {
    if (dryStore) {
      // The bank as it would be after this run: what is banked now, overlaid with this run's writes.
      const banked = ready ? await m.store.readAllImportObs() : [];
      const merged = new Map(banked.map((r) => [`${r.reporter === "JP" ? "estat" : "comext"}|${r.reporter}|${r.partner}|${r.period}`, r]));
      for (const [k, r] of dryStore.written) merged.set(k, { reporter: r.reporter, partner: r.partner, period: r.period, value: r.value });
      printHeadlines(m, [...merged.values()], "As the bank would be after this run");
    } else {
      printHeadlines(m, await m.store.readAllImportObs(), "Bank (kb_import_obs) after this run");
    }
  } catch (e) {
    console.log(`(headlines skipped: ${e.message})`);
  }
  const failed = summary.storeError || summary.sources.some((s) => s.status === "error" || s.status === "layout_changed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
