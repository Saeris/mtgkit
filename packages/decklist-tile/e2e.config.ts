import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";

// The end-to-end run, apart from the package's unit tests (`vp run e2e`): it starts a Terrarium sandbox and a browser, which `vp test` across the repository does not ask of a machine.
export default defineConfig({
  plugins: [resolveSource()],
  test: {
    name: "@mtgkit/decklist-tile:e2e",
    include: ["e2e/**/*.spec.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 60_000
  }
});
