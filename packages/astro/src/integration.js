// Plain JavaScript, typed by integration.d.ts: Astro loads its config, and the integrations it imports, with Node, which does not strip types from files under node_modules.
import { createReadStream, existsSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";

/** The module the components read their sprite URLs from, as Vite names it (forward slashes on Windows too). */
const spritesModule = fileURLToPath(
  new URL("./sprites.ts", import.meta.url)
).replaceAll("\\", "/");

/** The cores' sprite files, by family. */
const sources = {
  keyrune: fileURLToPath(import.meta.resolve("@mtgkit/keyrune/sprite.svg")),
  mana: fileURLToPath(import.meta.resolve("@mtgkit/mana/sprite.svg"))
};

/**
 * The integration; see integration.d.ts.
 * @param {import("./integration").MtgkitOptions} [options]
 * @returns {import("astro").AstroIntegration}
 */
// oxlint-disable-next-line import/no-default-export -- Astro integrations are default exports by convention (`import mdx from "@astrojs/mdx"`).
export default function mtgkit({ sprites = {} } = {}) {
  /** The sprite files to serve, by their path relative to the site's root (the build output folder). @type {Map<string, string>} */
  const files = new Map();
  return {
    name: "@mtgkit/astro",
    hooks: {
      "astro:config:setup": ({ config, logger, updateConfig }) => {
        const base = config.base.endsWith("/")
          ? config.base
          : `${config.base}/`;
        files.clear();
        const urls = {
          keyrune: sprites.keyrune ?? `${base}keyrune.svg`,
          mana: sprites.mana ?? `${base}mana.svg`
        };
        // Only a URL that is a path inside the site is served; one on another origin is the user's to serve.
        for (const family of /** @type {const} */ (["keyrune", "mana"])) {
          const [path = ""] = urls[family].split(/[?#]/);
          if (path.startsWith(base) && !path.startsWith("//")) {
            const file = path.slice(base.length);
            // A file the user put in `public` at that path is theirs (a customised sprite, say): Astro serves and copies it, and this leaves it alone.
            if (existsSync(new URL(file, config.publicDir))) {
              logger.info(
                `Your public folder has ${file}: serving it as the ${family} sprite instead of @mtgkit/${family}'s.`
              );
            } else {
              files.set(file, sources[family]);
            }
          }
        }
        updateConfig({
          vite: {
            plugins: [
              {
                name: "@mtgkit/astro:sprites",
                enforce: "pre",
                // The components import their sprite URLs from sprites.ts, which holds none; this replaces it with the configured ones.
                load: (id) =>
                  id.split("?")[0] === spritesModule
                    ? `export const sprites = ${JSON.stringify(urls)};`
                    : undefined
              }
            ]
          }
        });
      },
      // Astro strips the base from request URLs before any other middleware runs, so a sprite's path relative to the site's root is the request's path.
      "astro:server:setup": ({ server }) => {
        server.middlewares.use((request, response, next) => {
          const [path = ""] = (request.url ?? "").split(/[?#]/);
          const file = files.get(path.slice(1));
          if (
            file === undefined ||
            (request.method !== "GET" && request.method !== "HEAD")
          ) {
            next();
            return;
          }
          response.setHeader("Content-Type", "image/svg+xml");
          createReadStream(file).on("error", next).pipe(response);
        });
      },
      "astro:build:done": async ({ dir }) => {
        await Promise.all(
          [...files].map(async ([path, file]) => {
            const target = new URL(path, dir);
            await mkdir(new URL(".", target), { recursive: true });
            await copyFile(file, target);
          })
        );
      }
    }
  };
}
