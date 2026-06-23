import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { NewsItem } from "../../types";
import type { BiopharmaEvent } from "../types";
import { buildEvent } from "../build";
import { BIO_BY_SYMBOL } from "../universe";
import { AnthropicProvider } from "../llm/anthropic";
import { enrichEvent, getProvider } from "../llm/enrich";
import type { EnrichmentOutput, LlmProvider } from "../llm/types";

const lly = BIO_BY_SYMBOL.get("LLY")!;

function event(partial: Partial<NewsItem> = {}): BiopharmaEvent {
  return buildEvent(
    {
      id: "a1",
      headline: "FDA approves Eli Lilly therapy",
      summary: "The approval expands access for patients.",
      source: "Reuters",
      url: "https://example.com/a-1",
      datetime: 1_700_000_000,
      related: "LLY",
      ...partial,
    },
    lly,
    "LLY",
    "Eli Lilly",
  );
}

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
      whoBenefits: "Eli Lilly and patients.",
      whoIsHurt: null,
      watchNext: "Watch for label scope and launch plans.",
    },
    readThrough: null,
    caveats: ["Details beyond the headline are not disclosed."],
    fieldConfidence: null,
    overallConfidence: "medium",
    ...over,
  };
}

const anthropicMock = (raw: unknown): LlmProvider => ({
  id: "anthropic",
  model: "claude-sonnet-4-5-20250929",
  async complete() {
    return raw;
  },
});

describe("AnthropicProvider.complete (mocked fetch)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("parses the forced tool_use input as the enrichment payload", async () => {
    const payload = output();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          content: [
            { type: "text", text: "ignored" },
            { type: "tool_use", name: "emit_biopharma_enrichment", input: payload },
          ],
        }),
      })),
    );
    const provider = new AnthropicProvider("sk-test-not-real", "claude-sonnet-4-5-20250929");
    const result = await provider.complete("sys", "user", {});
    expect(result).toEqual(payload);
  });

  it("throws on a non-OK HTTP status (→ caller falls back)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400, json: async () => ({}) })));
    const provider = new AnthropicProvider("***", "claude-sonnet-4-5-20250929");
    await expect(provider.complete("s", "u", {})).rejects.toThrow(/Anthropic 400/);
  });

  it("retries once on transient provider overload before falling back", async () => {
    const payload = output();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 529, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: [{ type: "tool_use", name: "emit_biopharma_enrichment", input: payload }],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const provider = new AnthropicProvider("***", "claude-sonnet-4-5-20250929");
    await expect(provider.complete("sys", "user", {})).resolves.toEqual(payload);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws when no tool_use block is returned", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ content: [{ type: "text", text: "hi" }] }) })),
    );
    const provider = new AnthropicProvider("sk-test-not-real", "claude-sonnet-4-5-20250929");
    await expect(provider.complete("s", "u", {})).rejects.toThrow();
  });
});

describe("getProvider — anthropic env gating", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    delete process.env.BIOPHARMA_LLM_PROVIDER;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.BIOPHARMA_LLM_MODEL;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("returns null when provider=anthropic but ANTHROPIC_API_KEY is missing", () => {
    process.env.BIOPHARMA_LLM_PROVIDER = "anthropic";
    expect(getProvider()).toBeNull();
  });

  it("selects Anthropic with the default Sonnet model when the key is present", () => {
    process.env.BIOPHARMA_LLM_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "sk-ant-not-real";
    const p = getProvider();
    expect(p?.id).toBe("anthropic");
    expect(p?.model).toBe("claude-sonnet-4-5-20250929");
  });

  it("honors a valid BIOPHARMA_LLM_MODEL override", () => {
    process.env.BIOPHARMA_LLM_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "***";
    process.env.BIOPHARMA_LLM_MODEL = "claude-3-5-sonnet-latest";
    expect(getProvider()?.model).toBe("claude-3-5-sonnet-latest");
  });

  it("ignores Anthropic display-name aliases that are not API model IDs", () => {
    process.env.BIOPHARMA_LLM_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "***";
    process.env.BIOPHARMA_LLM_MODEL = "claude-sonnet-4-6";
    expect(getProvider()?.model).toBe("claude-sonnet-4-5-20250929");
  });
});

describe("enrichEvent with Anthropic provider (mocked)", () => {
  it("maps a valid structured output (enriched, provenance llm)", async () => {
    const r = await enrichEvent(event({ url: "https://example.com/a-valid" }), anthropicMock(output()));
    expect(r.enriched).toBe(true);
    expect(r.event.provenance).toBe("llm");
    expect(r.event.soWhat.whyItMatters).toMatch(/market access/i);
  });

  it("falls back on malformed output", async () => {
    const r = await enrichEvent(event({ url: "https://example.com/a-bad" }), anthropicMock("not json"));
    expect(r.enriched).toBe(false);
    expect(r.event.provenance).toBe("rule");
  });

  it("falls back on a forbidden claim", async () => {
    const r = await enrichEvent(
      event({ url: "https://example.com/a-forbidden" }),
      anthropicMock(output({ caveats: ["Probability of success rises to 70%."] })),
    );
    expect(r.enriched).toBe(false);
  });

  it("strips an unsupported numeric deal term but still enriches", async () => {
    const e = event({
      headline: "AbbVie to acquire Apogee",
      summary: "AbbVie will acquire Apogee Therapeutics.",
      url: "https://example.com/a-deal",
    });
    const det = buildEvent(
      { id: "a-deal", headline: e.headline, summary: "AbbVie will acquire Apogee Therapeutics.", source: "Reuters", url: "https://example.com/a-deal", datetime: 1, related: "ABBV" },
      BIO_BY_SYMBOL.get("ABBV")!,
      "ABBV",
      "AbbVie",
    );
    const r = await enrichEvent(
      det,
      anthropicMock(
        output({
          dealTerms: { perShare: null, transactionValue: "$5 billion", upfront: null, milestones: null, royalty: null, premium: null, territory: null, optionRights: null },
        }),
      ),
    );
    expect(r.enriched).toBe(true);
    if (r.event.detail?.kind === "deal") expect(r.event.detail.transactionValue).toBeNull();
  });
});
