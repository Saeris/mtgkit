import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [resolveSource()],
  run: {
    tasks: {
      build: { command: "vp pack", cache: true },
      dev: { command: "vp pack --watch", cache: false },
      // Rewrites src/generated from the pinned `keyrune` devDependency; no network.
      generate: {
        command: "vpx --conditions=@mtgkit/source scripts/generate.ts",
        cache: false
      },
      // Refreshes scripts/scryfall-sets.json, the set names and release dates `generate` reads, from Scryfall's API. The only task here that needs the network.
      "sync-sets": { command: "vpx scripts/sync-sets.ts", cache: false }
    }
  },
  // The icon data is its own entry so the metadata entry carries no path data. It is also its own build so it ships without source maps, which would be most of the tarball for generated path data nobody steps through. Rolldown takes `sourceMap` from the tsconfig whatever `sourcemap` says, so that build reads no tsconfig (the module is plain data with one type import); its declarations still do.
  pack: [
    { entry: { index: "src/index.ts" }, dts: true },
    {
      entry: { icons: "src/generated/icons.ts" },
      dts: { sourcemap: false },
      inputOptions: { tsconfig: false }
    }
  ],
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    environment: "node",
    // Regenerating every icon to compare against src/generated takes a few seconds.
    testTimeout: 60_000
  }
});
