/**
 * Anthropic (Claude) provider for biopharma enrichment. Uses the Messages API
 * with forced tool-use to obtain strict structured JSON: a single tool whose
 * `input_schema` is the same enrichment schema as OpenAI. The model's tool
 * input is returned as the enrichment payload. Raw fetch — no SDK dependency.
 * The API key is read by the caller and never logged or returned.
 */
import type { LlmProvider } from "./types";

const ENDPOINT = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const TOOL_NAME = "emit_biopharma_enrichment";
const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 2;
const isTransientStatus = (status: number) => status === 429 || status === 529 || status >= 500;

type AnthropicResponse = Awaited<ReturnType<typeof fetch>>;

export class AnthropicProvider implements LlmProvider {
  readonly id = "anthropic" as const;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  async complete(system: string, user: string, schema: object): Promise<unknown> {
    let res: AnthropicResponse | null = null;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        res = await fetch(ENDPOINT, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "x-api-key": this.apiKey,
            "anthropic-version": API_VERSION,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: this.model,
            max_tokens: 1024,
            temperature: 0,
            system,
            messages: [{ role: "user", content: user }],
            tools: [
              {
                name: TOOL_NAME,
                description: "Emit the structured, source-grounded biopharma enrichment.",
                input_schema: schema,
              },
            ],
            tool_choice: { type: "tool", name: TOOL_NAME },
          }),
        });
      } finally {
        clearTimeout(t);
      }
      if (res.ok || !isTransientStatus(res.status) || attempt === MAX_ATTEMPTS) break;
    }
    if (!res) throw new Error("Anthropic: no response");
    if (!res.ok) throw new Error(`Anthropic ${res.status}`);
    const json = await res.json();
    const blocks: unknown[] = Array.isArray(json?.content) ? json.content : [];
    const tool = blocks.find(
      (b): b is { type: string; input: unknown } =>
        !!b && typeof b === "object" && (b as { type?: unknown }).type === "tool_use",
    );
    if (!tool || typeof tool.input !== "object" || tool.input === null) {
      throw new Error("Anthropic: no tool_use output");
    }
    return tool.input;
  }
}
