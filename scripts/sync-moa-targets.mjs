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

const APP = process.env.MOOBOARD_URL || "http://localhost:3000";
const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const OUT = path.resolve("lib/biopharma/data/moaTargets.generated.json");

const assetKeyOf = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/json" } });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {
      /* retry */
    }
    await sleep(400 * (i + 1));
  }
  return null;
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

function readUniverse() {
  const src = fs.readFileSync(path.resolve("lib/presets.ts"), "utf8");
  const block = src.slice(src.indexOf('id: "bio-global-50"'));
  const arr = block.slice(block.indexOf("symbols: ["), block.indexOf("]", block.indexOf("symbols: [")));
  return [...arr.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

// ── ChEMBL resolution (exact-match only) ──────────────────────────────────
const targetCache = new Map();

async function resolveMolecule(name) {
  for (const filter of [
    `pref_name__iexact=${enc(name)}`,
    `molecule_synonyms__molecule_synonym__iexact=${enc(name)}`,
  ]) {
    const j = await getJson(`${CHEMBL}/molecule?${filter}&format=json&limit=1`);
    const m = j?.molecules?.[0];
    if (m?.molecule_chembl_id) return m.molecule_chembl_id;
  }
  return null;
}

async function targetInfo(targetChemblId) {
  if (!targetChemblId) return null;
  if (targetCache.has(targetChemblId)) return targetCache.get(targetChemblId);
  const j = await getJson(`${CHEMBL}/target/${targetChemblId}?format=json`);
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

async function targetsForMolecule(chemblId) {
  const j = await getJson(`${CHEMBL}/mechanism?molecule_chembl_id=${chemblId}&format=json`);
  const mechs = j?.mechanisms ?? [];
  const seen = new Set();
  const targets = [];
  for (const m of mechs) {
    const ti = await targetInfo(m.target_chembl_id);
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

  // 2. Resolve each asset → ChEMBL molecule → targets.
  const records = {};
  let resolved = 0;
  await pool(uniqueAssets, 5, async ([key, display]) => {
    const chemblId = await resolveMolecule(display);
    if (!chemblId) return;
    const targets = await targetsForMolecule(chemblId);
    if (targets.length === 0) return;
    records[key] = { asset: display, chemblId, targets };
    resolved++;
  });

  // 3. Write the snapshot — but only if the resolved targets actually changed,
  // so scheduled (daily) runs don't produce no-op commits/redeploys.
  const targets = Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b)));
  let prev = null;
  try {
    prev = JSON.parse(fs.readFileSync(OUT, "utf8")).targets;
  } catch {
    /* first run */
  }
  if (prev && JSON.stringify(prev) === JSON.stringify(targets)) {
    console.log(`\nNo changes (${Object.keys(targets).length} assets) — snapshot left untouched.`);
    return;
  }
  const payload = {
    _meta: {
      source: "ChEMBL (EMBL-EBI)",
      endpoint: CHEMBL,
      license: "CC BY-SA 3.0",
      syncedAt: new Date().toISOString(),
      universe: "bio-global-50",
      assetsScanned: uniqueAssets.length,
      assetsResolved: resolved,
    },
    targets,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
  console.log(`\nResolved ${resolved}/${uniqueAssets.length} assets → updated ${path.relative(process.cwd(), OUT)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
