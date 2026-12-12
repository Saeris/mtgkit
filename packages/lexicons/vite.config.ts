import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [resolveSource()],
  run: {
    tasks: {
      build: { command: "vp pack", cache: true },
      dev: { command: "vp pack --watch", cache: false },
      // Rewrites src/generated/lexicons from the schemas under src/lexicons; no network.
      generate: {
        command: "vpx --conditions=@mtgkit/source scripts/generate.ts",
        cache: false
      }
    }
  },
  pack: {
    entry: "src/index.ts",
    // No source maps in the tarball: declaration maps would point at src/, which is not published. Turning them off here also drops the JavaScript maps, which the unminified output does not need.
    dts: { sourcemap: false }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node"
  }
});
