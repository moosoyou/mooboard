import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
    // Every test file runs with fetch fenced to this machine (test/setup/noNetwork.ts):
    // a request to any other host throws before it is sent.
    setupFiles: ["test/setup/noNetwork.ts"],
  },
  resolve: {
    alias: {
      // `server-only` is a build-time guard with no runtime module, so anything
      // importing it was untestable. Stubbing it here makes the server-side
      // modules unit-testable; `next build` still enforces the real boundary.
      "server-only": path.resolve(__dirname, "test/stubs/server-only.ts"),
      "@": path.resolve(__dirname),
    },
  },
});
