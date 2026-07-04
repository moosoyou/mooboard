import type { Metadata } from "next";
import { getWeeklyDigest } from "@/lib/biopharma/digestData";
import { buildShareText, summarizeKinds } from "@/lib/biopharma/digestGroup";
import { WeeklyDigest } from "@/components/seo/WeeklyDigest";
import { DigestShareButton } from "@/components/seo/DigestShareButton";

// Regenerate every 6h (matches the digest Data Cache window).
export const revalidate = 21600;

const TITLE = "Biopharma Weekly Digest — Trial Status, Enrollment & Timeline Changes";
const DESCRIPTION =
  "The past 7 days of material clinical-trial registry changes across the world's largest pharma and biotech companies — status transitions, enrollment moves, and timeline shifts, grouped by sponsor and linked to ClinicalTrials.gov. Facts only, no interpretation.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/digest" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/digest", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/** "Jun 27" from an ISO string (UTC-stable month/day). */
function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export default async function DigestPage() {
  const data = await getWeeklyDigest();
  const rangeLabel = `${shortDate(data.weekStartIso)} – ${shortDate(data.generatedAtIso)}`;
  const kinds = summarizeKinds(data.kindTotals);
  const shareText = buildShareText(data, rangeLabel);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "Biopharma Weekly Digest",
    description: DESCRIPTION,
    url: "https://mooboard.xyz/digest",
    creator: { "@type": "Organization", name: "Mooboard", url: "https://mooboard.xyz" },
    dateModified: data.generatedAtIso,
    isAccessibleForFree: true,
    keywords: ["biopharma", "clinical trial changes", "trial status", "enrollment", "ClinicalTrials.gov", "weekly digest"],
  };

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <nav className="mb-6 text-xs text-text-faint">
        <a href="/" className="hover:text-text-dim">Mooboard</a> <span className="text-text-faint">/</span> Weekly Digest
      </nav>

      <h1 className="text-2xl font-bold text-text">Biopharma Weekly Digest</h1>
      <p className="num mt-1 text-xs uppercase tracking-wider text-text-faint">{rangeLabel}</p>

      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-text-dim">
        Every material clinical-trial registry change from the past 7 days across the covered large-cap pharma and
        biotech universe — <strong className="text-text">status</strong> transitions,{" "}
        <strong className="text-text">enrollment</strong> moves, and{" "}
        <strong className="text-text">primary-completion timeline</strong> shifts — grouped by sponsor. Each row states
        the delta and links to its public ClinicalTrials.gov source. Auto-generated; regenerates every few hours.
      </p>
      <p className="mt-3 text-xs text-text-faint">
        For informational purposes only — not investment advice. This is a factual change log, not analysis.{" "}
        <a href="/biopharma/universe" className="text-accent-2 hover:underline">Open the live universe feed →</a>
      </p>

      {data.totalChanges > 0 && (
        <p className="num mt-6 text-sm text-text-dim">
          <span className="font-semibold text-text">{data.totalChanges}</span> change
          {data.totalChanges === 1 ? "" : "s"} · <span className="font-semibold text-text">{data.sponsorCount}</span>{" "}
          sponsor{data.sponsorCount === 1 ? "" : "s"}
          {kinds.length > 0 && (
            <span className="text-text-faint"> · {kinds.map((k) => `${k.count} ${k.label.toLowerCase()}`).join(" · ")}</span>
          )}
        </p>
      )}

      <div className="mt-4">
        <WeeklyDigest data={data} />
      </div>

      {data.totalChanges > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-dim">Copy for sharing</h2>
          <DigestShareButton text={shareText} />
        </section>
      )}

      <footer className="mt-10 border-t border-border pt-4 text-[11px] text-text-faint">
        © {new Date().getFullYear()} Mooboard. Built by Moo. Market data may be delayed and is for informational
        purposes only — not investment advice.
      </footer>
    </main>
  );
}
