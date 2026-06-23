import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { NewsItem } from "../../types";
import type { BiopharmaEvent } from "../types";
import { buildEvent } from "../build";
import { BIO_BY_SYMBOL } from "../universe";
import { applyEnrichment, buildPrompt, enrichEvent, getProvider } from "../llm/enrich";
import type { EnrichmentOutput, LlmProvider } from "../llm/types";

const lly = BIO_BY_SYMBOL.get("LLY")!;
const mrk = BIO_BY_SYMBOL.get("MRK")!;

function event(partial: Partial<NewsItem>, entry = lly, sym = "LLY", co = "Eli Lilly"): BiopharmaEvent {
  return buildEvent(
    {
      id: "e1",
      headline: "Headline",
      summary: "",
      source: "Reuters",
      url: "https://example.com/a",
      datetime: 1_700_000_000,
      related: sym,
      ...partial,
    },
    entry,
    sym,
    co,
  );
}

/** A complete, valid LLM output (all fields present, nullable ones may be null). */
function output(over: Partial<EnrichmentOutput> = {}): EnrichmentOutput {
  return {
    eventType: null,
    eventTags: null,
    asset: null,
    diseaseArea: null,
    modality: null,
    dealTerms: null,
    clinicalData: null,
    regulatoryData: null,
    soWhat: {
      whyItMatters: "A regulatory decision shapes market access and timing.",
      whoBenefits: "Eli Lilly and patients in the indication.",
      whoIsHurt: null,
      watchNext: "Watch for the label scope and launch plans.",
    },
    readThrough: null,
    caveats: ["Details beyond the headline are not disclosed."],
    fieldConfidence: null,
    overallConfidence: "medium",
    ...over,
  };
}

const mockProvider = (raw: unknown, spy?: { calls: number }): LlmProvider => ({
  id: "openai",
  model: "gpt-4o-mini",
  async complete() {
    if (spy) spy.calls += 1;
    return raw;
  },
});

describe("getProvider (env-gated)", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    delete process.env.BIOPHARMA_LLM_PROVIDER;
    delete process.env.OPENAI_API_KEY;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("returns null when no provider is configured", () => {
    expect(getProvider()).toBeNull();
  });

  it("returns null when provider=openai but the API key is missing", () => {
    process.env.BIOPHARMA_LLM_PROVIDER = "openai";
    expect(getProvider()).toBeNull();
  });

  it("auto-selects OpenAI when only OPENAI_API_KEY is present", () => {
    process.env.OPENAI_API_KEY = "***";
    expect(getProvider()?.id).toBe("openai");
  });

  it("auto-selects Anthropic before OpenAI when both keys are present and provider is unset", () => {
    process.env.OPENAI_API_KEY = "***";
    process.env.ANTHROPIC_API_KEY = "***";
    expect(getProvider()?.id).toBe("anthropic");
  });

  it("normalizes provider names from env", () => {
    process.env.BIOPHARMA_LLM_PROVIDER = "OpenAI";
    process.env.OPENAI_API_KEY = "***";
    expect(getProvider()?.id).toBe("openai");
  });
});

describe("enrichEvent fallback", () => {
  it("returns the deterministic event unchanged with a no-provider reason when no provider is configured", async () => {
    const e = event({ headline: "Eli Lilly provides a corporate update" });
    const r = await enrichEvent(e, null);
    expect(r.enriched).toBe(false);
    expect(r.reason).toBe("no-provider");
    expect(r.event).toBe(e);
  });

  it("maps validated output and caches it (provider called once)", async () => {
    const e = event({
      headline: "FDA approves Eli Lilly therapy",
      summary: "The approval expands access for patients.",
      url: "https://example.com/unique-1",
    });
    const spy = { calls: 0 };
    const provider = mockProvider(output(), spy);
    const r1 = await enrichEvent(e, provider);
    const r2 = await enrichEvent(e, provider);
    expect(r1.enriched).toBe(true);
    expect(r1.event.provenance).toBe("llm");
    expect(r1.event.soWhat.whyItMatters).toMatch(/market access/i);
    expect(spy.calls).toBe(1); // second call served from cache
  });
});

