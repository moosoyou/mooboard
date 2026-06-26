import "server-only";
import { unstable_cache } from "next/cache";
import { getCatalystCalendar } from "./catalystCalendar";
import { getReactionProfile } from "./reaction";
import { getPipeline } from "./pipeline";

/**
 * Catalyst data for the SEO pages, wrapped in the persistent Data Cache so a
 * crawler hits a cached result instead of re-running CT.gov resolution on every
 * request. The engine's inner `fetch(revalidate:0)` is isolated inside this
 * cache boundary; entries are keyed by the symbol set and refresh every 6h.
 */
export const getCatalystsForSeo = unstable_cache(
  async (symbols: string[]) => getCatalystCalendar(symbols),
  ["seo-catalysts-v1"],
  { revalidate: 21600 },
);

/** Price-reaction profile for SEO pages, cached 6h in the Data Cache. */
export const getReactionForSeo = unstable_cache(
  async (symbol: string) => getReactionProfile(symbol),
  ["seo-reaction-v1"],
  { revalidate: 21600 },
);

/** Clinical pipeline for SEO pages, cached 6h in the Data Cache. */
export const getPipelineForSeo = unstable_cache(
  async (symbol: string) => getPipeline(symbol),
  ["seo-pipeline-v1"],
  { revalidate: 21600 },
);
