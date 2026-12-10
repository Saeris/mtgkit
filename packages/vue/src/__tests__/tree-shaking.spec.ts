import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ssLea, ssLeg } from "@mtgkit/keyrune/icons";
import { msW } from "@mtgkit/mana/icons";
import { build, defaultClientConditions } from "vite-plus";
import { build as pack } from "vite-plus/pack";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

const packageDir = join(import.meta.dirname, "../..");
// Inside the package, so the bundles resolve `@mtgkit/*` through the workspace's node_modules as a consumer's would.
const modules = join(packageDir, "node_modules");
mkdirSync(modules, { recursive: true });
const temp = mkdtempSync(join(modules, ".tree-shaking-"));
const dist = join(temp, "dist");

/** Bundles `source` for the browser with Vue left external, and returns the code. `@mtgkit/vue` is the package as `vp pack` builds it (one module, so unused exports have to be dropped statement by statement); the cores resolve to their source, as in every test here. */
const bundle = async (source: string): Promise<string> => {
  const entry = join(temp, `${crypto.randomUUID()}.js`);
  writeFileSync(
    entry,
    source.replace("@mtgkit/vue", join(dist, "index.mjs").replaceAll("\\", "/"))
  );
  const output = await build({
    configFile: false,
    logLevel: "silent",
    root: temp,
    resolve: { conditions: ["@mtgkit/source", ...defaultClientConditions] },
    build: {
      write: false,
      lib: { entry, formats: ["es"], fileName: "out" },
      rolldownOptions: { external: ["vue"] }
    }
  });
  return (Array.isArray(output) ? output : [output])
    .flatMap((result) => ("output" in result ? result.output : []))
    .map((chunk) => ("code" in chunk ? chunk.code : ""))
    .join("");
};

describe("tree-shaking", () => {
  beforeAll(async () => {
    // The `pack` block of vite.config.ts, without declarations, into the temporary folder.
    await pack({
      config: false,
      cwd: packageDir,
      entry: { index: "src/index.ts" },
      outDir: dist,
      dts: false,
      logLevel: "silent"
    });
  });
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  it("leaves Mana's code and data out of a bundle that uses only Keyrune", async () => {
    const code = await bundle(
      `import { Keyrune } from "@mtgkit/vue";\nexport default Keyrune;\n`
    );
    expect(code).toContain("/keyrune.svg");
    expect(code).not.toContain("/mana.svg");
    expect(code).not.toContain("ms-cost");
    expect(code).not.toContain("loyalty");
  });

  it("leaves Keyrune's code and data out of a bundle that uses only Mana", async () => {
    const code = await bundle(
      `import { Mana } from "@mtgkit/vue";\nexport default Mana;\n`
    );
    expect(code).toContain("/mana.svg");
    expect(code).not.toContain("/keyrune.svg");
    expect(code).not.toContain("ss-grad");
  });

  // A page with only Keyrune's gradient icons should not pay for Mana's core to place the defs, nor for the icon components it does not render.
  it("leaves Mana and the icon components out of a bundle that uses only KeyruneDefs", async () => {
    const code = await bundle(
      `import { KeyruneDefs } from "@mtgkit/vue";\nexport default KeyruneDefs;\n`
    );
    expect(code).toContain("ss-defs");
    expect(code).toContain("ss-grad-mythic");
    expect(code).not.toContain("ms-defs");
    expect(code).not.toContain("ms-grad");
    expect(code).not.toContain("/mana.svg");
    expect(code).not.toContain("/keyrune.svg");
  });

  it("leaves Keyrune and the icon components out of a bundle that uses only ManaDefs", async () => {
    const code = await bundle(
      `import { ManaDefs } from "@mtgkit/vue";\nexport default ManaDefs;\n`
    );
    expect(code).toContain("ms-defs");
    expect(code).toContain("ms-grad-multicolor");
    expect(code).not.toContain("ss-defs");
    expect(code).not.toContain("ss-grad");
    expect(code).not.toContain("/keyrune.svg");
    expect(code).not.toContain("/mana.svg");
  });

  it("bundles only the icon data a bundle imports", async () => {
    const code = await bundle(
      [
        `import { Keyrune, Mana } from "@mtgkit/vue";`,
        `import { ssLeg } from "@mtgkit/keyrune/icons";`,
        `import { msW } from "@mtgkit/mana/icons";`,
        `export default [Keyrune, Mana, ssLeg, msW];`
      ].join("\n")
    );
    // Both families' markers are there when both are used, so their absence above means something.
    expect(code).toContain("/keyrune.svg");
    expect(code).toContain("/mana.svg");
    expect(code).toContain(ssLeg.layers[0]!.d);
    expect(code).toContain(msW.layers[0]!.d);
    expect(code).not.toContain(ssLea.layers[0]!.d);
  });
});
