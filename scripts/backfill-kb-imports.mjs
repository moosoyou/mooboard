/**
 * Backfill the import-share bank (kb_import_obs) — Japan 2015 on, from the
 * Ministry of Finance files on e-Stat (one listing and one file a year), the
 * EU-27 2021 on, from ONE Eurostat Comext call, the US 2010 on, from the
 * Census Bureau's API (one call a year, with CENSUS_API_KEY), and Australia
 * from Jul 2020, from the ABS's monthly import file on the National Freight
 * Data Hub, into kb_import_obs (a HEAD, one byte range for its ZIP directory
 * and, unless that entry is already stored, the entry itself, streamed —
 * ~450 MB — after one call to the ABS's own Data API, whose SITC 553 totals
 * the file must meet, month by month, before any of it is written). Its
 * quarterly history (Jul 2005 – Jun 2020, ~420 MB, into kb_import_qtr) is
 * read only by name, `--only au --part quarterly`, while it is not shown
 * (importRules.AU_QUARTERS_SHIPPED): 4 calls more. Japan, the EU-27 and
 * Australia are keyless. About 46 calls in a plain run (Japan ~24, EU 1,
 * US 17, Australia 4 — 2 once its file is stored), at least 2 s apart per
 * host.
 *
 * Run locally with the Supabase config and CENSUS_API_KEY in .env.local
 * (scripts run under plain node; the npm script's --env-file-if-exists loads
 * it):
 *
 *   npm run backfill:kb-imports -- --dry          read and compare, write NOTHING;
 *                                                 prints the headlines the bank would give
 *   npm run backfill:kb-imports                   Japan 2015 → this year, the EU-27, the US 2010 → this year,
 *                                                 then Australia's monthly file (Jul 2020 on)
 *   npm run backfill:kb-imports -- --only jp --from 2015 --until 2020
 *   npm run backfill:kb-imports -- --verify       read the bank only, print every headline
 *   npm run backfill:kb-imports -- --fixture      no calls, no store: the same headlines from the
 *                                                 captured files under the test fixtures, to compare
 *
 * THE US, ONCE scripts/kbeauty-imports-us.sql HAS BEEN RUN — one command:
 *
 *   npm run backfill:kb-imports -- --only us      the US, 2010 → this year: 17 calls, ~14,300 rows
 *
 * Before that SQL the store's checks refuse a US row: the run stops at its
 * first write, reports the US "not_configured" with the SQL to run, writes
 * nothing (Japan's and the EU-27's rows are never touched) and exits 1.
 * Without CENSUS_API_KEY a plain run skips the US (not_configured, no call)
 * and exits 0 when Japan and the EU-27 succeed; `--only us` exits 1 at once.
 * `--only us --dry` works today: it reads every year from the Census API,
 * writes nothing, and prints the US headline as the bank would give it.
 *
 * AUSTRALIA, ONCE scripts/kbeauty-imports-koreas-share.sql HAS BEEN RUN (it
 * opens the tables to source 'nfdh' and creates kb_import_qtr) — one command:
 *
 *   npm run backfill:kb-imports -- --only au      the monthly NFDH file: ~3,800 rows (Jul 2020 on); --dry first
 *   npm run backfill:kb-imports -- --only au --part quarterly
 *                                                 the quarterly history (Jul 2005 – Jun 2020, ~3,600 rows),
 *                                                 by name only while it is not shown (below)
 *
 * Re-running it downloads nothing while both entries are the ones stored
 * (each named by its date and CRC-32 in the run row); --force re-reads them.
 * Each file's exact duplicate lines are dropped and counted, and its SITC 553
 * FOB sums checked against the ABS Data API's, every month (each quarter
 * against its three months) within [0.99, 1.01], or nothing of that file is
 * written: the run row's note — printed in the summary, --dry included —
 * gives the duplicates dropped per period, the ratio's range and Korea's.
 * The quarterly file fails that check (five quarters of 2006–2009 at
 * 0.989–0.990, importRules.AU_QUARTERS_OUTSIDE), so its history is not shown
 * (importRules.AU_QUARTERS_SHIPPED) and `--only au` reads the monthly file
 * alone, as the cron does (?source=nfdh); `--part quarterly` still reads the
 * quarterly file — and exits 1 on the band — and the rows stored on 19 Oct
 * stay in kb_import_qtr, unread. Once the history is shown, `--only au` reads
 * both files again and exits 1 unless both end read or already stored: one
 * file banked and the other not, for any reason (no answer, a stream cut
 * short, a layout change, a throttle, the call cap), is then a failure, since
 * the board shows no Australian block while its months have no quarters
 * (importBackfillFailed).
 * --verify and --fixture print Australia as the board shows it: with its
 * quarters only while they are shown.
 *
 * WEIGHT, ONCE scripts/kbeauty-imports-koreas-share.sql HAS BEEN RUN (it adds
 * kb_import_obs.kg). Before it every run reads and writes values only, as
 * the cron does, and the closing line says so. After it, each re-read writes
 * the weight beside the value — a row whose value is unchanged is written when
 * its weight is new — so the bank's weights are filled in once, each with
 * --dry first:
 *
 *   npm run backfill:kb-imports -- --only jp --force      Japan 2015 → this year, ~24 calls (every file re-read)
 *   npm run backfill:kb-imports -- --only eu              the EU-27: the one Comext call, now with weight
 *   npm run backfill:kb-imports -- --only us --from 2020 --force --kg
 *                                                 the US weight alone: one HS10 call a year, 2020 → this
 *                                                 year (7 calls), checked against the stored values,
 *                                                 which are not changed; before 2020 none is published
 *
 * --dry         every call is made and parsed, and compared with the bank if the
 *               tables exist; nothing is written (not even a run row). The
 *               summary says so: "dry": true, "upserted": 0, and "toWrite" for
 *               the rows that differ from the bank.
 * --from Y      the first year read, for Japan and the US (default: each
 *               source's first like-for-like year — Japan 2015, the US 2010;
 *               a year before a source's first is not read for it).
 * --until Y     the last year read, for Japan and the US (default this year, KST).
 * --only jp|eu|us|au  one source (au: Australia's monthly file, and its quarterly one only while its
 *               history is shown; --from/--until do not apply).
 * --part monthly|quarterly  with --only au: that one of Australia's files alone — the monthly is
 *               what the cron reads (?source=nfdh); the run then succeeds on that file alone.
 *               Without it, --only au reads the quarterly file too only while its history is
 *               shown (importRules.AU_QUARTERS_SHIPPED).
 * --force       re-read files already banked (and US years already final).
 * --max-calls N stop after N calls (default 60).
 * --kg          with --only us: the HS10 call alone, for weight (no HS4 call);
 *               every year is read, final ones too, as with --force.
 *
 * THE KEY IS NEVER PRINTED. It is read from CENSUS_API_KEY, sent only in the
 * Census API's query string, and cut out of every note and log line
 * (importSource.redactKey); no URL is printed. A key the API does not know
 * (its Invalid Key page) or a query it does not know (HTTP 400 "error: …")
 * stops the US as `refused`, with the reason, and the run exits 1.
 * --verify     no calls: read kb_import_obs and print each market's figures,
 *               ranks and sentences, as the view will show them.
 * --fixture     no calls and no store: print the same from the public files
 *               captured under lib/kbeauty/__tests__/fixtures/imports. After the
 *               backfill, --verify must match it for every month both hold.
 *
 * RESUMABLE. Every banked Japanese file is named in its run row
 * ("year:statInfId@update-date", "…+kg" once read with its weight — a run
 * with weight skips only that form), and every banked US year
 * ("census:year@newest-month"), so re-running the same command skips the
 * Japanese years already banked and the US years no revision can reach any
 * more (importRefresh.censusYearFinal), and picks up where a throttled or
 * capped run stopped;
 * the writer compares with the bank and writes only what differs, so nothing
 * is ever duplicated. A throttling answer (HTTP 429, 403 or 503) stops the
 * source at once: wait, then re-run.
 *
 * REFUSES TO WRITE until scripts/kbeauty-imports.sql has been run (--dry still
 * works, comparing with an empty bank), and the US until
 * scripts/kbeauty-imports-us.sql has been run too.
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
    backfill: await load("lib/kbeauty/importBackfill.ts"),
    store: await load("lib/kbeauty/importStore.supabase.ts"),
    share: await load("lib/kbeauty/importShare.ts"),
    rules: await load("lib/kbeauty/importRules.ts"),
    source: await load("lib/kbeauty/importSource.ts"),
    nfdh: await load("lib/kbeauty/importNfdh.ts"),
    fixture: await load("lib/kbeauty/fixtures/importFixture.ts"),
  };
}

function parseArgs(argv) {
  const out = { dry: false, force: false, verify: false, fixture: false, kg: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry") out.dry = true;
    else if (a === "--force") out.force = true;
    else if (a === "--verify") out.verify = true;
    else if (a === "--fixture") out.fixture = true;
    else if (a === "--kg") out.kg = true;
    else if (a === "--from") out.from = Number(argv[++i]);
    else if (a === "--until") out.until = Number(argv[++i]);
    else if (a === "--only") out.only = argv[++i];
    else if (a === "--part") out.part = argv[++i];
    else if (a === "--max-calls") out.maxCalls = Number(argv[++i]);
    else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return out;
}

/** Print each market as the view will show it, and the calendar-year ranks behind the rank trail. */
function printHeadlines(m, rows, label, quarters = []) {
  const payload = m.share.buildImportPayload({ rows, quarters, now: new Date(), source: "banked", provisioned: true });
  const byReporter = rows.reduce((a, r) => ((a[r.reporter] = (a[r.reporter] ?? 0) + 1), a), {});
  console.log(`\n${label}: ${rows.length} rows (${Object.entries(byReporter).map(([k, n]) => `${k} ${n}`).join(", ")})${quarters.length ? `, ${quarters.length} quarterly rows (AU)` : ""}`);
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
    // Left out for one of the fold's reasons (importShare.weightRow): no change in share shown, or a window without a weight or a positive quantity.
    // Australia has no row C at all: its files' weight is gross and incomplete (importSource.nfdhParser).
    const weightLeftOut = v.reporter === "AU" ? "none (Australia's files carry no usable weight)" : !v.prior ? "left out (Korea's change in share is not shown)" : "left out (a month of either window has no weight for Korea or the total, or a summed value or weight is not positive)";
    console.log(`    value and weight: ${v.weight ? `${v.weight.text} ${v.weight.shares}` : weightLeftOut}`);
    if (v.text.longRun) console.log(`    long-run share: ${v.text.longRun}`);
    if (v.notice) console.log(`    source line: ${v.notice}`);
    // The kilograms behind it, for checking against the sources' own totals: printed here only, never on the view.
    const kgYears = m.share.koreaKgYears(m.share.marketDecl(v.reporter), rows);
    console.log(`    Korea's kg by year (of the total): ${kgYears.length ? kgYears.map((y) => `${y.year} ${(y.korea / 1e6).toFixed(2)}mn of ${(y.total / 1e6).toFixed(2)}mn`).join(" · ") : "none stored"}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const m = await loadModules();

  // Australia's quarters reach the fold only while its history is shown (importRules.AU_QUARTERS_SHIPPED), as in the read route.
  const shown = async (read) => (m.rules.AU_QUARTERS_SHIPPED ? read() : []);
  if (args.fixture) {
    printHeadlines(m, m.fixture.importFixtureRows(ROOT), "Fixture (captured public files)", await shown(() => m.fixture.nfdhFixtureQuarters(ROOT)));
    process.exit(0);
  }
  if (args.verify) {
    const rows = await m.store.readAllImportObs();
    printHeadlines(m, rows, "Bank (kb_import_obs)", await shown(m.store.readImportQtrs));
    process.exit(0);
  }

  const kstYear = new Date(Date.now() + 9 * 3_600_000).getUTCFullYear();
  if (args.only && !["jp", "eu", "us", "au"].includes(args.only)) {
    console.error(`--only must be jp, eu, us or au, got ${args.only}`);
    process.exit(2);
  }
  if (args.kg && args.only !== "us") {
    console.error("--kg is the US weight alone: pass it with --only us.");
    process.exit(2);
  }
  if (args.only === "au" && (Number.isFinite(args.from) || Number.isFinite(args.until))) {
    console.error("--from/--until do not apply to --only au: Australia is two whole files.");
    process.exit(2);
  }
  if (args.part !== undefined && (args.only !== "au" || !["monthly", "quarterly"].includes(args.part))) {
    console.error("--part is monthly or quarterly, with --only au: one of Australia's two files.");
    process.exit(2);
  }
  // Each source's first like-for-like year, from the rules the fold uses.
  const JP_FIRST = Number(m.rules.IMPORT_FIRST_MONTH.JP.slice(0, 4));
  const US_FIRST = Number(m.rules.IMPORT_FIRST_MONTH.US.slice(0, 4));
  const floor = args.only === "jp" ? JP_FIRST : args.only === "eu" ? JP_FIRST : Math.min(JP_FIRST, US_FIRST);
  const from = Number.isFinite(args.from) ? args.from : floor;
  const until = Number.isFinite(args.until) ? args.until : kstYear;
  if (from < floor || until > kstYear || until < from) {
    const why = args.only === "jp" ? "Japan's series is like for like from 2015 only" : "Japan's series starts in 2015, the US's in 2010";
    console.error(`--from/--until must satisfy ${floor} ≤ from ≤ until ≤ ${kstYear} (got ${from}–${until}); ${why}.`);
    process.exit(2);
  }
  const yearsFrom = (first) => {
    const ys = [];
    for (let y = Math.max(from, first); y <= until; y++) ys.push(y);
    return ys;
  };
  const wantUs = !args.only || args.only === "us";
  const censusKey = process.env.CENSUS_API_KEY || undefined;
  if (wantUs && !censusKey) {
    if (args.only === "us") {
      console.error("CENSUS_API_KEY is not set — put it in .env.local (or the environment) to read the US.");
      process.exit(1);
    }
    console.log("CENSUS_API_KEY is not set — the US will be skipped (not_configured).");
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

  const { summary, bankAfter, qtrsAfter, closing } = await m.backfill.runImportBackfill({
    run: {
      dry: args.dry,
      force: args.force,
      jpYears: !args.only || args.only === "jp" ? yearsFrom(JP_FIRST) : [],
      eu: !args.only || args.only === "eu",
      usYears: wantUs ? yearsFrom(US_FIRST) : [],
      au: (!args.only || args.only === "au") && args.part !== "quarterly",
      // The quarterly file by name (--part quarterly), or with the monthly one while its history is shown.
      auQuarterly: (!args.only || args.only === "au") && (args.part === "quarterly" || (args.part === undefined && m.rules.AU_QUARTERS_SHIPPED)),
      maxCalls: Number.isFinite(args.maxCalls) && args.maxCalls > 0 ? args.maxCalls : 60,
      kgOnly: args.kg,
    },
    ready,
    store: m.store.supabaseImportStore,
    readAll: m.store.readAllImportObs,
    readQtrs: m.store.readImportQtrs,
    // No 300 s here: each NFDH entry's download may take half an hour on a slow line (the cron allows NFDH_STREAM_TIMEOUT_MS).
    zipHost: m.nfdh.fetchZipHost(30 * 60_000),
    censusKey,
    log: (line) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m.source.redactKey(line, censusKey)}`),
  });
  console.log(m.source.redactKey(JSON.stringify(summary, null, 2), censusKey));
  console.log(`\n${closing}`);

  if (summary.sources.some((s) => s.status === "throttled")) {
    console.log("\nA source answered as throttled and was stopped. Wait, then re-run the same command — it resumes after the years already banked.");
  }
  try {
    printHeadlines(m, await bankAfter(), args.dry ? "As the bank would be after this run" : "Bank (kb_import_obs) after this run", await shown(qtrsAfter));
  } catch (e) {
    console.log(`(headlines skipped: ${e.message})`);
  }
  // The US with a key but refused by the store (before its SQL) fails the run; without a key it was only skipped.
  process.exit(m.backfill.importBackfillFailed(summary, { dry: args.dry, censusKey }) ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
