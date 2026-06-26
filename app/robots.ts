import type { MetadataRoute } from "next";

const BASE = "https://mooboard.xyz";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // API responses aren't useful as indexed pages.
        disallow: "/api/",
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
