import mtgkit from "@mtgkit/astro/integration";
import { defineConfig, fontProviders } from "astro/config";
import { resolveSource } from "../scripts/source-condition";

export default defineConfig({
  site: "https://mtgkit.dev",
  // Serves the cores' sprites at /keyrune.svg and /mana.svg (the components' default URLs) in dev and copies them into the build.
  integrations: [mtgkit()],
  // Beleren for display type, from the workspace's font package. Astro's font API preloads it and writes a fallback @font-face with metrics adjusted to Beleren's, so the swap does not shift the layout.
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Beleren",
      cssVariable: "--font-beleren",
      fallbacks: ["Georgia", "serif"],
      options: {
        variants: [
          {
            src: [
              "@mtgkit/beleren/files/beleren-latin-700-normal.woff2",
              "@mtgkit/beleren/files/beleren-latin-700-normal.woff"
            ],
            weight: 700,
            style: "normal"
          }
        ]
      }
    }
  ],
  markdown: {
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
      // Both themes as variables (--shiki-light, --shiki-dark), so code follows the page's colour scheme, toggle included, through light-dark().
      defaultColor: false
    }
  },
  vite: {
    // Workspace packages resolve to their TypeScript source in dev and build alike, so the site never depends on a package's dist being current.
    plugins: [resolveSource()],
    // In dev, Astro hands the dependencies of component packages (the cores, under @mtgkit/astro) to Node, which would load them from their dist. Keeping the workspace's packages in Vite's pipeline lets them resolve from source there too.
    ssr: { noExternal: [/^@mtgkit\//] }
  }
});
