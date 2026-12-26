import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [resolveSource()],
  run: {
    tasks: {
      build: { command: "vp pack", cache: true },
      dev: { command: "vp pack --watch", cache: false },
      // Refreshes the Scryfall data the tests read (the Arena package's src/__fixtures__/catalogue.json). Needs the network.
      "sync-fixtures": {
        command: "vpx --conditions=@mtgkit/source scripts/sync-fixtures.ts",
        cache: false
      },
      // The whole path on a Terrarium sandbox, with the tile running in a browser (e2e/share.spec.ts). Needs the Chromium that playwright-core drives: `yarn playwright-core install chromium`.
      e2e: { command: "vp test run --config e2e.config.ts", cache: false },
      // The same path to look at in a browser of your own: prints the address of a page that plays the tile (scripts/demo.ts).
      demo: {
        command: "vpx --conditions=@mtgkit/source scripts/demo.ts",
        cache: false
      }
    }
  },
  pack: {
    // `decks` is the part a Worker or a browser can run (src/decks.ts), `view` the part of that a page needs to show a deck, with nothing of a PDS in it, and `tile` what makes and publishes a tile from files it is handed (src/tiles.ts).
    entry: {
      index: "src/index.ts",
      decks: "src/decks.ts",
      view: "src/view.ts",
      tile: "src/tiles.ts"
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
