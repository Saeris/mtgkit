import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [resolveSource()],
  run: {
    tasks: {
      build: { command: "vp pack", cache: true },
      dev: { command: "vp pack --watch", cache: false }
    }
  },
  pack: {
    // The text alone (src/index.ts), and the text as deck records (src/deck.ts), which is the part that knows the lexicon.
    entry: { index: "src/index.ts", deck: "src/deck.ts" },
    // No source maps in the tarball: declaration maps would point at src/, which is not published. Turning them off here also drops the JavaScript maps, which the unminified output does not need.
    dts: { sourcemap: false }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node"
  }
});
