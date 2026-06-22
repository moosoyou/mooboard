/**
 * OpenAI provider for biopharma enrichment. Uses Structured Outputs (strict
 * JSON schema). Raw fetch — no SDK dependency. The API key is read from the
 * environment by the caller and never logged or returned.
 */
import type { LlmProvider } from "./types";

const ENDPOINT = "https://api.openai.com/v1/chat/completions";
const TIMEOUT_MS = 15_000;

export class OpenAiProvider implements LlmProvider {
  readonly id = "openai" as const;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  async complete(system: string, user: string, schema: object): Promise<unknown> {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0,
          max_tokens: 900,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: {
            type: "json_schema",
            json_schema: { name: "biopharma_enrichment", strict: true, schema },
          },
        }),
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}`);
      const json = await res.json();
      const content = json?.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new Error("OpenAI: empty content");
      return JSON.parse(content);
    } finally {
      clearTimeout(t);
    }
  }
}
