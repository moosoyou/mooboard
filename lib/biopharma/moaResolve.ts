import "server-only";
import { formatTargets, type MoaResult, type MoaTargetFact } from "./moaFormat";
import { moaTarget } from "./moaTargets";

/**
 * Server-side target resolution for ANY asset (global scope). Order:
 *   1. Generated files (ChEMBL sync + curated disclosures) — instant, offline.
 *   2. In-memory cache of prior live lookups (per serverless instance).
 *   3. Live ChEMBL (EMBL-EBI) by EXACT name/synonym — no fuzzy, no guessing.
 * Definitive misses are cached as null; transient network failures are NOT
 * cached (so they retry). The disclosure (LLM) tier stays offline/batch — only
 * the free, deterministic ChEMBL tier resolves on demand here.
 */
const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const UA = "Mooboard/1.0 clinical pipeline";
const FETCH_TIMEOUT = 6000;
const CONCURRENCY = 8;
/** Cap live (network) lookups per pipeline so a huge novel pipeline can't blow
 * the request budget; file-hits are free and uncapped. */
const MAX_LIVE_PER_PIPELINE = 120;

const liveCache = new Map<string, MoaResult | null>();
const targetCache = new Map<string, { gene: string | null; prefName: string | null } | null>();
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** Strip CT.gov name noise so ChEMBL exact-match resolves: drop parentheticals
 * and trailing dose strings ("Omecamtiv Mecarbil (OM)" → "Omecamtiv Mecarbil"). */
const clean = (s: string) =>
  s
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+\d[\d.\s,/+-]*\s*(?:mg|mcg|µg|ug|g|ml|iu|units?)\b.*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();

async function getJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, accept: "application/json" }, signal: controller.signal });
    if (!r.ok) return r.status === 404 ? { __empty: true } : null;
    return await r.json();
  } catch {
    return null; // network/timeout → signal "unknown", don't cache as a miss
  } finally {
    clearTimeout(t);
  }
}

async function resolveMolecule(name: string): Promise<string | null | undefined> {
  const enc = encodeURIComponent(name);
  let networkOk = false;
  for (const filter of [`pref_name__iexact=${enc}`, `molecule_synonyms__molecule_synonym__iexact=${enc}`]) {
    const j = await getJson(`${CHEMBL}/molecule?${filter}&format=json&limit=1`);
    if (j === null) continue; // transient
    networkOk = true;
    const m = (j as { molecules?: { molecule_chembl_id?: string }[] })?.molecules?.[0];
    if (m?.molecule_chembl_id) return m.molecule_chembl_id;
  }
  return networkOk ? null : undefined; // null = definitive miss, undefined = transient
}

async function targetInfo(id: string) {
  if (targetCache.has(id)) return targetCache.get(id)!;
  const j = await getJson(`${CHEMBL}/target/${id}?format=json`);
  if (j === null) return null;
  const comps = (j as { target_components?: { target_component_synonyms?: { syn_type?: string; component_synonym?: string }[] }[]; pref_name?: string }) ?? {};
  let gene: string | null = null;
  for (const c of comps.target_components ?? []) {
    for (const s of c.target_component_synonyms ?? []) {
      if (s.syn_type === "GENE_SYMBOL" && s.component_synonym) { gene = s.component_synonym; break; }
    }
    if (gene) break;
  }
  const info = { gene, prefName: comps.pref_name ?? null };
  targetCache.set(id, info);
  return info;
}

async function liveChembl(name: string): Promise<MoaResult | null | undefined> {
  const id = await resolveMolecule(name);
  if (id === undefined) return undefined; // transient
  if (!id) return null;
  const j = await getJson(`${CHEMBL}/mechanism?molecule_chembl_id=${id}&format=json`);
  if (j === null) return undefined;
  const mechs = (j as { mechanisms?: { target_chembl_id?: string; mechanism_of_action?: string; action_type?: string }[] })?.mechanisms ?? [];
  const facts: MoaTargetFact[] = [];
  const seen = new Set<string>();
  for (const m of mechs) {
    const ti = m.target_chembl_id ? await targetInfo(m.target_chembl_id) : null;
    const key = ti?.gene ?? ti?.prefName ?? m.target_chembl_id ?? "";
    if (!key || seen.has(key)) continue;
    seen.add(key);
    facts.push({ gene: ti?.gene ?? null, prefName: ti?.prefName ?? m.mechanism_of_action ?? null, actionType: m.action_type ?? null });
  }
  const label = formatTargets(facts);
  return label ? { label, source: "chembl" } : null;
}

/** Resolve one asset's target. Files → in-memory → live ChEMBL, trying both the
 * raw name and a cleaned form (parentheticals/dose stripped). `budget` caps live
 * lookups; file/cache hits are free regardless of budget. */
async function resolveOne(name: string, budget: { live: number }): Promise<MoaResult | null> {
  const cleaned = clean(name);
  const cands = cleaned && cleaned.toLowerCase() !== name.toLowerCase() ? [name, cleaned] : [name];

  for (const cand of cands) {
    const fromFile = moaTarget(cand);
    if (fromFile) return fromFile;
  }
  const key = norm(name);
  if (liveCache.has(key)) return liveCache.get(key)!;

  let sawTransient = false;
  for (const cand of cands) {
    if (budget.live <= 0) break; // over budget this request; retry next cache window
    budget.live -= 1;
    const live = await liveChembl(cand);
    if (live === undefined) { sawTransient = true; continue; } // transient — keep trying
    if (live) { liveCache.set(key, live); return live; }
    // definitive miss for this candidate → try the next
  }
  if (!sawTransient) liveCache.set(key, null); // all candidates definitively missed
  return null;
}

/** Resolve targets for a list of asset names with bounded concurrency. */
export async function resolveTargets(names: string[]): Promise<Map<string, MoaResult | null>> {
  const out = new Map<string, MoaResult | null>();
  const budget = { live: MAX_LIVE_PER_PIPELINE };
  let i = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (i < names.length) {
      const name = names[i++];
      try {
        out.set(name, await resolveOne(name, budget));
      } catch {
        out.set(name, null);
      }
    }
  });
  await Promise.all(workers);
  return out;
}
