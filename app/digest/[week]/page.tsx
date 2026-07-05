import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getWeekDigest, getDigestArchive } from "@/lib/biopharma/digestData";
import { buildShareText, summarizeKinds } from "@/lib/biopharma/digestGroup";
import { isoWeekLabel } from "@/lib/biopharma/isoWeek";
import { WeeklyDigest } from "@/components/seo/WeeklyDigest";
import { DigestShareButton } from "@/components/seo/DigestShareButton";

export const revalidate = 21600;
// Valid weeks not pre-rendered at build (e.g. a week that turns current after
// deploy) render on demand; the range gate below still 404s out-of-range weeks.
export const dynamicParams = true;

type Props = { params: Promise<{ week: string }> };

/** Pre-render every archivable week (earliest banked → current) for SEO. */
export async function generateStaticParams() {
  const { weeks } = await getDigestArchive();
  return weeks.map((week) => ({ week }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { week } = await params;
  const label = isoWeekLabel(week);
  // Gate the HEAD on the SAME range check as the body: a well-formed but
  // out-of-range week (pre-banking / future) 404s in the page, so it must NOT
  // emit a coverage-asserting title/canonical/OG here (social unfurlers read
  // this even on a 404). Neutral archive title only.
  const { weeks } = await getDigestArchive();
  if (!label || !weeks.includes(week)) return { title: "Biopharma Weekly Digest — Archive" };
  const title = `Biopharma Digest — ${week} (${label})`;
  const description = `Material clinical-trial registry changes for the week of ${label} (${week}) across the covered large-cap pharma and biotech universe, grouped by sponsor and linked to ClinicalTrials.gov. Facts only.`;
  return {
    title,
    description,
    alternates: { canonical: `/digest/${week}` },
    openGraph: { title, description, url: `/digest/${week}`, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function WeekDigestPage({ params }: Props) {
  const { week } = await params;

  // Single-source range gate: a week is renderable iff it's in [earliest banked
  // week, current week]. This 404s malformed ids, pre-banking weeks, AND future
  // weeks — so we never render an empty digest that implies coverage we lack.
  const archive = await getDigestArchive();
  if (!archive.weeks.includes(week)) notFound();

  const data = await getWeekDigest(week);
  if (!data) notFound();

  const label = isoWeekLabel(week) ?? week;
  const isCurrentWeek = week === archive.currentWeekId;
  const kinds = summarizeKinds(data.kindTotals);
  const shareText = buildShareText(data, `${week} · ${label}`);

  const i = archive.weeks.indexOf(week);
  const prevWeek = i > 0 ? archive.weeks[i - 1] : null;
  const nextWeek = i < archive.weeks.length - 1 ? archive.weeks[i + 1] : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `Biopharma Weekly Digest — ${week}`,
    description: `Material clinical-trial registry changes for ${week} (${label}).`,
    url: `https://mooboard.xyz/digest/${week}`,
    temporalCoverage: `${data.weekStartIso.slice(0, 10)}/${data.weekEndIso.slice(0, 10)}`,
    creator: { "@type": "Organization", name: "Mooboard", url: "https://mooboard.xyz" },
    dateModified: data.generatedAtIso,
    isAccessibleForFree: true,
  };

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <nav className="mb-6 text-xs text-text-faint">
        <a href="/" className="hover:text-text-dim">Mooboard</a> <span>/</span>{" "}
        <a href="/digest" className="hover:text-text-dim">Weekly Digest</a> <span>/</span>{" "}
        <a href="/digest/archive" className="hover:text-text-dim">Archive</a> <span>/</span>{" "}
        <span className="num text-text-dim">{week}</span>
      </nav>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold text-text">
          Biopharma Digest <span className="num text-text-dim">· {week}</span>
        </h1>
        {isCurrentWeek && (
          <span className="rounded border border-border-strong px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-text-faint">
            In progress · partial week
          </span>
        )}
      </div>
      <p className="num mt-1 text-xs uppercase tracking-wider text-text-faint">{label}</p>

      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-text-dim">
        Every material clinical-trial registry change banked during this calendar week across the covered large-cap
        pharma and biotech universe — <strong className="text-text">status</strong>,{" "}
        <strong className="text-text">enrollment</strong>, and{" "}
        <strong className="text-text">timeline</strong> shifts — grouped by sponsor, each row linked to its
        ClinicalTrials.gov source. A frozen weekly view; facts only, no interpretation.
        {isCurrentWeek && " This week is still in progress, so its data is partial."}
      </p>
      <p className="mt-3 text-xs text-text-faint">
        For informational purposes only — not investment advice.{" "}
        <a href="/digest" className="text-accent-2 hover:underline">Current rolling digest →</a>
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

      <nav className="mt-10 flex items-center justify-between border-t border-border pt-4 text-xs">
        {prevWeek ? (
          <a href={`/digest/${prevWeek}`} className="num text-accent-2 hover:underline">← {prevWeek}</a>
        ) : (
          <span className="num text-text-faint">← earliest</span>
        )}
        <a href="/digest/archive" className="uppercase tracking-wider text-text-dim hover:text-text">All weeks</a>
        {nextWeek ? (
          <a href={`/digest/${nextWeek}`} className="num text-accent-2 hover:underline">{nextWeek} →</a>
        ) : (
          <span className="num text-text-faint">current →</span>
        )}
      </nav>

      <footer className="mt-8 text-[11px] text-text-faint">
        © {new Date().getFullYear()} Mooboard. Built by Moo. Market data may be delayed and is for informational
        purposes only — not investment advice.
      </footer>
    </main>
  );
}
