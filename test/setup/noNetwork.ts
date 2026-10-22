/**
 * No test reaches the network — set up before every test file (vitest.config.ts
 * `setupFiles`).
 *
 * `globalThis.fetch` is wrapped so that a request to any host other than this
 * machine (127.0.0.1, localhost, ::1) throws "test tried to reach {host}"
 * before anything is sent. A test that needs an answer stubs fetch itself
 * (`vi.stubGlobal("fetch", …)`), and `vi.unstubAllGlobals()` puts this guard
 * back, since it is the value the first stub replaced.
 *
 * Why it exists: the badge pilot (lib/kbeauty/badge*.ts) reads Amazon product
 * pages, and no agent or test may ever send one of those requests — the
 * pilot's every path is exercised here with fetch stubbed and the store
 * mocked. If an existing test turns out to need a real host, that is reported,
 * never loosened here.
 */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

const guarded = globalThis.fetch;

function hostOf(input: Parameters<typeof fetch>[0]): string {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  try {
    return new URL(href).hostname;
  } catch {
    // A relative or malformed address has no host to reach; let fetch reject it as it would.
    return "";
  }
}

const noNetworkFetch: typeof fetch = async (input, init) => {
  const host = hostOf(input);
  if (host && !LOCAL_HOSTS.has(host)) throw new Error(`test tried to reach ${host}`);
  return guarded(input, init);
};

globalThis.fetch = noNetworkFetch;
