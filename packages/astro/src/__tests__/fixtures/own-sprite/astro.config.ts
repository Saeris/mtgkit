import mtgkit from "@mtgkit/astro/integration";
import { defineConfig } from "astro/config";
import { resolveSource } from "../../../../../../scripts/source-condition";

// A site built by integration.spec.ts whose public folder already has a keyrune.svg, as a site that served a customised sprite before adding the integration would.
export default defineConfig({
  integrations: [mtgkit()],
  vite: {
    plugins: [resolveSource()],
    ssr: { noExternal: [/^@mtgkit\//] }
  }
});
