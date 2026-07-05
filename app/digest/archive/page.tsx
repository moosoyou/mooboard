import type { Metadata } from "next";
import { getDigestArchive } from "@/lib/biopharma/digestData";
import { isoWeekLabel } from "@/lib/biopharma/isoWeek";

export const revalidate = 21600;

const TITLE = "Biopharma Weekly Digest — Archive";
const DESCRIPTION =
  "Every past week of material biopharma clinical-trial registry changes, from Mooboard's banking start to now — each a frozen calendar-week digest linked to its ClinicalTrials.gov sources. Facts only.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/digest/archive" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/digest/archive", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/** "Jun 29, 2026" for the banking-start note. */
function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export default async function DigestArchivePage() {
  const { weeks, earliestIso, currentWeekId } = await getDigestArchive();

  // Most-recent-first, grouped by ISO week-year.
  const ordered = [...weeks].reverse();
  const byYear: { year: string; weeks: string[] }[] = [];
  for (const w of ordered) {
    const year = w.slice(0, 4);
    const g = byYear[byYear.length - 1];
    if (g && g.year === year) g.weeks.push(w);
    else byYear.push({ year, weeks: [w] });
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <nav className="mb-6 text-xs text-text-faint">
        <a href="/" className="hover:text-text-dim">Mooboard</a> <span>/</span>{" "}
        <a href="/digest" className="hover:text-text-dim">Weekly Digest</a> <span>/</span>{" "}
        <span className="text-text-dim">Archive</span>
      </nav>

      <h1 className="text-2xl font-bold text-text">Weekly Digest Archive</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-dim">
        Every calendar week of material biopharma trial changes, newest first. Each week is a frozen view of what was
        banked in that Mon–Sun window — grouped by sponsor, linked to ClinicalTrials.gov. The current week is in
        progress and shown partial.
      </p>
      {earliestIso && (
        <p className="num mt-2 text-xs text-text-faint">Banking since {longDate(earliestIso)}.</p>
      )}

      {weeks.length === 0 ? (
        <p className="mt-8 rounded-lg border border-border bg-panel px-4 py-6 text-sm text-text-faint">
          No weeks banked yet. Weekly digests appear here as the change-detector banks its first material changes.
        </p>
      ) : (
        <div className="relative mt-8">
          {/* Continuous rail — accumulates down the timeline. */}
          <span
            aria-hidden
            className="absolute bottom-1 left-2 top-1 w-px bg-gradient-to-b from-border via-border to-transparent"
          />
          <div className="flex flex-col gap-6">
            {byYear.map((g) => (
              <section key={g.year}>
                <h2 className="num sticky top-0 z-10 mb-1 bg-bg/85 py-1 pl-8 text-xs font-semibold uppercase tracking-wider text-text-dim backdrop-blur">
                  {g.year}
                </h2>
                <ol className="flex flex-col">
                  {g.weeks.map((w) => {
                    const isCurrent = w === currentWeekId;
                    return (
                      <li key={w} className="group relative">
                        <a
                          href={`/digest/${w}`}
                          className="flex items-baseline gap-3 rounded py-1.5 pl-8 pr-3 hover:bg-panel"
                        >
                          <span
                            aria-hidden
                            className={`absolute left-[5px] top-1/2 size-1.5 -translate-y-1/2 rounded-full transition-all group-hover:size-2.5 ${
                              isCurrent ? "bg-accent" : "bg-text-faint group-hover:bg-accent"
                            }`}
                          />
                          <span className="num w-10 shrink-0 text-sm font-semibold text-text">W{w.slice(6)}</span>
                          <span className="text-xs text-text-dim group-hover:text-text">{isoWeekLabel(w)}</span>
                          {isCurrent && (
                            <span className="ml-auto shrink-0 rounded border border-border-strong px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-text-faint">
                              in progress
                            </span>
                          )}
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        </div>
      )}

      <footer className="mt-10 border-t border-border pt-4 text-[11px] text-text-faint">
        © {new Date().getFullYear()} Mooboard. Built by Moo. Market data may be delayed and is for informational
        purposes only — not investment advice.
      </footer>
    </main>
  );
}
