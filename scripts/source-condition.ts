import {
  defaultClientConditions,
  defaultServerConditions,
  type Plugin
} from "vite-plus";

/**
 * The private export condition that points each workspace package's `exports` at its TypeScript source (`"@mtgkit/source": "./src/index.ts"`). Only this repository turns it on: the root `tsconfig.json` (`customConditions`), the `vpx --conditions=@mtgkit/source …` tasks, and the Vite configs that use {@link resolveSource}. Unlike `development`, which Vite switches on by itself in every dev server, no consumer's bundler ever matches it, so a published package always resolves to its `dist`.
 */
export const sourceCondition = "@mtgkit/source";

/**
 * A Vite plugin that adds {@link sourceCondition} to the resolve conditions of every environment, beside the defaults the environment would otherwise get, so workspace packages resolve to their source without a build. Every environment, because each resolves on its own: the client takes `resolve.conditions`, but SSR (which Vitest's node environment and the framework server renderers use) takes `ssr.resolve.conditions`, and Astro's build renders pages in a `prerender` environment that reads neither.
 */
export const resolveSource = (): Plugin => ({
  name: "mtgkit:source-condition",
  configEnvironment: (name, { consumer, resolve }) => {
    const client =
      (consumer ?? (name === "client" ? "client" : "server")) === "client";
    // Vite fills in its defaults only when an environment sets no conditions at all, and appends a hook's conditions to any that are set.
    const defaults = client ? defaultClientConditions : defaultServerConditions;
    return {
      resolve: {
        conditions: resolve?.conditions
          ? [sourceCondition]
          : [sourceCondition, ...defaults]
      }
    };
  }
});
