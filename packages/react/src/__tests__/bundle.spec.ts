import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { ssLea, ssLeg } from "@mtgkit/keyrune/icons";
import { build, defaultClientConditions } from "vite-plus";
import { build as pack, type UserConfig } from "vite-plus/pack";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

const packageDir = fileURLToPath(new URL("../..", import.meta.url));
// Inside the package so that the built files resolve `react` and the cores the way an installed package does.
const cacheDir = join(packageDir, "node_modules", ".cache");
mkdirSync(cacheDir, { recursive: true });
const temp = mkdtempSync(join(cacheDir, "bundle-"));
const dist = join(temp, "dist");

/** A file of the package as `vp pack` builds it. */
const built = (file: string): string => readFileSync(join(dist, file), "utf8");

let entries = 0;
/** `code` bundled and minified the way an app would bundle it, with React left out, and the cores read from source so they need no build. */
const bundle = async (code: string): Promise<string> => {
  const entry = join(temp, `entry-${(entries += 1)}.js`);
  writeFileSync(entry, code);
  const output = await build({
    configFile: false,
    logLevel: "silent",
    root: temp,
    resolve: {
      conditions: ["@mtgkit/source", ...defaultClientConditions],
      alias: [{ find: /^@mtgkit\/react$/u, replacement: temp }]
    },
    build: {
      write: false,
      minify: true,
      lib: { entry, formats: ["es"], fileName: "out" },
      rollupOptions: { external: [/^react(?:\/|$)/u] }
    }
  });
  return (Array.isArray(output) ? output : [output])
    .flatMap((result) => ("output" in result ? result.output : []))
    .map((chunk) => ("code" in chunk ? chunk.code : ""))
    .join("");
};

const size = (code: string): string =>
  `${code.length} B, ${gzipSync(code).length} B gzipped`;

