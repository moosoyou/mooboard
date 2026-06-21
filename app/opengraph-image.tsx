import { ImageResponse } from "next/og";

export const alt = "Mooboard — one playful board for every market";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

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
          background: "#0c0e11",
          color: "#e9eef3",
          fontFamily: "sans-serif",
          padding: "72px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "26px" }}>
          <svg width="118" height="118" viewBox="0 0 40 40">
            <g fill="none" stroke="#8fb6d8" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
              <path d="M12 12 C8 7 11 4 15 9" />
              <path d="M28 12 C32 7 29 4 25 9" />
              <rect x="8" y="10" width="24" height="22" rx="12" />
              <path d="M18 9 q2 -3 4 0" />
              <path d="M16 26 q4 3.5 8 0" />
            </g>
            <g fill="#8fb6d8">
              <circle cx="16" cy="19.5" r="2.7" />
              <circle cx="24" cy="19.5" r="2.7" />
            </g>
            <g fill="#8fb6d8" opacity="0.4">
              <circle cx="12.5" cy="24" r="1.9" />
              <circle cx="27.5" cy="24" r="1.9" />
            </g>
          </svg>
          <div style={{ display: "flex", fontSize: 100, letterSpacing: "-4px" }}>
            <span style={{ color: "#8fb6d8" }}>moo</span>
            <span>board</span>
          </div>
        </div>
        <div style={{ fontSize: 40, color: "#cdd6df", marginTop: "30px" }}>
          One playful board for every market.
        </div>
        <div style={{ fontSize: 26, color: "#9aa6b2", marginTop: "12px" }}>
          Stocks · Crypto · Global markets · Heatmaps · Charts · News
        </div>
        <div style={{ display: "flex", marginTop: "58px", fontSize: 24, color: "#64707c" }}>
          Built by Harry Kim · k.hyemin0913@gmail.com
        </div>
      </div>
    ),
    { ...size },
  );
}
