import type { MetadataRoute } from "next";
import { BIO_SEO_SYMBOLS, tickerToSlug } from "@/lib/biopharma/seo";

const BASE = "https://mooboard.xyz";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const tickerPages: MetadataRoute.Sitemap = BIO_SEO_SYMBOLS.map((symbol) => ({
    url: `${BASE}/catalysts/${tickerToSlug(symbol)}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  return [
    { url: BASE, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/catalysts`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    ...tickerPages,
  ];
}
