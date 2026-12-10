import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defaultClientConditions, defineConfig } from "vite-plus";
import { resolveSource } from "../../scripts/source-condition";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [svelte(), resolveSource()],
  // client.spec.ts runs in happy-dom, which Vitest serves from the client environment but, outside browser mode, with server conditions; the browser ones make `svelte` resolve to its client runtime there.
  environments: {
    client: { resolve: { conditions: [...defaultClientConditions] } }
  },
  run: {
    tasks: {
      // svelte-check type-checks the .svelte files, which vp check does not read; svelte-package then copies them to dist with .d.ts files beside them.
      build: {
        command:
          "svelte-check --fail-on-warnings && svelte-package -i src -o dist",
        cache: true
      },
      dev: { command: "svelte-package -i src -o dist --watch", cache: false }
    }
  },
  test: {
    name: manifest.name,
    include: ["src/**/*.{test,spec}.ts"],
    environment: "node"
  }
});
