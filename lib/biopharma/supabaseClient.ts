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

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  // A single lazily-created client, reused across invocations within a runtime.
  client ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
