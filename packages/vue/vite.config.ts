import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [resolveSource()],
  run: {
    tasks: {
      // vue-tsc type-checks the .vue type tests (strict templates), which vp check does not read, along with the rest of src: src/__tests__/templates in the package's program, src/__tests__/global in its own, with `@mtgkit/vue/global`.
      build: {
        command:
          "vue-tsc --noEmit && vue-tsc --noEmit -p src/__tests__/global && vp pack",
        cache: true
      },
      dev: { command: "vp pack --watch", cache: false }
    }
  },
  pack: {
    entry: "src/index.ts",
    // No source maps in the tarball: declaration maps would point at src/, which is not published. Turning them off here also drops the JavaScript map, which the unminified output does not need.
    dts: { sourcemap: false }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node"
  }
});
