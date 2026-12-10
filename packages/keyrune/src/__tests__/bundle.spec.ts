import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite-plus";
import { build as pack, type UserConfig } from "vite-plus/pack";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { ssLea, ssLeg } from "../generated/icons";

// What an app gets from the published build: the package packed with its own config into a temporary dist, then bundled and minified as an app bundler would.
const packageDir = fileURLToPath(new URL("../..", import.meta.url));
const cacheDir = join(packageDir, "node_modules", ".cache");
mkdirSync(cacheDir, { recursive: true });
const temp = mkdtempSync(join(cacheDir, "bundle-"));
const dist = join(temp, "dist").replaceAll("\\", "/");

let entries = 0;
const bundle = async (code: string): Promise<string> => {
  const entry = join(temp, `entry-${(entries += 1)}.js`);
  writeFileSync(entry, code);
  const output = await build({
    configFile: false,
    logLevel: "silent",
    root: temp,
    build: {
      write: false,
      minify: true,
      lib: { entry, formats: ["es"], fileName: "out" }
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
    const { default: config } = (await import(
      pathToFileURL(join(packageDir, "vite.config.ts")).href
    )) as { default: { pack: UserConfig[] } };
    for (const options of config.pack) {
      // oxlint-disable-next-line no-await-in-loop -- one after the other: both builds write into one folder
      await pack({
        ...options,
        config: false,
        cwd: packageDir,
        outDir: dist,
        // The config is two builds into one folder; cleaning would delete the first.
        clean: false,
        dts: false,
        sourcemap: false,
        report: false,
        logLevel: "silent"
      });
    }
  }, 60_000);
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  it("costs almost nothing for a constant: importing `sizes` does not pull in the set list", async () => {
    const code = await bundle(`export { sizes } from "${dist}/index.mjs";\n`);
    expect(code).not.toContain("Dominaria United");
    expect(code.length).toBeLessThan(1000);
    console.info(`{ sizes }: ${size(code)}`);
  });

  it("renders sprite-mode icons without set names, categories or dates, which only `sets` and `resolveSet` need", async () => {
    const code = await bundle(
      `export { iconElement, renderToString } from "${dist}/index.mjs";\n`
    );
    expect(code).not.toContain("Dominaria United");
    expect(code).not.toContain("Expansions");
    expect(code).not.toContain("2022-09-09");
    // The compact code table is there, and no path data.
    expect(code).toContain("dmu");
    expect(code).not.toContain(ssLeg.layers[0]!.d);
    expect(code.length).toBeLessThan(12_000);
    console.info(`{ iconElement, renderToString }: ${size(code)}`);
  });

  it("still gives the set list to those who import it", async () => {
    const code = await bundle(
      `export { sets, resolveSet } from "${dist}/index.mjs";\n`
    );
    expect(code).toContain("Dominaria United");
    console.info(`{ sets, resolveSet }: ${size(code)}`);
  });

  it("tree-shakes ./icons: a bundle importing one icon has no other icon's path data", async () => {
    const code = await bundle(`export { ssLeg } from "${dist}/icons.mjs";\n`);
    expect(code).toContain(ssLeg.layers[0]!.d);
    expect(code).not.toContain(ssLea.layers[0]!.d);
    // One icon's data is a few kilobytes, not the 400 KB module.
    expect(code.length).toBeLessThan(10_000);
  });
});
