import type { Metadata } from "next";

// On the layout, not the page, so every K-beauty address — /kbeauty and each
// tab or Shelf view under it — is noindex, including any added later.
export const metadata: Metadata = {
  title: "K-Beauty · Mooboard",
  // Private coverage workspace — also disallowed in robots.ts and absent from
  // sitemap.ts, so it is not a public surface.
  robots: { index: false, follow: false },
};

export default function KBeautyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
