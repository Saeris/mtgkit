import mtgkit from "@mtgkit/astro/integration";
import { defineConfig } from "astro/config";
import { resolveSource } from "../../../../../../scripts/source-condition";

// A site built by integration.spec.ts. The Keyrune sprite keeps its default URL and the Mana sprite moves, so the build shows both.
export default defineConfig({
  integrations: [mtgkit({ sprites: { mana: "/assets/mana.svg" } })],
  vite: {
    plugins: [resolveSource()],
    ssr: { noExternal: [/^@mtgkit\//] }
  }
});
