import type { MetadataRoute } from "next";

const BASE = "https://mooboard.xyz";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // API responses aren't useful as indexed pages. /kbeauty is a private
        // coverage workspace built on self-collected data — it is deliberately
        // not a public/indexable surface (and is absent from sitemap.ts).
        disallow: ["/api/", "/kbeauty"],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
