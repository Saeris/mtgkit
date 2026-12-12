import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";

// The end-to-end run, apart from the app's unit tests (`vp run e2e`): it starts a Terrarium sandbox, the built Worker and a browser, which `vp test` across the repository does not ask of a machine.
export default defineConfig({
  plugins: [resolveSource()],
  test: {
    name: "@mtgkit/upkeep:e2e",
    include: ["e2e/**/*.spec.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000
  }
});
