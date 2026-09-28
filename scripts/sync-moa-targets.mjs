/**
 * Sync the molecular-target overlay from ChEMBL (EMBL-EBI) — the authoritative,
 * fact-driven source for drug → target → mechanism. Run with the dev server up:
 *
 *   npm run dev            # in another terminal
 *   npm run sync:moa       # or: node scripts/sync-moa-targets.mjs
 *
 * It (1) reads the bio-global-50 universe from lib/presets.ts, (2) pulls each
 * company's trial-derived pipeline assets from our own API, (3) resolves every
 * unique asset against ChEMBL by EXACT name/synonym (never fuzzy — no guessing),
 * and (4) writes lib/biopharma/data/moaTargets.generated.json with full
 * provenance (chembl_id, target gene, action type, mechanism). Unresolved assets
 * are simply omitted — the matrix shows their therapeutic area only, never an
 * invented target.
 */
import fs from "node:fs";
import path from "node:path";
import { IN_FLIGHT_GRACE_MS, LOOKUP_BUDGET_MS, dayWindow, runWithinBudget } from "./sync-moa-budget.mjs";

const APP = process.env.MOOBOARD_URL || "http://localhost:3000";
const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const OUT = path.resolve("lib/biopharma/data/moaTargets.generated.json");
/** Refuse to overwrite the snapshot if a run retains less than this share of the
 *  previously resolved assets — see the retention floor in main(). */
const MIN_RETENTION = 0.75;
/**
 * How many NEW assets one run may resolve.
 *
 * Carry-forward makes the steady state cheap, but the first run after it lands
 * still faces every asset the old rebuild never recorded — ~1,390 of them, which
 * at ChEMBL's current ~6.5s per call would run well past the job's ceiling and
 * fail every morning, banking nothing.
 *
 * So each run takes a bounded bite. Because progress carries forward, the
 * dictionary fills in over a few days instead of racing a timeout it cannot win,
 * and no single run can be too slow to finish. Nothing is lost to the cap — the
 * remainder is simply still unknown next run.
 *
 * A count cannot bound the TIME a run takes, though — a degraded ChEMBL made 400
 * lookups outlast the job anyway. LOOKUP_BUDGET_MS in sync-moa-budget.mjs is the
 * clock that does.
 */
const MAX_NEW_PER_RUN = 400;

const assetKeyOf = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Per-request ceiling. The app-side resolver learned this the hard way when a
 *  degraded EMBL-EBI turned an optional enrichment into a 504; an unbounded
 *  fetch here is the same hazard wearing a cron's clothes. */
const FETCH_TIMEOUT_MS = 20_000;

/** GET JSON. Returns the body; `null` for a definite 404; and `undefined` when
 *  no answer came back after every retry. The last two are different facts —
 *  "ChEMBL has no such record" versus "ChEMBL did not reply" — and anything that
 *  gets carried forward forever must only ever be built from the first.
 *
 *  `signal` is the time budget's: once it aborts, the request in flight is
 *  cancelled and no retry starts, and the answer is `undefined` — no answer,
 *  which is never recorded. */
