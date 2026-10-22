import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * B12 — no test reaches the network (test/setup/noNetwork.ts, set up for every
 * test file). The badge pilot's requests are Amazon product pages, and no test
 * may ever send one: with no stub, fetch to any host but this machine throws
 * before anything is sent.
 */
afterEach(() => vi.unstubAllGlobals());

describe("B12 — fetch is fenced to this machine inside vitest", () => {
  it("throws on Amazon, before any request, with no stub in place", async () => {
    await expect(fetch("https://www.amazon.com/")).rejects.toThrow("test tried to reach www.amazon.com");
    await expect(fetch("https://www.amazon.co.jp/dp/B000000000")).rejects.toThrow("test tried to reach www.amazon.co.jp");
    await expect(fetch(new URL("https://example.org/"))).rejects.toThrow("test tried to reach example.org");
    await expect(fetch(new Request("https://supabase.co/rest/v1/x"))).rejects.toThrow("test tried to reach supabase.co");
  });

  it("lets a request to this machine through (it is attempted, and fails to connect)", async () => {
    const err = await fetch("http://127.0.0.1:1/").then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).not.toContain("test tried to reach");
  });

  it("is restored after a stub: vi.unstubAllGlobals() puts the guard back", async () => {
    vi.stubGlobal("fetch", async () => new Response("stubbed"));
    expect(await (await fetch("https://www.amazon.com/")).text()).toBe("stubbed");
    vi.unstubAllGlobals();
    await expect(fetch("https://www.amazon.com/")).rejects.toThrow("test tried to reach www.amazon.com");
  });

  it("is set up for every test file", () => {
    const cfg = fs.readFileSync(path.resolve(__dirname, "../../../vitest.config.ts"), "utf8");
    expect(cfg).toMatch(/setupFiles:\s*\["test\/setup\/noNetwork\.ts"\]/);
  });
});
