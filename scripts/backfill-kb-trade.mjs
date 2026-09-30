/**
 * Backfill Korea Customs exports into kb_trade_obs — ten years by default —
 * and, with --probe, settle the key-day checklist (lib/kbeauty/tradeSource.ts).
 *
 * Run locally with the data.go.kr key in .env.local (or inline, which wins over
 * the file). Scripts run under plain node, which does not read .env.local by
 * itself; the npm script's --env-file-if-exists loads the key and the Supabase
 * config from it. The examples pass the key inline; with it in .env.local,
 * drop the prefix:
 *
 *   DATA_GO_KR_SERVICE_KEY=... npm run backfill:kb-trade -- --probe
 *   DATA_GO_KR_SERVICE_KEY=... npm run backfill:kb-trade
 *   DATA_GO_KR_SERVICE_KEY=... npm run backfill:kb-trade -- --from 2016-09 --max-calls 9000 --concurrency 4
 *   DATA_GO_KR_SERVICE_KEY=... npm run backfill:kb-trade -- --partners WORLD,US --dry
 *
 * --probe       ~10 calls, prints the raw answers (key redacted), writes nothing.
 *               Do this FIRST on key day, and flip the switches in KCS_API.
 * --from P      oldest month (default: 120 months before the newest published).
 * --max-calls N stop after N calls, probes included (default 9000 — the dev
 *               key's quota is 10,000 a day, and the cron needs a few).
 * --concurrency calls in flight (default KCS_API.concurrency).
 * --partners    comma list of partners ("WORLD", ISO-2) — default all.
 * --dry         call and plan, bank nothing.
 *
 * RESUMABLE. The plan skips every window whose cells are all banked already,
 * and the writer skips any cell whose value is unchanged, so re-running the
 * same command after a daily-limit stop (code 22) or --max-calls picks up
 * where it stopped and never duplicates a row.
 *
 * QUOTA ARITHMETIC. Exact mode: 34 lines × 60 partners × 10 windows ≈ 20,400
 * calls for ten years — about three days of a dev key. Once --probe shows a
 * heading expands into its lines and KCS_API.hsQueryMode is "heading": ≈ 3,600,
 * one day.
 *
 * The TypeScript modules are loaded through jiti (installed with Tailwind v4's
 * toolchain) so this script runs the SAME planner, parser and writer as the
 * cron — nothing here re-implements a rule.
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
    refresh: await load("lib/kbeauty/tradeRefresh.ts"),
    store: await load("lib/kbeauty/tradeStore.supabase.ts"),
    source: await load("lib/kbeauty/tradeSource.ts"),
    periods: await load("lib/kbeauty/tradePeriods.ts"),
    codes: await load("lib/kbeauty/tradeCodes.ts"),
  };
}

function parseArgs(argv) {
  const out = { probe: false, dry: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--probe") out.probe = true;
    else if (a === "--dry") out.dry = true;
    else if (a === "--from") out.from = argv[++i];
    else if (a === "--max-calls") out.maxCalls = Number(argv[++i]);
    else if (a === "--concurrency") out.concurrency = Number(argv[++i]);
    else if (a === "--partners") out.partners = argv[++i].split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    else {
      console.error(`unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return out;
}

/** The key-day probe: a handful of calls whose raw answers settle the
 *  checklist. Prints the URL with the key redacted, the status, the head of
 *  the body and what the parser made of it. Banks nothing. */
