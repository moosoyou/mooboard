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

/**
 * Wall-clock ceiling on live lookups for one call.
 *
 * WHY A COUNT CAP IS NOT ENOUGH. MAX_LIVE_PER_PIPELINE bounds how MANY network
 * lookups happen, not how LONG they take, so its real cost is a function of
 * ChEMBL's latency — which is not ours to control. Measured 2026-08-12 with
 * EMBL-EBI degraded to ~1.7–4.8s per call (normally ~300ms): 354ms per name, so
 * the 120-lookup budget alone came to ~42s against the pipeline route's 30s
 * maxDuration. Every /api/biopharma/pipeline request 504'd, for every symbol.
 *
 * The failure was silent by design and that is what made it bad: pipeline.ts
 * wraps this call in a try/catch commented "never fails the pipeline", but
 * nothing ever threw. It simply took too long, and the ROUTE died around it —
 * an optional enrichment taking out the required trial data, which CT.gov had
 * already returned in ~1.4s.
 *
 * So the bound has to be time, not count. Past the deadline no new live lookup
 * starts and no in-flight one outlives it; the free file/cache tier keeps
 * resolving every remaining name, because that tier is offline and costs
 * nothing. The result degrades to "some assets show area only" — which is
 * exactly how the matrix already renders an asset with no verified target.
 */
const LIVE_DEADLINE_MS = 8000;

/**
 * CIRCUIT BREAKER over live ChEMBL.
 *
 * The deadline stops a slow upstream from killing the route, but it does not
 * stop us PAYING for it. Measured 2026-08-21, EMBL-EBI was answering in ~6.5s
 * against the 6s per-request timeout: every lookup aborted, every request burned
 * its full 8s live budget, and the targets all came from the offline snapshot
 * anyway. Eight seconds of latency for nothing, on every pipeline request, for
 * days.
 *
 * Lowering the budget would have fixed the symptom and given up the live tier
 * permanently — it would still be switched off after ChEMBL recovered, and
 * nobody would think to turn it back on. So instead: after a run of consecutive
 * upstream failures the breaker opens and live lookups are skipped outright,
 * making requests fast while the upstream is unusable. After the cooldown one
 * lookup goes through as a probe; if it lands, the breaker closes and full
 * enrichment resumes on its own.
 *
 * A skipped lookup is NOT a miss. It flows through the same `skipped` path as an
 * exhausted budget, so nothing is cached as "definitively has no target" — an
 * outage must never leave permanent holes in the map behind it.
 */
const BREAKER_TRIP_AFTER = 4;
const BREAKER_COOLDOWN_MS = 5 * 60_000;

const breaker = { consecutiveFailures: 0, openedAt: 0 };

/** True while live lookups should be skipped. Transitions to half-open (returns
 *  false, letting one probe through) once the cooldown has elapsed. */
function breakerIsOpen(now = Date.now()): boolean {
  if (!breaker.openedAt) return false;
  if (now - breaker.openedAt >= BREAKER_COOLDOWN_MS) {
    breaker.openedAt = 0;
    breaker.consecutiveFailures = 0;
    return false;
  }
  return true;
}

/** `reachedUpstream` = ChEMBL answered at all, including a 4xx. Only a timeout
 *  or network error counts against the breaker — a 404 is a real answer. */
function recordLiveOutcome(reachedUpstream: boolean): void {
  if (reachedUpstream) {
    breaker.consecutiveFailures = 0;
    breaker.openedAt = 0;
    return;
  }
  breaker.consecutiveFailures += 1;
  if (breaker.consecutiveFailures >= BREAKER_TRIP_AFTER) breaker.openedAt = Date.now();
}

/** Observability + test reset. The breaker is per serverless instance, like the
 *  live cache, so this reports one instance's view rather than a global truth. */
export function liveBreakerState(): { open: boolean; consecutiveFailures: number } {
  return { open: breakerIsOpen(), consecutiveFailures: breaker.consecutiveFailures };
}
export function resetLiveBreaker(): void {
  breaker.consecutiveFailures = 0;
  breaker.openedAt = 0;
}

/** Shared per-call state: how many live lookups remain, and when live work must
 *  stop. `deadline` is an absolute epoch ms so every concurrent worker honours
 *  the same instant. */
interface LiveBudget {
  live: number;
  deadline: number;
}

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

