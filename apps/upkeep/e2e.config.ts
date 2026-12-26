import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";

// The end-to-end run, apart from the app's unit tests (`vp run e2e`): it starts a Terrarium sandbox, the built Worker and a browser, which `vp test` across the repository does not ask of a machine.
export default defineConfig({
  plugins: [resolveSource()],
  test: {
    name: "@mtgkit/upkeep:e2e",
    include: ["e2e/**/*.spec.ts"],
    environment: "node",
    // How long a poll waits for what it expects, where it does not say: five seconds, not Vitest's one. The sandbox's PDS runs in this process, and since the app keeps a tile for each deck, a save is followed by a dozen uploads to it behind the page: what a second was enough for now and then takes two.
    expect: { poll: { timeout: 5000 } },
    testTimeout: 60_000,
    hookTimeout: 120_000
  }
});