describe("enrichment prompt (anti-boilerplate)", () => {
  it("instructs the model to prefer one event-specific incremental insight", () => {
    const { system } = buildPrompt(event({ headline: "FDA approves Eli Lilly therapy" }));
    expect(system).toMatch(/Prefer one incremental insight that is SPECIFIC to this event/i);
    expect(system).toMatch(/AVOID boilerplate/i);
  });

  it("includes deal-specific guidance for deal events", () => {
    const e = event(
      { headline: "AbbVie to acquire Apogee Therapeutics for $10.9 billion", summary: "" },
      BIO_BY_SYMBOL.get("ABBV")!,
      "ABBV",
      "AbbVie",
    );
    expect(e.type).toBe("deal");
    const { user } = buildPrompt(e);
    expect(user).toMatch(/DEAL focus/i);
    expect(user).toMatch(/incremental vs the existing portfolio/i);
  });

  it("maps an event-specific So What from the model correctly", () => {
    const e = event({ headline: "AbbVie to acquire Apogee for $10.9 billion" }, BIO_BY_SYMBOL.get("ABBV")!, "ABBV", "AbbVie");
    const specific =
      "AbbVie adds Apogee's atopic-dermatitis antibody to extend its immunology franchise.";
    const r = applyEnrichment(
      e,
      output({ soWhat: { whyItMatters: specific, whoBenefits: null, whoIsHurt: null, watchNext: null } }),
      `${e.headline} ${e.facts.join(" ")} atopic dermatitis antibody immunology`,
    );
    expect(r.enriched).toBe(true);
    expect(r.event.soWhat.whyItMatters).toBe(specific);
  });
});

describe("applyEnrichment validation + guards", () => {
  const sourceText = "FDA approves Eli Lilly therapy. The approval expands access for patients.";

  it("maps a valid output onto the event (provenance llm, interpretation enriched)", () => {
    const e = event({ headline: "FDA approves Eli Lilly therapy" });
    const r = applyEnrichment(e, output(), sourceText);
    expect(r.enriched).toBe(true);
    expect(r.event.provenance).toBe("llm");
    expect(r.event.caveats?.[0]).toMatch(/not disclosed/i);
  });

  it("falls back with parse-error when the output is malformed (not an object)", () => {
    const e = event({ headline: "FDA approves Eli Lilly therapy" });
    expect(applyEnrichment(e, "nope", sourceText).reason).toBe("parse-error");
    expect(applyEnrichment(e, null, sourceText).enriched).toBe(false);
    expect(applyEnrichment(e, 42, sourceText).enriched).toBe(false);
  });

  it("strips deal terms whose numbers are NOT in the source (no fabrication)", () => {
    const e = event(
      { headline: "AbbVie to acquire Apogee", summary: "AbbVie will acquire Apogee Therapeutics." },
      BIO_BY_SYMBOL.get("ABBV")!,
      "ABBV",
      "AbbVie",
    );
    const src = `${e.headline} ${e.facts.join(" ")}`;
    const r = applyEnrichment(
      e,
      output({ dealTerms: { perShare: null, transactionValue: "$5 billion", upfront: null, milestones: null, royalty: null, premium: null, territory: null, optionRights: null } }),
      src, // contains no "5"
    );
    expect(r.enriched).toBe(true);
    expect(r.event.detail?.kind).toBe("deal");
    if (r.event.detail?.kind === "deal") {
      expect(r.event.detail.transactionValue).toBeNull(); // fabricated $5B stripped
    }
  });

  it("keeps a deal term whose number IS in the source", () => {
    const e = event(
      { headline: "AbbVie to acquire Apogee for $2.5 billion", summary: "" },
      BIO_BY_SYMBOL.get("ABBV")!,
      "ABBV",
      "AbbVie",
    );
    const src = `${e.headline} ${e.facts.join(" ")}`;
    const r = applyEnrichment(
      e,
      output({ dealTerms: { perShare: null, transactionValue: "$2.5 billion", upfront: null, milestones: null, royalty: null, premium: null, territory: null, optionRights: null } }),
      src,
    );
    if (r.event.detail?.kind === "deal") {
      expect(r.event.detail.transactionValue).toMatch(/\$2\.5 billion/);
    }
  });

  it("rejects outputs containing a forbidden claim (target price / buy rec / PoS)", () => {
    const e = event({ headline: "FDA approves Eli Lilly therapy" });
    const pt = applyEnrichment(
      e,
      output({ soWhat: { whyItMatters: "Implies a price target of $1,200.", whoBenefits: null, whoIsHurt: null, watchNext: null } }),
      sourceText,
    );
    expect(pt.enriched).toBe(false);

    const pos = applyEnrichment(
      e,
      output({ caveats: ["Probability of success rises to 70%."] }),
      sourceText,
    );
    expect(pos.enriched).toBe(false);
  });

  it("clamps confidence to at most medium for short source text", () => {
    const e = event({ headline: "Lilly update" });
    const short = "Lilly update"; // < 240 chars
    const r = applyEnrichment(e, output({ overallConfidence: "high" }), short);
    expect(r.enriched).toBe(true);
    expect(r.event.soWhat.confidence).not.toBe("high");
  });

  it("does not modify the verbatim facts", () => {
    const e = event({ headline: "Merck Phase 3 trial meets primary endpoint", summary: "" }, mrk, "MRK", "Merck");
    const before = [...e.facts];
    const r = applyEnrichment(e, output({ clinicalData: { phase: "Phase 3", population: null, endpoint: null, efficacy: null, safety: null, comparator: null } }), `${e.headline}`);
    expect(r.event.facts).toEqual(before);
  });
});