async function getJson(url, signal, tries = 3) {
  for (let i = 0; i < tries; i++) {
    if (signal?.aborted) return undefined;
    try {
      const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
      const r = await fetch(url, {
        headers: { accept: "application/json" },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {
      /* retry */
    }
    if (signal?.aborted) return undefined;
    await sleep(400 * (i + 1));
  }
  return undefined;
}

/** Run an async fn over items with bounded concurrency. */
async function pool(items, limit, fn) {
  const out = [];
  let i = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Every biopharma preset, unioned.
 *
 * Was hard-coded to `bio-global-50`. The union is currently the SAME 50 symbols
 * — bio-us-bigpharma, bio-large-biotech, bio-europe, bio-japan and bio-china are
 * all subsets of it — so this changes nothing today. It is written this way so
 * that adding a preset, or a name to one, widens the sync automatically instead
 * of silently leaving the new companies unresolved because a string in this
 * script still said "bio-global-50".
 */
function readUniverse() {
  const src = fs.readFileSync(path.resolve("lib/presets.ts"), "utf8");
  const out = new Set();
  for (const m of src.matchAll(/id:\s*"(bio[^"]*)"/g)) {
    const tail = src.slice(m.index + m[0].length);
    const si = tail.indexOf("symbols: [");
    if (si === -1) continue;
    const arr = tail.slice(si, tail.indexOf("]", si));
    for (const s of arr.matchAll(/"([^"]+)"/g)) out.add(s[1]);
  }
  return [...out];
}

// ── ChEMBL resolution (exact-match only) ──────────────────────────────────
const targetCache = new Map();

async function resolveMolecule(name, signal) {
  for (const filter of [
    `pref_name__iexact=${enc(name)}`,
    `molecule_synonyms__molecule_synonym__iexact=${enc(name)}`,
  ]) {
    const j = await getJson(`${CHEMBL}/molecule?${filter}&format=json&limit=1`, signal);
    // No answer is not "no match". Falling through to the synonym filter when
    // the pref_name query got no reply can settle on a different molecule than
    // the pref_name match would have: a synonym can be shared by several
    // molecules and limit=1 takes whichever comes first. A recorded asset is
    // never asked again, so leave the name unknown; the next run asks both.
    if (j === undefined) return null;
    const m = j?.molecules?.[0];
    if (m?.molecule_chembl_id) return m.molecule_chembl_id;
  }
  return null;
}

/** A target's gene and name; `null` when ChEMBL has no such target; and
 *  `undefined` when the lookup FAILED — never cached, so a later molecule in the
 *  same run asks again, and the caller can refuse to record a half-read result. */
async function targetInfo(targetChemblId, signal) {
  if (!targetChemblId) return null;
  if (targetCache.has(targetChemblId)) return targetCache.get(targetChemblId);
  const j = await getJson(`${CHEMBL}/target/${targetChemblId}?format=json`, signal);
  if (j === undefined) return undefined;
  let info = null;
  if (j) {
    const genes = [];
    for (const c of j.target_components ?? []) {
      for (const s of c.target_component_synonyms ?? []) {
        if (s.syn_type === "GENE_SYMBOL" && s.component_synonym) genes.push(s.component_synonym);
      }
    }
    info = { gene: genes[0] ?? null, prefName: j.pref_name ?? null, targetType: j.target_type ?? null };
  }
  targetCache.set(targetChemblId, info);
  return info;
}

/**
 * The molecule's targets — or NULL when the lookup itself failed.
 *
 * A failed lookup is not an empty answer. When its retries ran out, `getJson`
 * used to return the same null as a 404, and this read that as "no mechanisms"
 * and returned [] — and a target lookup that failed the same way was recorded
 * with gene: null. It now returns `undefined` for "no answer", and either
 * lookup failing makes this return null. The caller records empty results on purpose (see RECORD IT EVEN WITH NO
 * MECHANISM), and a recorded asset is never queried again — so one slow
 * morning at EMBL-EBI would become "ChEMBL has no mechanism for this drug",
 * permanently. (Checked against the 2026-09 refresh: all 79 of its empty
 * records are genuine — 78 have no mechanism in ChEMBL, and Autogene
 * Cevumeran's only mechanism has no target, which the loop below skips by
 * design. So nothing was lost yet; this closes the path before it happens.)
 * Returning null leaves the asset unknown, so the next run simply asks again.
 */
async function targetsForMolecule(chemblId, signal) {
  const j = await getJson(`${CHEMBL}/mechanism?molecule_chembl_id=${chemblId}&format=json`, signal);
  if (j === undefined) return null;
  const mechs = j?.mechanisms ?? [];
  const seen = new Set();
  const targets = [];
  for (const m of mechs) {
    const ti = await targetInfo(m.target_chembl_id, signal);
    // One target that could not be read makes the whole answer partial: it
    // would be recorded with gene: null and carried forward for good. Refuse
    // the molecule for this run instead; it stays unknown and is asked again.
    if (ti === undefined) return null;
    const key = ti?.gene ?? ti?.prefName ?? m.target_chembl_id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    targets.push({
      gene: ti?.gene ?? null,
      prefName: ti?.prefName ?? m.mechanism_of_action ?? null,
      actionType: m.action_type ?? null,
      mechanism: m.mechanism_of_action ?? null,
      targetChemblId: m.target_chembl_id ?? null,
    });
  }
  // Deterministic order so unchanged data serializes byte-identically across runs.
  targets.sort(
    (a, b) =>
      (a.gene ?? "~").localeCompare(b.gene ?? "~") ||
      (a.prefName ?? "").localeCompare(b.prefName ?? "") ||
      (a.targetChemblId ?? "").localeCompare(b.targetChemblId ?? ""),
  );
  return targets;
}

async function main() {
  // The time budget's clock starts here, not at the lookups, so a slow pipeline
  // collection is charged against it too — see LOOKUP_BUDGET_MS.
  const startedAt = Date.now();
  const tickers = readUniverse();
  console.log(`Universe: ${tickers.length} companies. Collecting pipeline assets from ${APP} …`);

  // 1. Gather unique asset names across all company pipelines.
  const assets = new Map(); // assetKey -> display name
  await pool(tickers, 4, async (t) => {
    const j = await getJson(`${APP}/api/biopharma/pipeline?symbol=${enc(t)}`);
    const list = j?.pipeline?.assets ?? [];
    for (const a of list) {
      const name = (a.asset ?? "").trim();
      if (name) assets.set(assetKeyOf(name), name);
    }
    console.log(`  ${t}: ${list.length} assets (running total ${assets.size})`);
  });

  const uniqueAssets = [...assets.entries()];
  console.log(`\n${uniqueAssets.length} unique assets. Resolving against ChEMBL …`);

  // 2. CARRY-FORWARD, then resolve only what is new.
  //
  // This file is a dictionary of ChEMBL facts, not a snapshot of today's
  // pipeline. Rebuilding it from scratch every run had three costs: it re-queried
  // ~1,700 assets daily to re-learn what it already knew (7.6 minutes of job time
  // against a 20-minute ceiling, and far worse whenever EMBL-EBI is degraded); it
  // DROPPED assets that had left the active pipeline, even though a resolved
  // target does not stop being true and the compound often reappears under
  // another sponsor; and worst, a bad run could empty the file, because an asset
  // that failed to resolve was simply absent from the rebuild.
  //
  // Carrying forward fixes all three. A run that resolves nothing now changes
  // nothing, which is the correct outcome and needs no retention floor to
  // enforce it. The floor stays anyway, for the REFRESH_ALL path below.
  //
  // REFRESH_ALL=1 discards the carry-forward and re-resolves everything — for
  // when ChEMBL curation has moved on and the dictionary should be rebuilt.
  const refreshAll = !!process.env.REFRESH_ALL;
  let prev = null;
  try {
    prev = JSON.parse(fs.readFileSync(OUT, "utf8")).targets;
  } catch {
    /* first run */
  }
  const records = prev && !refreshAll ? { ...prev } : {};
  const carried = Object.keys(records).length;
  // ROTATE THE WINDOW. A name ChEMBL does not know is never recorded, so it
  // stays unknown — and the list used to come out in pool-completion order,
  // which is neither stable nor fair. Dead ends accumulated at the front and
  // pinned the window: every run spent its lookups on the same unresolvable
  // names, and most of the ~1,390 unknowns were never reached at all. Sorting
  // makes the order stable, and starting each day's window where the day's
  // number puts it walks the whole list over a few runs, so everything that
  // CAN resolve eventually does. A re-run on the same day reuses that day's
  // window, so it is still deterministic. (dayWindow also orders the window so
  // that a run the time budget cuts short does not cut the same names every
  // time — see there.)
  const sortedUnknown = uniqueAssets
    .filter(([key]) => !(key in records))
    .sort(([a], [b]) => a.localeCompare(b));
  const day = Math.floor(Date.now() / 86_400_000);
  const {
    start: windowStart,
    window: unknown,
    deferred,
  } = dayWindow(sortedUnknown, day, MAX_NEW_PER_RUN, ([key]) => key);
  console.log(
    `  carried forward ${carried} known assets; ${sortedUnknown.length} new` +
      (deferred > 0
        ? ` (resolving ${unknown.length} this run from #${windowStart} of the sorted list, ${deferred} deferred to later runs)`
        : "") +
      (refreshAll ? " (REFRESH_ALL: rebuilding from scratch)" : ""),
  );
  let resolved = 0;
  // Only names we do not already know cost network — see CARRY-FORWARD below.
  //
  // Inside the TIME BUDGET (sync-moa-budget.mjs): past it no lookup starts, and
  // any still running at the end of the grace is aborted and dropped. Lookups
  // RETURN what they found instead of writing it into `records` themselves, so
  // that only answers the pool hands back are recorded — one it abandoned can
  // never land in the snapshot, however late it settles.
  const run = await runWithinBudget(
    unknown,
    async ([key, display], signal) => {
      const chemblId = await resolveMolecule(display, signal);
      if (!chemblId) return null;
      const targets = await targetsForMolecule(chemblId, signal);
      // Lookup failed — leave it unknown so the next run retries, rather than
      // recording an outage as a fact.
      if (targets == null) return null;
      // RECORD IT EVEN WITH NO MECHANISM. ChEMBL curates structures long before
      // mechanisms: orforglipron, imlunestrant and olomorasib are all IN ChEMBL
      // with zero mechanism records. Dropping them meant re-querying the same dead
      // ends every run, and losing the one useful fact we had — that the compound
      // is real and which ChEMBL id it is. An empty `targets` renders exactly as
      // before (formatTargets returns null, and pickMoa falls through to the
      // disclosure tier), so the UI is unchanged; what changes is that these are
      // now a listable queue of assets worth a disclosure citation.
      return { key, record: { asset: display, chemblId, targets } };
    },
    {
      concurrency: 8,
      startBy: startedAt + LOOKUP_BUDGET_MS,
      abandonAt: startedAt + LOOKUP_BUDGET_MS + IN_FLIGHT_GRACE_MS,
    },
  );
  for (const { value } of run.results) {
    records[value.key] = value.record;
    if (value.record.targets.length > 0) resolved++;
  }
  const budgetCut = run.deferred + run.abandoned;
  console.log(
    `  ${run.started} of ${unknown.length} lookups started, ${run.results.length} recorded, ` +
      `${((Date.now() - startedAt) / 60_000).toFixed(1)} min in` +
      (budgetCut > 0
        ? ` — TIME BUDGET (${LOOKUP_BUDGET_MS / 60_000} min) reached: ${run.deferred} deferred by the budget, ` +
          `${run.abandoned} abandoned in flight and not recorded; all ${budgetCut} stay unknown for a later run`
        : ""),
  );

  // 3. Write the snapshot — but only if the resolved targets actually changed,
  // so scheduled (daily) runs don't produce no-op commits/redeploys.
  const targets = Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b)));
  if (prev && JSON.stringify(prev) === JSON.stringify(targets)) {
    console.log(`\nNo changes (${Object.keys(targets).length} assets) — snapshot left untouched.`);
    return;
  }

  // RETENTION FLOOR. This script overwrites the snapshot wholesale, and an asset
  // that fails to resolve is simply omitted — so a run against a degraded ChEMBL
  // silently DELETES targets that were previously known. That matters more than
  // it sounds: the app's live-resolution tier is itself bounded by a deadline,
  // so when EMBL-EBI is slow this file is the only tier still working, and a bad
  // run would take it out exactly when it is load-bearing. Measured 2026-08-18,
  // ChEMBL was answering in 6.4s against the app's 6s per-request timeout.
  //
  // A real universe shrinks slowly — trials complete, assets leave the pipeline.
  // A collapse is an upstream failure wearing the costume of a data update. Fail
  // loud and keep the old file; the next run self-heals.
  // Count only entries that actually carry a target: the map now also holds
  // molecules ChEMBL knows without a mechanism, and those must not pad the floor
  // into never firing.
  const withTargets = (m) => Object.values(m).filter((v) => (v.targets ?? []).length > 0).length;
  const prevCount = prev ? withTargets(prev) : 0;
  const nextCount = withTargets(targets);
  const added = prev ? Object.keys(targets).filter((k) => !(k in prev)).length : nextCount;
  const removed = prev ? Object.keys(prev).filter((k) => !(k in targets)).length : 0;
  if (prevCount && nextCount < prevCount * MIN_RETENTION && !process.env.ALLOW_SHRINK) {
    console.error(
      `\nREFUSING TO WRITE: resolved ${nextCount} assets, down from ${prevCount} ` +
        `(${Math.round((nextCount / prevCount) * 100)}% retained, floor ${Math.round(MIN_RETENTION * 100)}%).\n` +
        `This looks like a ChEMBL outage rather than a data change — the existing ` +
        `snapshot is kept. Set ALLOW_SHRINK=1 to override if the drop is genuine.`,
    );
    process.exit(1);
  }
  const payload = {
    _meta: {
      source: "ChEMBL (EMBL-EBI)",
      endpoint: CHEMBL,
      license: "CC BY-SA 3.0",
      syncedAt: new Date().toISOString(),
      universe: `${tickers.length} biopharma tickers (union of bio-* presets)`,
      assetsScanned: uniqueAssets.length,
      assetsResolved: nextCount,
      /** In ChEMBL, but with no curated mechanism — the disclosure-tier queue. */
      assetsKnownNoMechanism: Object.values(targets).filter((v) => (v.targets ?? []).length === 0).length,
    },
    targets,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
  console.log(
    `\n${nextCount} assets carry a target (${resolved} newly resolved this run) ` +
      `(+${added} new, -${removed} gone, ${prevCount} → ${nextCount}` +
      (deferred > 0 ? `, ${deferred} still unresolved for a later run` : "") +
      (budgetCut > 0 ? `, ${budgetCut} cut by the time budget` : "") +
      `) → ` +
      `updated ${path.relative(process.cwd(), OUT)}`,
  );
}

main().then(
  () => {
    // Backstop. An abandoned lookup is aborted, which should end it at once and
    // let the process exit by itself. If anything still holds it open, exit
    // anyway: the snapshot is already written, and a process that sits out the
    // job's timeout gets cancelled before the PR step — banking nothing again.
    // Unref'd, so it never delays a process that was going to exit anyway.
    setTimeout(() => process.exit(0), 30_000).unref();
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
