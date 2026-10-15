"use client";

import { useQuery } from "@tanstack/react-query";
import type { ImportPayload } from "./importShare";

export type { ImportPayload };

/** A failed import-share read: the store is down (a not-provisioned store answers 200 with no markets). */
export class ImportsError extends Error {}

/**
 * The Exports tab's Share of imports (see /api/kbeauty/imports): Korea's
 * share of Japan's, the EU-27's and the US's own HS 3304 imports, folded server-side.
 * Its own key, fetched only by its own view — the Monthly view and the long
 * run make no new request because of it.
 */
export function useImports() {
  return useQuery({
    queryKey: ["kbeauty", "imports"],
    queryFn: async (): Promise<ImportPayload> => {
      const res = await fetch("/api/kbeauty/imports");
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new ImportsError(body?.error ?? `import share request failed: ${res.status}`);
      }
      return res.json();
    },
    // The sources move a few times a month; the edge holds the answer six hours.
    staleTime: 60 * 60_000,
    retry: 1,
  });
}
