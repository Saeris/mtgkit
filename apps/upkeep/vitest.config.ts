import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";

// The app's unit tests, which `vp test` runs across the repository: code of the app's that runs the same anywhere, such as what its budgets add up to and where a deck's cards are looked up (src/__tests__). Without Void's plugin, which would take the folder Vitest was started in for the app's own; the app in a browser is its end-to-end run (e2e.config.ts). The workspace's own packages are read from source, as the app's build reads them.
export default defineConfig({
  plugins: [resolveSource()],
  test: {
    name: "@mtgkit/upkeep",
    include: ["src/**/*.spec.ts"],
    environment: "node"
  }
});