async function getJson(url: string, deadline: number): Promise<unknown | null> {
  // Clamp the per-request timeout to whatever is left of the call's budget, so a
  // fetch started just under the deadline cannot run FETCH_TIMEOUT past it.
  const remaining = deadline - Date.now();
  if (remaining <= 0) return null; // treated as transient — never cached as a miss
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), Math.min(FETCH_TIMEOUT, remaining));
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, accept: "application/json" }, signal: controller.signal });
    // Any HTTP answer means the upstream is alive, even a 4xx — that is a fact
    // about the query, not about ChEMBL being reachable.
    recordLiveOutcome(true);
    if (!r.ok) return r.status === 404 ? { __empty: true } : null;
    return await r.json();
  } catch {
    recordLiveOutcome(false); // timeout or network error — this is what trips it
    return null; // signal "unknown", don't cache as a miss
  } finally {
    clearTimeout(t);
  }
}

async function resolveMolecule(name: string, deadline: number): Promise<string | null | undefined> {
  const enc = encodeURIComponent(name);
  let networkOk = false;
  for (const filter of [`pref_name__iexact=${enc}`, `molecule_synonyms__molecule_synonym__iexact=${enc}`]) {
    const j = await getJson(`${CHEMBL}/molecule?${filter}&format=json&limit=1`, deadline);
    if (j === null) continue; // transient
    networkOk = true;
    const m = (j as { molecules?: { molecule_chembl_id?: string }[] })?.molecules?.[0];
    if (m?.molecule_chembl_id) return m.molecule_chembl_id;
  }
  return networkOk ? null : undefined; // null = definitive miss, undefined = transient
}

async function targetInfo(id: string, deadline: number) {
  if (targetCache.has(id)) return targetCache.get(id)!;
  const j = await getJson(`${CHEMBL}/target/${id}?format=json`, deadline);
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

async function liveChembl(name: string, deadline: number): Promise<MoaResult | null | undefined> {
  const id = await resolveMolecule(name, deadline);
  if (id === undefined) return undefined; // transient
  if (!id) return null;
  const j = await getJson(`${CHEMBL}/mechanism?molecule_chembl_id=${id}&format=json`, deadline);
  if (j === null) return undefined;
  const mechs = (j as { mechanisms?: { target_chembl_id?: string; mechanism_of_action?: string; action_type?: string }[] })?.mechanisms ?? [];
  const facts: MoaTargetFact[] = [];
  const seen = new Set<string>();
  for (const m of mechs) {
    const ti = m.target_chembl_id ? await targetInfo(m.target_chembl_id, deadline) : null;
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
async function resolveOne(name: string, budget: LiveBudget): Promise<MoaResult | null> {
  const cleaned = clean(name);
  const cands = cleaned && cleaned.toLowerCase() !== name.toLowerCase() ? [name, cleaned] : [name];

  // Tier 1 — generated files. Offline and free, so it runs for every name no
  // matter how exhausted the live budget is.
  for (const cand of cands) {
    const fromFile = moaTarget(cand);
    if (fromFile) return fromFile;
  }
  const key = norm(name);
  if (liveCache.has(key)) return liveCache.get(key)!;

  let sawTransient = false;
  let skipped = false;
  for (const cand of cands) {
    // Out of lookups, or out of time. Either way this name was never actually
    // checked, so it must not be recorded as an answer.
    if (budget.live <= 0 || Date.now() >= budget.deadline || breakerIsOpen()) {
      skipped = true;
      break;
    }
    budget.live -= 1;
    const live = await liveChembl(cand, budget.deadline);
    if (live === undefined) { sawTransient = true; continue; } // transient — keep trying
    if (live) { liveCache.set(key, live); return live; }
    // definitive miss for this candidate → try the next
  }
  // Cache a null ONLY when every candidate was genuinely checked and genuinely
  // missed. Previously the budget-exhausted break fell through to this line with
  // sawTransient still false, so the first over-budget name — and every name
  // after it — was cached as "definitively has no target" for the life of the
  // instance. The comment above the break said "retry next cache window"; the
  // code made sure it never would. The deadline hits that same path far more
  // often, which would have turned a slow ChEMBL into permanently blank targets.
  if (!sawTransient && !skipped) liveCache.set(key, null);
  return null;
}

/**
 * Resolve targets for a list of asset names, bounded in BOTH count and time.
 *
 * `deadlineMs` caps how long live ChEMBL work may take; names not reached in
 * time fall back to the file/cache tier and otherwise resolve to null, which the
 * matrix renders as "no verified target" — the same as a definitive miss. Pass a
 * larger value from batch contexts (crons, scripts) that are not racing a
 * request timeout.
 */
export async function resolveTargets(
  names: string[],
  opts: { deadlineMs?: number } = {},
): Promise<Map<string, MoaResult | null>> {
  const out = new Map<string, MoaResult | null>();
  const budget: LiveBudget = {
    live: MAX_LIVE_PER_PIPELINE,
    deadline: Date.now() + (opts.deadlineMs ?? LIVE_DEADLINE_MS),
  };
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
