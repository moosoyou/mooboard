/**
 * Fill ChEMBL gaps with LLM web-EXTRACTION of disclosed targets — for brand-new
 * assets whose mechanism is publicly disclosed but not yet catalogued in ChEMBL
 * (e.g. just-opened trials). Run with the dev server up + an Anthropic key:
 *
 *   ANTHROPIC_API_KEY=sk-... npm run sync:moa:disclosures
 *   ANTHROPIC_API_KEY=sk-... MOA_DISCLOSURE_LIMIT=20 npm run sync:moa:disclosures  # small test run
 *
 * Guardrails (zero-fabrication): the model runs a real web search and may report
 * a target ONLY with a direct source URL + a verbatim quote from a reputable
 * disclosure (company pipeline/PR, FDA/EMA label, peer-reviewed paper). No
 * source + quote ⇒ the asset is skipped (stays blank). Output is a SEPARATE
 * provenance tier from ChEMBL — see lib/biopharma/data/moaDisclosures.generated.json,
 * surfaced with a distinct "disclosed" marker in the pipeline matrix.
 *
 * This is the most expensive overlay (one web search per unresolved asset), so
 * it's an offline batch — never in the request path. Re-runs only touch assets
 * not already covered by ChEMBL or a prior disclosure.
 */
import fs from "node:fs";
import path from "node:path";

const APP = process.env.MOOBOARD_URL || "http://localhost:3000";
const ENDPOINT = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const MODEL = process.env.BIOPHARMA_LLM_MODEL?.trim() || "claude-sonnet-4-5-20250929";
const API_KEY = process.env.ANTHROPIC_API_KEY?.trim();
const LIMIT = Number(process.env.MOA_DISCLOSURE_LIMIT || 0) || Infinity;

const CHEMBL_FILE = path.resolve("lib/biopharma/data/moaTargets.generated.json");
const OUT = path.resolve("lib/biopharma/data/moaDisclosures.generated.json");

const assetKeyOf = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Skip names that aren't a single clean asset (dose strings, obvious non-drugs).
const looksLikeAsset = (n) => n.length >= 3 && !/\bmg\b|\bplacebo\b|\bsaline\b|^\d+$/i.test(n);

async function getJson(url, opts, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, opts);
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
      if (![429, 529].includes(r.status) && r.status < 500) {
        console.warn("  http", r.status, await r.text().catch(() => ""));
        return null;
      }
    } catch {
      /* retry */
    }
    await sleep(800 * (i + 1));
  }
  return null;
}

async function pool(items, limit, fn) {
  let i = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

function readUniverse() {
  const src = fs.readFileSync(path.resolve("lib/presets.ts"), "utf8");
  const block = src.slice(src.indexOf('id: "bio-global-50"'));
  const arr = block.slice(block.indexOf("symbols: ["), block.indexOf("]", block.indexOf("symbols: [")));
  return [...arr.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

const SYSTEM = `You identify the molecular target / mechanism of action (MoA) of a drug asset, grounded ONLY in reputable public disclosure.

Rules — accuracy over coverage:
- Run a web search. Report a target ONLY if a reputable source explicitly states it: the developing company's pipeline page or press release, an FDA/EMA label, a peer-reviewed paper, or a ClinicalTrials.gov description.
- You MUST provide the direct source URL and a verbatim quote (copied exactly) from that source that states the target/MoA.
- If the mechanism is not clearly disclosed, or you are uncertain, set found=false. NEVER guess or infer from the drug's name, class, or indication.
- Express the target as concise clinical shorthand (e.g. "GLP-1", "CB1", "CDK4/6", "BCMA×CD3", "HER2 ADC") — the molecular target, without the action verb (inhibitor/agonist).
- Always finish by calling the emit_target tool exactly once.`;

const EMIT_TOOL = {
  name: "emit_target",
  description: "Emit the disclosed molecular target with its source citation, or found=false.",
  input_schema: {
    type: "object",
    properties: {
      found: { type: "boolean", description: "true ONLY if a reputable source explicitly discloses the target/MoA" },
      target: { type: ["string", "null"], description: "concise clinical shorthand for the molecular target, else null" },
      sourceUrl: { type: ["string", "null"], description: "direct URL of the disclosing source" },
      quote: { type: ["string", "null"], description: "verbatim sentence from the source stating the target/MoA" },
    },
    required: ["found", "target", "sourceUrl", "quote"],
  },
};

async function extract(asset, company) {
  const body = {
    model: MODEL,
    max_tokens: 2048,
    temperature: 0,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `Drug asset: "${asset}"${company ? ` (developed by ${company})` : ""}. Find its disclosed molecular target / mechanism of action.`,
      },
    ],
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }, EMIT_TOOL],
  };
  const json = await getJson(ENDPOINT, {
    method: "POST",
    headers: { "x-api-key": API_KEY, "anthropic-version": API_VERSION, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const blocks = Array.isArray(json?.content) ? json.content : [];
  const tool = blocks.find((b) => b?.type === "tool_use" && b?.name === "emit_target");
  return tool?.input ?? null;
}

async function main() {
  if (!API_KEY) {
    console.error("ANTHROPIC_API_KEY not set — aborting (this overlay requires an LLM provider).");
    process.exit(1);
  }
  const resolved = new Set(Object.keys(JSON.parse(fs.readFileSync(CHEMBL_FILE, "utf8")).targets));
  const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")).targets ?? {} : {};

  // Gather the asset universe + a representative sponsor, skipping ChEMBL-covered
  // and already-extracted assets.
  const tickers = readUniverse();
  const assets = new Map(); // key -> { name, company }
  await pool(tickers, 4, async (t) => {
    const j = await getJson(`${APP}/api/biopharma/pipeline?symbol=${enc(t)}`);
    const company = j?.pipeline?.company ?? t;
    for (const a of j?.pipeline?.assets ?? []) {
      const name = (a.asset ?? "").trim();
      const key = assetKeyOf(name);
      if (name && !resolved.has(key) && !existing[key] && looksLikeAsset(name) && !assets.has(key)) {
        assets.set(key, { name, company });
      }
    }
  });

  const todo = [...assets.entries()].slice(0, LIMIT === Infinity ? undefined : LIMIT);
  console.log(`${assets.size} assets uncovered by ChEMBL; extracting ${todo.length} via ${MODEL} …`);

  const records = { ...existing };
  let found = 0;
  await pool(todo, 3, async ([key, { name, company }]) => {
    const r = await extract(name, company);
    if (r?.found && r.target && r.sourceUrl && r.quote) {
      records[key] = {
        asset: name,
        target: String(r.target).trim(),
        sourceUrl: String(r.sourceUrl).trim(),
        quote: String(r.quote).trim(),
        model: MODEL,
      };
      found++;
      console.log(`  ✓ ${name} → ${r.target}`);
    }
  });

  const payload = {
    _meta: {
      source: "Public disclosure (LLM web-extraction)",
      model: MODEL,
      syncedAt: new Date().toISOString(),
      note: "Citation-gated: every entry carries a source URL + verbatim quote. Separate tier from ChEMBL.",
      assetsScanned: todo.length,
      assetsFound: found,
    },
    targets: Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b))),
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");
  console.log(`\nFound ${found}/${todo.length} disclosed targets → ${path.relative(process.cwd(), OUT)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
