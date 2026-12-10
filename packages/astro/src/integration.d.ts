import type { AstroIntegration } from "astro";

/** Where the sprite sheets are served, by family. Each defaults to the core's URL under the site's `base`: `/keyrune.svg` and `/mana.svg`. */
export interface Sprites {
  readonly keyrune?: string | undefined;
  readonly mana?: string | undefined;
}

export interface MtgkitOptions {
  /** The sprite URLs sprite-mode components use when they have no `sprite` prop. A URL that is a path inside the site is also where the integration serves the sprite. */
  sprites?: Sprites | undefined;
}

/**
 * The `@mtgkit/astro` integration: serves the Keyrune and Mana sprite sheets in `astro dev` and writes them into the build output, at `/keyrune.svg` and `/mana.svg` or the URLs in `sprites`, and points sprite-mode `Keyrune` and `Mana` components at them.
 *
 * @example
 * ```ts
 * // astro.config.ts
 * import { defineConfig } from "astro/config";
 * import mtgkit from "@mtgkit/astro/integration";
 *
 * export default defineConfig({ integrations: [mtgkit()] });
 * ```
 */
// oxlint-disable-next-line import/no-default-export -- Astro integrations are default exports by convention (`import mdx from "@astrojs/mdx"`).
export default function mtgkit(options?: MtgkitOptions): AstroIntegration;
