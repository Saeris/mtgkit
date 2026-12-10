import { getViteConfig } from "astro/config";
import { defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

// Astro components ship as source, so "build" only type-checks the .astro files (vp check does not read them). getViteConfig adds Astro's compiler so tests can render components with the Container API; Astro resolves its root from the working directory, so it is pinned to this package for runs from the repo root.
const root = import.meta.dirname;

export default getViteConfig(
  defineConfig({
    plugins: [resolveSource()],
    root,
    run: {
      tasks: {
        build: { command: "astro check", cache: true }
      }
    },
    test: {
      name: manifest.name,
      include: ["src/**/*.{test,spec}.ts"],
      environment: "node"
    }
  }),
  { root }
);
