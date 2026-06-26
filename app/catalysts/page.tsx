import type { Metadata } from "next";
import { getCatalystsForSeo } from "@/lib/biopharma/seoData";
import { BIO_SEO_SYMBOLS, bioName, tickerToSlug } from "@/lib/biopharma/seo";
import { CatalystList } from "@/components/seo/CatalystList";

// Static-ish: regenerate every 6h (matches the engine's per-ticker cache).
export const revalidate = 21600;

const TITLE = "Biopharma Catalyst Calendar — PDUFA, FDA AdCom & Phase 2/3 Readouts";
const DESCRIPTION =
  "Upcoming biopharma catalysts across the world's largest pharma and biotech companies: PDUFA target dates, FDA advisory-committee meetings, and Phase 2/3 clinical-trial readout windows — each linked to its public source.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/catalysts" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/catalysts", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default async function CatalystsIndex() {
  const data = await getCatalystsForSeo(BIO_SEO_SYMBOLS);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "Biopharma Catalyst Calendar",
    description: DESCRIPTION,
    url: "https://mooboard.xyz/catalysts",
    creator: { "@type": "Organization", name: "Mooboard", url: "https://mooboard.xyz" },
    dateModified: new Date(data.updatedAt).toISOString(),
    isAccessibleForFree: true,
    keywords: ["biopharma catalysts", "PDUFA calendar", "FDA advisory committee", "clinical trial readouts", "phase 3"],
  };

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <nav className="mb-6 text-xs text-text-faint">
        <a href="/" className="hover:text-text-dim">Mooboard</a> <span className="text-text-faint">/</span> Catalysts
      </nav>

      <h1 className="text-2xl font-bold text-text">Biopharma Catalyst Calendar</h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-text-dim">
        Forward-looking catalysts for the world&apos;s largest pharmaceutical and biotech companies — FDA{" "}
        <strong className="text-text">PDUFA</strong> target dates, <strong className="text-text">advisory-committee
        (AdCom)</strong> meetings, and <strong className="text-text">Phase 2/3 clinical-trial readout</strong> windows.
        Trial timing is sourced from ClinicalTrials.gov; each row links to its public source. Updated every few hours.
      </p>
      <p className="mt-3 text-xs text-text-faint">
        For informational purposes only — not investment advice. Primary-completion dates are estimates and can precede
        the investable readout.{" "}
        <a href="/" className="text-accent-2 hover:underline">Open the live Mooboard dashboard →</a>
      </p>

      <h2 className="mt-8 mb-2 text-xs font-semibold uppercase tracking-wider text-text-dim">Companies</h2>
      <nav className="mb-8 flex flex-wrap gap-1.5">
        {BIO_SEO_SYMBOLS.map((s) => (
          <a
            key={s}
            href={`/catalysts/${tickerToSlug(s)}`}
            className="rounded border border-border px-2 py-1 text-xs text-text-dim hover:border-accent hover:text-text"
          >
            {bioName(s)}
          </a>
        ))}
      </nav>

      <CatalystList rows={data.rows} linkCompanies />

      <footer className="mt-10 border-t border-border pt-4 text-[11px] text-text-faint">
        © {new Date().getFullYear()} Mooboard. Market data may be delayed and is for informational purposes only — not
        investment advice.
      </footer>
    </main>
  );
}
