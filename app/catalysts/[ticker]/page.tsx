import type { Metadata } from "next";
import { getCatalystsForSeo, getReactionForSeo, getPipelineForSeo } from "@/lib/biopharma/seoData";
import { bioName, slugToTicker } from "@/lib/biopharma/seo";
import { CatalystList } from "@/components/seo/CatalystList";
import { ReactionProfile } from "@/components/biopharma/ReactionProfile";
import { PipelineMatrix } from "@/components/biopharma/PipelineMatrix";

// On-demand ISR: pages render on first request and cache for 6h, so the build
// never makes 50 cold CT.gov/Finnhub calls. Sitemap lists them for discovery.
export const revalidate = 21600;

type Props = { params: Promise<{ ticker: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { ticker } = await params;
  const symbol = slugToTicker(ticker);
  const name = bioName(symbol);
  const title = `${name} (${symbol}) Catalysts — FDA & Clinical Readout Calendar`;
  const description = `Upcoming ${name} catalysts: PDUFA target dates, FDA advisory-committee meetings, and Phase 2/3 clinical-trial readout windows, each linked to its public source.`;
  return {
    title,
    description,
    alternates: { canonical: `/catalysts/${ticker}` },
    openGraph: { title, description, url: `/catalysts/${ticker}`, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function TickerCatalysts({ params }: Props) {
  const { ticker } = await params;
  const symbol = slugToTicker(ticker);
  const [data, reaction, pipeline] = await Promise.all([
    getCatalystsForSeo([symbol]),
    getReactionForSeo(symbol),
    getPipelineForSeo(symbol),
  ]);
  const name = data.rows[0]?.company ?? bioName(symbol);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `${name} (${symbol}) Catalyst Calendar`,
    description: `Upcoming catalysts for ${name} (${symbol}) — PDUFA, FDA AdCom, and Phase 2/3 clinical readouts.`,
    url: `https://mooboard.xyz/catalysts/${ticker}`,
    creator: { "@type": "Organization", name: "Mooboard", url: "https://mooboard.xyz" },
    dateModified: new Date(data.updatedAt).toISOString(),
    isAccessibleForFree: true,
  };
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Catalysts", item: "https://mooboard.xyz/catalysts" },
      { "@type": "ListItem", position: 2, name: `${name} (${symbol})`, item: `https://mooboard.xyz/catalysts/${ticker}` },
    ],
  };

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb).replace(/</g, "\\u003c") }}
      />

      <nav className="mb-6 text-xs text-text-faint">
        <a href="/" className="hover:text-text-dim">Mooboard</a> <span>/</span>{" "}
        <a href="/catalysts" className="hover:text-text-dim">Catalysts</a> <span>/</span> {symbol}
      </nav>

      <h1 className="text-2xl font-bold text-text">
        {name} <span className="num text-text-faint">({symbol})</span> — Upcoming Catalysts
      </h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-text-dim">
        FDA <strong className="text-text">PDUFA</strong> dates, <strong className="text-text">advisory-committee</strong>{" "}
        meetings, and <strong className="text-text">Phase 2/3 readout</strong> windows for {name}, built from public data
        lanes (ClinicalTrials.gov and official sources). Each row links to its source.
      </p>
      <p className="mt-3 text-xs text-text-faint">
        For informational purposes only — not investment advice.{" "}
        <a href="/" className="text-accent-2 hover:underline">Track {symbol} live on Mooboard →</a>
      </p>

      <div className="mt-8">
        <CatalystList rows={data.rows} />
      </div>

      {reaction && reaction.sampleDays > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold text-text">How {name} has moved — past-year price reactions</h2>
          <p className="mb-3 mt-1 text-xs text-text-faint">
            How binary is {symbol}? Its typical daily move, how often it swings ±10%, and its biggest single-day moves
            over the last year — useful context for sizing around a catalyst.
          </p>
          <ReactionProfile data={reaction} />
        </section>
      )}

      {pipeline && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold text-text">{name} — active clinical pipeline</h2>
          <p className="mb-3 mt-1 text-xs text-text-faint">
            {name}&apos;s registered Phase 1–3 programs by asset and indication, derived from ClinicalTrials.gov.
          </p>
          <PipelineMatrix data={pipeline} />
        </section>
      )}

      <p className="mt-8 text-xs text-text-faint">
        See the full <a href="/catalysts" className="text-accent-2 hover:underline">biopharma catalyst calendar</a> across
        all covered companies.
      </p>

      <footer className="mt-8 border-t border-border pt-4 text-[11px] text-text-faint">
        © {new Date().getFullYear()} Mooboard. Market data may be delayed and is for informational purposes only — not
        investment advice.
      </footer>
    </main>
  );
}