describe("the published build", () => {
  beforeAll(async () => {
    // The package's own pack config, so the test sees what gets published, without the declarations.
    const { default: config } = (await import(
      pathToFileURL(join(packageDir, "vite.config.ts")).href
    )) as { default: { pack: UserConfig } };
    await pack({
      ...config.pack,
      config: false,
      cwd: packageDir,
      outDir: dist,
      dts: false,
      sourcemap: false,
      report: false,
      logLevel: "silent"
    });
    // The published manifest, minus the private source condition (which no consumer enables), so `@mtgkit/react` resolves to the build.
    const manifest = readFileSync(join(packageDir, "package.json"), "utf8");
    writeFileSync(
      join(temp, "package.json"),
      manifest.replaceAll(/"@mtgkit\/source": "[^"]*",\s*/gu, "")
    );
  }, 60_000);
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  describe("tree-shaking", () => {
    it("drops mana from a bundle that uses only keyrune", async () => {
      const code = await bundle(
        `import { Keyrune } from "@mtgkit/react";\nexport default Keyrune;\n`
      );
      expect(code).toContain("/keyrune.svg");
      expect(code).not.toContain("/mana.svg");
      // A symbol name from Mana's metadata.
      expect(code).not.toContain("ms-cost");
      // Sprite mode ships no path data.
      expect(code).not.toContain(ssLeg.layers[0]?.d);
      console.info(`Keyrune only: ${size(code)}`);
    });

    it("drops keyrune from a bundle that uses only mana", async () => {
      const code = await bundle(
        `import { Mana } from "@mtgkit/react";\nexport default Mana;\n`
      );
      expect(code).toContain("/mana.svg");
      expect(code).not.toContain("/keyrune.svg");
      expect(code).not.toContain("ss-grad");
      console.info(`Mana only: ${size(code)}`);
    });

    // A page with only Keyrune's gradient icons should not pay for Mana's core to place the defs, nor for the icon components it does not render.
    it("bundles only the gradients for a bundle that uses only KeyruneDefs", async () => {
      const code = await bundle(
        `import { KeyruneDefs } from "@mtgkit/react";\nexport default KeyruneDefs;\n`
      );
      expect(code).toContain("ss-defs");
      expect(code).toContain("ss-grad-mythic");
      expect(code).not.toContain("ms-defs");
      expect(code).not.toContain("ms-grad");
      expect(code).not.toContain("/mana.svg");
      expect(code).not.toContain("/keyrune.svg");
      console.info(`KeyruneDefs only: ${size(code)}`);
    });

    it("bundles only the gradients for a bundle that uses only ManaDefs", async () => {
      const code = await bundle(
        `import { ManaDefs } from "@mtgkit/react";\nexport default ManaDefs;\n`
      );
      expect(code).toContain("ms-defs");
      expect(code).toContain("ms-grad-multicolor");
      expect(code).not.toContain("ss-defs");
      expect(code).not.toContain("ss-grad");
      expect(code).not.toContain("/keyrune.svg");
      expect(code).not.toContain("/mana.svg");
      console.info(`ManaDefs only: ${size(code)}`);
    });

    it("bundles one imported icon's data and no other", async () => {
      const code = await bundle(
        `import { createElement } from "react";\nimport { Keyrune } from "@mtgkit/react";\nimport { ssLeg } from "@mtgkit/keyrune/icons";\nexport default () => createElement(Keyrune, { icon: ssLeg });\n`
      );
      expect(code).toContain(ssLeg.layers[0]?.d);
      expect(code).not.toContain(ssLea.layers[0]?.d);
      console.info(`Keyrune with ssLeg inline: ${size(code)}`);
    });
  });

  describe("react server components", () => {
    const reactServer = Object.keys(
      // React's server build, which the `react-server` condition gives server components: no createContext, no useContext.
      createRequire(import.meta.url)(
        join(
          dirname(createRequire(import.meta.url).resolve("react/package.json")),
          "react.react-server.js"
        )
      ) as object
    );

    /** The built modules a server component loads from `file`, stopping at `"use client"` modules, which an RSC bundler replaces with client references. */
    const serverGraph = (file: string, seen = new Set<string>()): string[] => {
      if (seen.has(file) || built(file).startsWith('"use client"')) return [];
      seen.add(file);
      return [
        file,
        ...[...built(file).matchAll(/from "\.\/(?<next>[^"]+)"/gu)].flatMap(
          ({ groups }) => serverGraph(groups?.next ?? "", seen)
        )
      ];
    };

    it("marks only the sprite provider's module as client code", () => {
      expect(built("sprites.mjs")).toMatch(/^"use client";/u);
      for (const file of ["index", "server", "keyrune", "mana", "svg"]) {
        expect(built(`${file}.mjs`)).not.toMatch(/^\s*"use client"/mu);
      }
    });

    it("loads nothing from react that its server build lacks", () => {
      const graph = serverGraph("server.mjs");
      expect(graph.toSorted()).toEqual([
        "keyrune.mjs",
        "mana.mjs",
        "server.mjs",
        "svg.mjs"
      ]);
      const imports = graph.flatMap((file) =>
        [
          ...built(file).matchAll(
            /import \{(?<names>[^}]*)\} from "(?<source>[^"]+)"/gu
          )
        ].map(({ groups }) => ({
          source: groups?.source ?? "",
          names: (groups?.names ?? "")
            .split(",")
            .map((name) => name.trim().split(" ")[0] ?? "")
        }))
      );
      expect(
        [...new Set(imports.map(({ source }) => source))]
          .filter((source) => !source.startsWith("./"))
          .toSorted()
      ).toEqual(["@mtgkit/keyrune", "@mtgkit/mana", "react"]);
      const fromReact = imports
        .filter(({ source }) => source === "react")
        .flatMap(({ names }) => names);
      expect(fromReact.length).toBeGreaterThan(0);
      expect(fromReact.filter((name) => !reactServer.includes(name))).toEqual(
        []
      );
    });

    it("resolves the server entry under the react-server condition", () => {
      const manifest = JSON.parse(
        readFileSync(join(packageDir, "package.json"), "utf8")
      ) as { exports: Record<string, Record<string, string>> };
      const root = manifest.exports["."] ?? {};
      const conditions = Object.keys(root);
      expect(root["react-server"]).toBe("./dist/server.mjs");
      expect(root.default).toBe("./dist/index.mjs");
      // Conditions match in the order the object lists them, so `react-server` must come before `default`.
      expect(conditions.indexOf("react-server")).toBeLessThan(
        conditions.indexOf("default")
      );
    });
  });
});
