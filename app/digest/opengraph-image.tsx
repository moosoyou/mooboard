import { ImageResponse } from "next/og";
import { getWeeklyDigest } from "@/lib/biopharma/digestData";
import { summarizeKinds } from "@/lib/biopharma/digestGroup";

export const alt = "Biopharma Weekly Digest — material clinical-trial changes, by sponsor";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 21600;

// Brand palette (matches the app's pure-black dark theme — neutral accents).
const BG = "#000000";
const ACCENT = "#c9c9c9";
const TEXT = "#f4f4f2";
const DIM = "#a3a3a3";
const FAINT = "#5c5c5c";

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Weekly-summary share card. Carries brand + factual counts only — no framing,
 * no contact info. Matches the root opengraph-image's pure-black style. */
export default async function Image() {
  const data = await getWeeklyDigest();
  const range = `${shortDate(data.weekStartIso)} – ${shortDate(data.generatedAtIso)}`;
  const kinds = summarizeKinds(data.kindTotals);
  const summary =
    data.totalChanges > 0
      ? kinds.map((k) => `${k.count} ${k.label.toLowerCase()}`).join("   ·   ")
      : "No material trial changes this week";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: "sans-serif",
          padding: "72px 80px",
          color: TEXT,
          backgroundColor: BG,
          backgroundImage: `radial-gradient(1100px 620px at 18% -10%, rgba(255,255,255,0.10), transparent 60%)`,
        }}
      >
        {/* Brand row */}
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
          <div style={{ display: "flex", marginLeft: "auto", fontSize: 24, color: FAINT, letterSpacing: "1px" }}>
            {range}
          </div>
        </div>

        {/* Headline + counts */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, color: DIM, letterSpacing: "2px", textTransform: "uppercase" }}>
            Biopharma Weekly Digest
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: "22px", marginTop: "18px" }}>
            <span style={{ display: "flex", fontSize: 128, fontWeight: 700, letterSpacing: "-4px", color: TEXT }}>
              {data.totalChanges}
            </span>
            <span style={{ display: "flex", fontSize: 40, fontWeight: 600, color: DIM }}>
              material trial change{data.totalChanges === 1 ? "" : "s"}
            </span>
          </div>
          <div style={{ display: "flex", fontSize: 30, color: ACCENT, marginTop: "20px" }}>{summary}</div>
          {data.totalChanges > 0 && (
            <div style={{ display: "flex", fontSize: 26, color: FAINT, marginTop: "10px" }}>
              across {data.sponsorCount} sponsor{data.sponsorCount === 1 ? "" : "s"} · linked to ClinicalTrials.gov
            </div>
          )}
        </div>

        {/* Footer */}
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
