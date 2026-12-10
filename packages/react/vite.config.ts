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
  // `server` is the entry React Server Components resolve through the `react-server` export condition: the same components without the context read.
  pack: {
    entry: { index: "src/index.ts", server: "src/server.ts" },
    // No source maps in the tarball: declaration maps would point at src/, which is not published. Turning them off here also drops the JavaScript maps, which the unminified output does not need.
    dts: { sourcemap: false },
    unbundle: true,
    checks: { moduleLevelDirective: false }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node"
  }
});
