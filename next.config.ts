import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingExcludes: {
    // The import-share route reads its dev-only fixture from disk
    // (lib/kbeauty/fixtures/importFixture.ts); production never serves it
    // (importsFixtureEnabled), so the captured files stay out of the function.
    "/api/kbeauty/imports": ["./lib/kbeauty/__tests__/**/*"],
  },
};

export default nextConfig;
