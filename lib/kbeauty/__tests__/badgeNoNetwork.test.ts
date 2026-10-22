import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { connectHost, LOCAL_HOSTS } from "../../../test/setup/noNetwork";

/**
 * B12 — no test reaches the network (test/setup/noNetwork.ts, set up for every
 * test file). The badge pilot's requests are Amazon product pages, and no test
 * may ever send one: with no stub, fetch to any host but this machine throws
 * before anything is sent, and so does every socket Node opens (node:http,
 * node:https, TLS) — the badge pilot's own request goes through node:https.
 * The socket fence is exercised against a `.invalid` host only (a name that
 * never resolves), so even a broken fence could not reach anyone.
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

describe("B12 — every socket is fenced to this machine inside vitest (node:http, node:https, TLS)", () => {
  it("decides by the host a connect call names: Amazon and every other host refused; this machine, a pipe, Node's default host let through", () => {
    for (const host of ["www.amazon.com", "www.amazon.co.jp", "example.invalid", "10.0.0.1"]) {
      expect(connectHost([{ host, port: 443 }])).toBe(host);
      expect(connectHost([[{ host, port: 443 }, () => undefined]])).toBe(host);
      expect(connectHost([443, host])).toBe(host);
      expect(LOCAL_HOSTS.has(host)).toBe(false);
    }
    expect(connectHost([{ port: 80 }])).toBe("localhost");
    expect(connectHost([8080])).toBe("localhost");
    expect(connectHost([{ path: "/tmp/x.sock" }])).toBeNull();
    expect(connectHost(["/tmp/x.sock"])).toBeNull();
    for (const h of ["127.0.0.1", "localhost", "::1"]) expect(LOCAL_HOSTS.has(h)).toBe(true);
  });

  it("node:https and node:http to another host throw before any address is looked up", () => {
    expect(() => https.request("https://example.invalid/dp/B000000000", { method: "GET" })).toThrow("test tried to reach example.invalid");
    expect(() => http.request("http://example.invalid/", { method: "GET" })).toThrow("test tried to reach example.invalid");
    expect(() => net.connect({ host: "example.invalid", port: 443 })).toThrow("test tried to reach example.invalid");
  });

  it("lets a connection to this machine through (it is attempted, and refused by the closed port)", async () => {
    const err = await new Promise<Error>((resolve) => {
      const req = http.request("http://127.0.0.1:1/", { method: "GET" });
      req.on("error", resolve);
      req.end();
    });
    expect(err.message).not.toContain("test tried to reach");
  });
});
