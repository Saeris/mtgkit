import { defineConfig } from "vite-plus";

// The app's unit tests, which `vp test` runs across the repository: code of the app's that runs the same anywhere, such as what its budgets add up to (src/__tests__). Without Void's plugin, which would take the folder Vitest was started in for the app's own; the app in a browser is its end-to-end run (e2e.config.ts).
export default defineConfig({
  test: {
    name: "@mtgkit/upkeep",
    include: ["src/**/*.spec.ts"],
    environment: "node"
  }
});
