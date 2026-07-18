import { NextResponse } from "next/server";
import { dedupePressAgainstOpenFda } from "@/lib/biopharma/regulatoryClassify";
import { fetchEmaNewsEvents, fetchFdaPressEvents, fetchOpenFdaEvents } from "@/lib/biopharma/regulatoryIngest";
import { createSupabaseRegulatoryStore } from "@/lib/biopharma/regulatoryStore.supabase";
import { getSupabaseAdmin } from "@/lib/biopharma/supabaseClient";
import type { RegulatoryEvent } from "@/lib/biopharma/regulatoryTypes";

/**
 * Headless regulatory-snapshot cron: banks FDA + EMA official decisions
 * server-side so the Regulatory tab stays current even when nobody has the
 * page open. Each source runs independently behind its own timeout — a hung
 * openFDA or RSS fetch logs an error run-row for THAT source and lets the
 * others bank normally (partial success, honestly logged), rather than
 * stalling the whole function into a 504 that banks nothing.
 *
 * Trigger: Vercel cron (GET, `Authorization: Bearer ${CRON_SECRET}`) every 6h,
 * staggered 15m off the trial cron; the same guarded GET doubles as the manual
 * trigger.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Rolling ingest window. The 6h cron cadence makes 10 days generous; openFDA
 * mirror lag means same-day approvals usually arrive within 1–2 days. */
const WINDOW_DAYS = 10;
/** Per-source hard cap. No legitimate fetch approaches this. */
const SOURCE_TIMEOUT_MS = 40_000;

type SourceName = "fda_drugsfda" | "fda_press" | "ema_news";

interface SourceResult {
  source: SourceName;
  status: "ok" | "error";
  fetched: number;
  new: number;
  error: string | null;
}

/** Race a fetch against a timeout, resolving to `fallback` on timeout OR error
 * (never throws) — mirrors the trial cron's "skip and continue" philosophy. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  // Reject unless the request carries the shared secret. Unset secret → locked
  // (never accidentally open). Same guard as the other crons.
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Cron-only guard: this headless job is the sole writer of the bank, so a
  // missing/misconfigured store must fail LOUD — an HTTP 200 over an empty DB
  // would be a false success.
  if (!getSupabaseAdmin()) {
    return NextResponse.json(
      { ok: false, error: "supabase unconfigured — refusing to run (would persist nothing and report false success)" },
      { status: 500 },
    );
  }

  const store = createSupabaseRegulatoryStore();
  const results: SourceResult[] = [];

  // Phase 1 — fetch each source independently. A source that throws/times out
  // yields an error result and empty event list; the others continue.
  const fetches: { source: SourceName; run: () => Promise<RegulatoryEvent[]> }[] = [
    { source: "fda_drugsfda", run: () => fetchOpenFdaEvents(WINDOW_DAYS) },
    { source: "fda_press", run: fetchFdaPressEvents },
    { source: "ema_news", run: fetchEmaNewsEvents },
  ];
  const fetched = await Promise.all(
    fetches.map(async ({ source, run }) => {
      try {
        const events = await withTimeout(run(), SOURCE_TIMEOUT_MS, null as unknown as RegulatoryEvent[]);
        if (events === null) return { source, events: [] as RegulatoryEvent[], error: "timeout" };
        return { source, events, error: null };
      } catch (e) {
        return { source, events: [] as RegulatoryEvent[], error: String(e) };
      }
    }),
  );

  // Phase 2 — dedupe press rows against structured openFDA rows (same drug,
  // ±3 days) so an approval doesn't appear twice, then bank. The upsert's
  // ignoreDuplicates natural-key semantics make reruns idempotent.
  const openFda = fetched.find((f) => f.source === "fda_drugsfda")?.events ?? [];
  const pressRaw = fetched.find((f) => f.source === "fda_press")?.events ?? [];
  const press = dedupePressAgainstOpenFda(openFda, pressRaw);

  for (const { source, events, error } of fetched) {
    const rows = source === "fda_press" ? press : events;
    let banked = 0;
    let writeError: string | null = null;
    if (!error) {
      try {
        banked = await store.putEvents(rows);
      } catch (e) {
        writeError = String(e);
      }
    }
    const status: "ok" | "error" = error ?? writeError ? "error" : "ok";
    results.push({
      source,
      status,
      fetched: events.length,
      new: banked,
      error: error ?? writeError,
    });
    // Run log per source — powers the meta route's "checked Xh ago / couldn't
    // check" freshness. A failed log write must not mask the fetch results.
    try {
      await store.putRun({ source, status, fetched: events.length, new: banked, error: error ?? writeError });
    } catch {
      /* logging failure is non-fatal */
    }
  }

  const ok = results.some((r) => r.status === "ok");
  return NextResponse.json(
    { ok, results },
    { status: ok ? 200 : 502 },
  );
}
