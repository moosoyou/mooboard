import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// Home-screen icon (iOS rounds the corners itself, so we render full-bleed).
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0c0e11",
        }}
      >
        <svg width="132" height="132" viewBox="0 0 40 40">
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
      </div>
    ),
    { ...size },
  );
}
