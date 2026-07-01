import { ImageResponse } from "next/og";

export const alt = "Mooboard — a private, local-first market cockpit";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Brand palette (matches the app's warm "Rose Copper" dark theme).
const BG = "#100d0f";
const ACCENT = "#d8a08b";
const TEXT = "#f2ece8";
const DIM = "#b8aaa4";
const FAINT = "#7f6d69";

// Share card for link previews (also reused for the Twitter card). Deliberately
// carries NO contact info — just the brand, motto, and domain.
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          fontFamily: "sans-serif",
          padding: "80px",
          color: TEXT,
          // Warm near-black with a soft accent glow in the upper-left.
          backgroundColor: BG,
          backgroundImage: `radial-gradient(1100px 620px at 18% -10%, rgba(216,160,139,0.18), transparent 60%)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "26px" }}>
          <svg width="120" height="120" viewBox="0 0 40 40">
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
            <g fill={ACCENT} opacity="0.4">
              <circle cx="12.5" cy="24" r="1.9" />
              <circle cx="27.5" cy="24" r="1.9" />
            </g>
          </svg>
          <div style={{ display: "flex", fontSize: 104, fontWeight: 700, letterSpacing: "-4px" }}>
            <span style={{ color: ACCENT }}>moo</span>
            <span>board</span>
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 52, fontWeight: 700, letterSpacing: "-1px", marginTop: "40px" }}>
          Private by default. Personal by design.
        </div>
        <div style={{ display: "flex", fontSize: 28, color: DIM, marginTop: "16px" }}>
          A local-first market cockpit — macro · equities · crypto · biopharma.
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "14px", marginTop: "56px" }}>
          <span style={{ display: "flex", width: "26px", height: "3px", backgroundColor: ACCENT }} />
          <span style={{ display: "flex", fontSize: 24, color: FAINT, letterSpacing: "1px" }}>Built by Moo · mooboard.xyz</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
