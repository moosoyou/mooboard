import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase admin client for the trial-history store. Uses the
 * SERVICE_ROLE key, so this module must NEVER be imported by client code — the
 * `server-only` guard fails the build if it is. Reads config from env at call
 * time; returns null when unconfigured so the store degrades exactly like the
 * IndexedDB impl does on SSR (no throw, no fabricated data).
 *
 * Node runtime only (the service-role key must not reach the edge/client).
 */
let client: SupabaseClient | null = null;

/**
 * Hard per-request ceiling. supabase-js has no built-in fetch timeout, so a hung
 * connection (cold Supavisor pooler, connection-exhaustion stall — failure modes
 * a low-frequency cron on a fresh connection is prone to) would otherwise block a
 * caller indefinitely and, in the headless snapshot cron, silently burn the whole
 * function budget → a 504 that banks nothing. This aborts the fetch instead, which
 * every store method's existing try/catch degrades gracefully. No legitimate query
 * approaches this bound.
 */
export const SUPABASE_FETCH_TIMEOUT_MS = 15_000;

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  // A single lazily-created client, reused across invocations within a runtime.
  client ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // Bound every request; respect a caller-provided signal if one is set.
      fetch: (input, init) =>
        fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(SUPABASE_FETCH_TIMEOUT_MS) }),
    },
  });
  return client;
}
