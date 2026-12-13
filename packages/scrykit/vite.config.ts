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
    // One folder per layer; the dataset is the only one so far. `dataset/index` is the part a Worker or a browser can run: the card's shape and the index's reader. `dataset/node` builds and publishes an index, and `cli` is the `scrykit` command over it.
    entry: {
      "dataset/index": "src/dataset/index.ts",
      "dataset/node": "src/dataset/node.ts",
      cli: "src/cli.ts"
    },
    // No source maps in the tarball: declaration maps would point at src/, which is not published. Turning them off here also drops the JavaScript maps, which the unminified output does not need.
    dts: { sourcemap: false }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node"
  }
});
