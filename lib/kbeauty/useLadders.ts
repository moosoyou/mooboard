"use client";

import { useQuery } from "@tanstack/react-query";
import type { ShelfCapture } from "./shelf";

export interface LaddersPayload {
  latest: Record<string, ShelfCapture>;
  prior: Record<string, ShelfCapture>;
  /** "banked" = live collector rows, "fixture" = the committed demo snapshot. */
  source: "banked" | "fixture" | string;
  capturedAt: string | null;
}

/**
 * Amazon ladders for the K-beauty board, fetched from the first-party route.
 *
 * The data is deliberately NOT imported directly: it is large, and it will come
 * from a scheduled collector rather than a fixture before long. Consumers get
 * TanStack's isPending / isError so the board can distinguish "still loading"
 * from "failed to load" from "loaded and genuinely empty" — three states that
 * must never share a rendering.
 */
export function useLadders() {
  return useQuery({
    queryKey: ["kbeauty", "ladders"],
    queryFn: async (): Promise<LaddersPayload> => {
      const res = await fetch("/api/kbeauty/ladders");
      if (!res.ok) throw new Error(`ladders request failed: ${res.status}`);
      return res.json();
    },
    staleTime: 10 * 60_000,
  });
}
