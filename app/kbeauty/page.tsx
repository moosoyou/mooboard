import { Dashboard } from "@/components/Dashboard";

export const metadata = {
  title: "K-Beauty · Mooboard",
  // Private coverage workspace — also disallowed in robots.ts and absent from
  // sitemap.ts, so it is not a public surface.
  robots: { index: false, follow: false },
};

export default function KBeautyPage() {
  return <Dashboard initial={{ view: "kbeauty" }} />;
}
