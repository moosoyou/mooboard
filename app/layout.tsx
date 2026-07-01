import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const TITLE = "Mooboard — a private market cockpit";
const DESCRIPTION =
  "A private, local-first market cockpit — live quotes, charts, sector heatmaps, a multi-currency portfolio, and a biopharma catalyst lens across US, Asia, crypto and FX. Your watchlists and layout stay in your browser.";

export const metadata: Metadata = {
  metadataBase: new URL("https://mooboard.xyz"),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Mooboard",
  authors: [{ name: "무소유" }],
  creator: "무소유",
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://mooboard.xyz",
    siteName: "Mooboard",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  verification: {
    google: "5vn0INy9RaX0Lh2GcJzJRzjYdYtR6O8086kfkeTSNis",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set the theme before first paint to avoid a flash (stored choice, else
  // system preference; defaults to dark).
  const themeScript = `(function(){try{var t=localStorage.getItem('mooboard.theme');if(!t){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='dark';}})();`;
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-bg text-text">
        <Providers>{children}</Providers>
        <Analytics />
      </body>
    </html>
  );
}
