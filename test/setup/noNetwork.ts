import net from "node:net";

/**
 * No test reaches the network — set up before every test file (vitest.config.ts
 * `setupFiles`). Two fences, both refusing any host other than this machine
 * (127.0.0.1, localhost, ::1) with "test tried to reach {host}" before
 * anything is sent:
 *
 *  · `globalThis.fetch` is wrapped. A test that needs an answer stubs fetch
 *    itself (`vi.stubGlobal("fetch", …)`), and `vi.unstubAllGlobals()` puts
 *    this guard back, since it is the value the first stub replaced.
 *  · `net.Socket.prototype.connect` is wrapped: every TCP connection in Node —
 *    node:http and node:https (the badge pilot's one request,
 *    lib/kbeauty/badgeFetch.ts), TLS, and fetch's own connections — opens
 *    through it, so a request made with any client is refused before its
 *    address is even looked up. A local pipe or socket file is let through.
 *
 * Why it exists: the badge pilot (lib/kbeauty/badge*.ts) reads Amazon product
 * pages, and no agent or test may ever send one of those requests — the
 * pilot's every path is exercised here with the request mocked (or sent to a
 * server on this machine) and the store mocked. If an existing test turns out
 * to need a real host, that is reported, never loosened here.
 */
export const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

const guarded = globalThis.fetch;

/** The host a fetch call would reach ("" for a relative or malformed address). */
export function fetchHost(input: Parameters<typeof fetch>[0]): string {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  try {
    return new URL(href).hostname;
  } catch {
    // A relative or malformed address has no host to reach; let fetch reject it as it would.
    return "";
  }
}

const noNetworkFetch: typeof fetch = async (input, init) => {
  const host = fetchHost(input);
  if (host && !LOCAL_HOSTS.has(host)) throw new Error(`test tried to reach ${host}`);
  return guarded(input, init);
};

globalThis.fetch = noNetworkFetch;

/**
 * The host a `Socket#connect` call would reach, or null for a local pipe or
 * socket file. Node calls it as connect(options[, cb]), connect(port[, host][,
 * cb]), connect(path[, cb]), or — from net.connect and tls.connect — with the
 * already-normalised [options, cb] array. A missing host is Node's default,
 * localhost.
 */
export function connectHost(args: readonly unknown[]): string | null {
  const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
  if (first != null && typeof first === "object") {
    const o = first as { path?: unknown; host?: unknown };
    if (typeof o.path === "string" && o.path) return null;
    return typeof o.host === "string" && o.host ? o.host : "localhost";
  }
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) return typeof args[1] === "string" && args[1] ? args[1] : "localhost";
  if (typeof first === "string") return null;
  return "localhost";
}

const realConnect = net.Socket.prototype.connect;
const fencedConnect = function connect(this: net.Socket, ...args: unknown[]) {
  const host = connectHost(args);
  if (host != null && !LOCAL_HOSTS.has(host)) throw new Error(`test tried to reach ${host}`);
  return (realConnect as (...a: unknown[]) => net.Socket).apply(this, args);
} as typeof realConnect;
net.Socket.prototype.connect = fencedConnect;

/** The two fences as installed: B12 checks they are in place before it calls anything. */
export const FENCES = { fetch: noNetworkFetch, connect: fencedConnect } as const;
