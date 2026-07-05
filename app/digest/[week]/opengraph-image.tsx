import { ImageResponse } from "next/og";
import { getWeekDigest, getDigestArchive } from "@/lib/biopharma/digestData";
import { summarizeKinds } from "@/lib/biopharma/digestGroup";
import { isoWeekLabel } from "@/lib/biopharma/isoWeek";

export const alt = "Biopharma Weekly Digest — material clinical-trial changes for one week, by sponsor";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 21600;

const BG = "#000000";
const ACCENT = "#c9c9c9";
const TEXT = "#f4f4f2";
const DIM = "#a3a3a3";
const FAINT = "#5c5c5c";

type Props = { params: Promise<{ week: string }> };

/** Per-week share card — brand + that week's factual counts only. Mirrors the
 * rolling /digest OG's pure-black style. */
/** Brand row (logo + wordmark), shared by both cards. */
function Brand({ trailing }: { trailing?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
      <svg width="72" height="72" viewBox="0 0 40 40">
        <g fill="none" stroke={ACCENT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
          <path d="M12 12 C8 7 11 4 15 9" />
          <path d="M28 12 C32 7 29 4 25 9" />
          <rect x="8" y="10" width="24" height="22" rx="12" />
          <path d="M18 9 q2 -3 4 0" />
          <path d="M16 26 q4 3.5 8 0" />
        </g>
        <g fill={ACCENT}>
          <circle cx="16" cy="19.5" r="2.7" />
          <circle cx="24" cy="19.5" r="2.7" />
        </g>
      </svg>
      <div style={{ display: "flex", fontSize: 44, fontWeight: 700, letterSpacing: "-2px" }}>
        <span style={{ color: ACCENT }}>moo</span>
        <span>board</span>
      </div>
      {trailing && (
        <div style={{ display: "flex", marginLeft: "auto", fontSize: 24, color: FAINT, letterSpacing: "1px" }}>
          {trailing}
        </div>
      )}
    </div>
  );
}

const shell = {
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column" as const,
  justifyContent: "space-between" as const,
  fontFamily: "sans-serif",
  padding: "72px 80px",
  color: TEXT,
  backgroundColor: BG,
  backgroundImage: `radial-gradient(1100px 620px at 18% -10%, rgba(255,255,255,0.10), transparent 60%)`,
};

export default async function Image({ params }: Props) {
  const { week } = await params;
  // Range-gate exactly like the page's notFound(): an out-of-range week gets a
  // NEUTRAL archive card that asserts nothing about that week — never a
  // coverage-implying "0 changes" card for a week we don't cover.
  const { weeks } = await getDigestArchive();
  const data = weeks.includes(week) ? await getWeekDigest(week) : null;
  const label = isoWeekLabel(week);

  if (!data) {
    return new ImageResponse(
      (
        <div style={shell}>
          <Brand />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 30, color: DIM, letterSpacing: "2px", textTransform: "uppercase" }}>
              Biopharma Weekly Digest
            </div>
            <div style={{ display: "flex", fontSize: 68, fontWeight: 700, letterSpacing: "-2px", marginTop: "18px" }}>
              Archive
            </div>
            <div style={{ display: "flex", fontSize: 30, color: DIM, marginTop: "18px" }}>
              Frozen weekly biopharma trial-change digests
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <span style={{ display: "flex", width: "26px", height: "3px", backgroundColor: ACCENT }} />
            <span style={{ display: "flex", fontSize: 24, color: FAINT, letterSpacing: "1px" }}>
              Facts only, no interpretation · mooboard.xyz/digest
            </span>
          </div>
        </div>
      ),
      { ...size },
    );
  }

  const total = data.totalChanges;
  const kinds = summarizeKinds(data.kindTotals);
  const summary = total > 0 ? kinds.map((k) => `${k.count} ${k.label.toLowerCase()}`).join("   ·   ") : "No material trial changes this week";

  return new ImageResponse(
    (
      <div style={shell}>
        <Brand trailing={label ?? week} />

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, color: DIM, letterSpacing: "2px", textTransform: "uppercase" }}>
            Biopharma Digest · {week}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: "22px", marginTop: "18px" }}>
            <span style={{ display: "flex", fontSize: 128, fontWeight: 700, letterSpacing: "-4px", color: TEXT }}>{total}</span>
            <span style={{ display: "flex", fontSize: 40, fontWeight: 600, color: DIM }}>
              material trial change{total === 1 ? "" : "s"}
            </span>
          </div>
          <div style={{ display: "flex", fontSize: 30, color: ACCENT, marginTop: "20px" }}>{summary}</div>
          {total > 0 && (
            <div style={{ display: "flex", fontSize: 26, color: FAINT, marginTop: "10px" }}>
              across {data.sponsorCount} sponsor{data.sponsorCount === 1 ? "" : "s"} · linked to ClinicalTrials.gov
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <span style={{ display: "flex", width: "26px", height: "3px", backgroundColor: ACCENT }} />
          <span style={{ display: "flex", fontSize: 24, color: FAINT, letterSpacing: "1px" }}>
            Facts only, no interpretation · mooboard.xyz/digest
          </span>
        </div>
      </div>
    ),
    { ...size },
  );
}