async function probe(m, key) {
  const { tradeUrl, redactKey, parseTradeXml } = m.source;
  const E = m.periods.expectedLatest(new Date());
  const prev = m.periods.addMonths(E, -1);
  const floor = m.source.KCS_API.historyFloor;
  const cases = [
    ["1, 2, 6, 7: unit, month rows, `year` spelling, paging — World skincare, a full 12-month window (expect 12 month rows)", { partner: "WORLD", hsSgn: "3304991000", from: m.periods.addMonths(E, -11), to: E }],
    ["1: the same line for one country (US)", { partner: "US", hsSgn: "3304991000", from: prev, to: E }],
    ["3: a 4-digit hsSgn — one aggregated line, or every 10-digit line?", { partner: "US", hsSgn: "3304", from: E, to: E }],
    ["3: a 2-digit hsSgn", { partner: "US", hsSgn: "33", from: E, to: E }],
    ["3: a 4-digit hsSgn on the World endpoint", { partner: "WORLD", hsSgn: "3304", from: E, to: E }],
    ["4: NODATA shape — a line and partner that likely did not trade", { partner: "TM", hsSgn: "3303002000", from: E, to: E }],
    ["5: history depth — the documented floor year", { partner: "WORLD", hsSgn: "3304991000", from: floor, to: m.periods.addMonths(floor, 11) }],
    ["5: history depth — a year before it", { partner: "WORLD", hsSgn: "3304991000", from: m.periods.addMonths(floor, -12), to: m.periods.addMonths(floor, -1) }],
    ["partner code: the UK is GB", { partner: "GB", hsSgn: "3304991000", from: E, to: E }],
    ["8: sheet masks before the 2019-10 split", { partner: "WORLD", hsSgn: "3307904000", from: "2019-01", to: "2019-12" }],
  ];
  for (const [label, q] of cases) {
    const url = tradeUrl(q, key);
    console.log(`\n=== ${label}\n${redactKey(url)}`);
    try {
      const t0 = Date.now();
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      const body = await res.text();
      console.log(`HTTP ${res.status} in ${Date.now() - t0} ms, ${body.length} bytes`);
      console.log(body.slice(0, 1500));
      try {
        const parsed = parseTradeXml(body, q.partner);
        const lines = [...new Set(parsed.rows.map((r) => r.hs10))];
        console.log(`parsed: ${parsed.rows.length} rows, ${parsed.droppedNonMonth} non-month rows dropped, lines: ${lines.join(", ") || "none"}`);
        for (const r of parsed.rows.slice(0, 4)) {
          console.log(`  ${r.period} ${r.hs10} value=${r.valueUsd.toLocaleString("en-US")} kg=${r.qtyKg.toLocaleString("en-US")} (${(r.valueUsd / 1e6).toFixed(1)} "mn" if the unit is dollars)`);
        }
      } catch (e) {
        console.log(`parser: ${e.kind ?? "error"} — ${e.message}`);
      }
    } catch (e) {
      console.log(`request failed: ${e}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  console.log(`
Read the answers against the checklist in lib/kbeauty/tradeSource.ts:
  1  World skincare for one month in the hundreds of millions → expDlr is dollars (valueUnit "usd");
     in the hundreds of thousands → thousand USD (valueUnit "thousand_usd").
  2  Any "총계" or other non-month rows? (dropped and counted either way)
  7  The 12-month World answer must hold 12 month rows. Fewer, with a numOfRows/pageNo in the
     body, means the API pages — add paging before banking anything.
  3  If hsSgn=3304 returned several 10-digit hsCd values, set hsQueryMode "heading".
     If it returned one "3304" line, keep "exact".
  4  The NODATA body: empty <items/> is handled; resultCode 03 is handled; anything else — tell the parser.
  5  The first year that returns rows → historyFloor.
  8  Sheet masks before 2019-10 should be empty.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const m = await loadModules();
  const key = m.source.serviceKey();
  if (!key) {
    console.error("DATA_GO_KR_SERVICE_KEY is not set — put it in .env.local or pass it inline: DATA_GO_KR_SERVICE_KEY=... npm run backfill:kb-trade");
    process.exit(1);
  }
  if (args.probe) return probe(m, key);

  if (args.from && !m.periods.isPeriod(args.from)) {
    console.error(`--from must be YYYY-MM, got ${args.from}`);
    process.exit(2);
  }
  const maxCalls = Number.isFinite(args.maxCalls) && args.maxCalls > 0 ? args.maxCalls : 9000;
  const summary = await m.refresh.runTradeRefresh({
    key,
    store: m.store.supabaseTradeStore,
    strategy: "fill",
    from: args.from,
    maxCalls,
    concurrency: Number.isFinite(args.concurrency) && args.concurrency > 0 ? args.concurrency : undefined,
    dry: args.dry,
    partners: args.partners,
    label: "backfill",
    log: (line) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`),
  });
  const { failedKeys, ...rest } = summary;
  console.log(JSON.stringify(rest, null, 2));
  if (failedKeys.length) console.log(`failed (${failedKeys.length}):\n  ${failedKeys.slice(0, 50).join("\n  ")}${failedKeys.length > 50 ? "\n  …" : ""}`);

  if (summary.stoppedBy === "daily_limit" || summary.stoppedBy === "max_calls") {
    console.log(`\nStopped at the quota guard (${summary.stoppedBy}). Re-run the same command tomorrow — it resumes where it stopped.`);
  }

  // Checklist 8: when does each line first show exports? A line that starts
  // after the floor needs a `since` in lib/kbeauty/tradeCodes.ts, or its early
  // months read as unread members instead of a line that did not exist — AND
  // a CODE_SPLITS entry naming the line it was carved from. `since` alone
  // marks only a bucket made entirely of late lines; a bucket or total that
  // also holds older lines would jump when the new line starts, with no break
  // flagged and a YoY computed across it.
  if (!args.dry && summary.publishedThrough) {
    try {
      const cells = await m.store.readTradeCells({ since: m.source.KCS_API.historyFloor, partners: ["WORLD"] });
      const firstShown = new Map();
      for (const c of cells) {
        if (c.value <= 0) continue;
        if (!firstShown.has(c.hs10) || c.period < firstShown.get(c.hs10)) firstShown.set(c.hs10, c.period);
      }
      const oldest = cells.reduce((a, c) => (a == null || c.period < a ? c.period : a), null);
      console.log(`\nFirst month each line shows World exports (oldest banked month: ${oldest ?? "none"}):`);
      for (const code of m.codes.ALL_TRADE_CODES) {
        const first = firstShown.get(code);
        const declared = m.codes.lineOf(code)?.since;
        const flag = first && oldest && first > oldest && first !== declared ? "  ← starts late: declare `since` AND a CODE_SPLITS entry for its predecessor?" : "";
        console.log(`  ${code}  ${first ?? "never"}${declared ? ` (declared since ${declared})` : ""}${flag}`);
      }
    } catch (e) {
      console.log(`(line start report skipped: ${e.message})`);
    }
  }
  process.exit(summary.status === "error" ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
