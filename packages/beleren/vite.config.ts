import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [resolveSource()],
  run: {
    tasks: {
      // Rewrites the CSS, files/, metadata.json and unicode.json from fonts/*.ttf; no network.
      generate: { command: "vpx scripts/generate.ts", cache: false },
      // The output is committed, so building is regenerating it: byte-identical unless fonts/ changed, and it means `scripts/npm-publish.mjs` (`vp run -t build`) always packs output that matches the fonts.
      build: { command: "vpx scripts/generate.ts", cache: true }
    }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node",
    // Regenerating the WOFF2 files and packing the tarball take a few seconds each.
    testTimeout: 60_000
  }
});
