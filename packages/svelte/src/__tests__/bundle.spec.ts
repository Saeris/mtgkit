import { resolve } from "node:path";
import type { IconData as KeyruneIcon } from "@mtgkit/keyrune";
import { ss40k, ssAfr, ssLeg } from "@mtgkit/keyrune/icons";
import type { IconData as ManaIcon } from "@mtgkit/mana";
import { msW } from "@mtgkit/mana/icons";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { build, normalizePath } from "vite";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { resolveSource } from "../../../../scripts/source-condition";

/** Bundles `code` for the browser as an app would, minified, with Svelte's runtime left out: what remains is this package and what it pulls in. */
const bundle = async (code: string): Promise<string> => {
  // The entry's id has a real directory, so its imports resolve from there.
  const entry = normalizePath(resolve("bundle-entry.js"));
  const result = await build({
    configFile: false,
    logLevel: "silent",
    plugins: [
      svelte(),
      resolveSource(),
      {
        name: "bundle-entry",
        resolveId: (id) => (id === entry ? entry : undefined),
        load: (id) => (id === entry ? code : undefined)
      }
    ],
    build: {
      write: false,
      rolldownOptions: {
        input: entry,
        preserveEntrySignatures: "strict",
        external: [/^svelte(?:\/|$)/]
      }
    }
  });
  if (!("output" in result)) throw new Error("expected one build output");
  return result.output
    .map((chunk) => (chunk.type === "chunk" ? chunk.code : ""))
    .join("");
};

const paths = (icons: readonly (KeyruneIcon | ManaIcon)[]): string[] =>
  icons.flatMap(({ layers }) => layers.map(({ d }) => d));

describe("tree-shaking", () => {
  const bundles: Record<
    "keyrune" | "mana" | "inline" | "keyruneDefs" | "manaDefs",
    string
  > = {
    keyrune: "",
    mana: "",
    inline: "",
    keyruneDefs: "",
    manaDefs: ""
  };
  beforeAll(async () => {
    [
      bundles.keyrune,
      bundles.mana,
      bundles.inline,
      bundles.keyruneDefs,
      bundles.manaDefs
    ] = await Promise.all([
      bundle('export { Keyrune } from "@mtgkit/svelte";'),
      bundle('export { Mana } from "@mtgkit/svelte";'),
      bundle(
        'export { Keyrune } from "@mtgkit/svelte"; export { ssLeg } from "@mtgkit/keyrune/icons";'
      ),
      bundle('export { KeyruneDefs } from "@mtgkit/svelte";'),
      bundle('export { ManaDefs } from "@mtgkit/svelte";')
    ]);
  }, 60_000);

  it("leaves Mana out of an app that uses only Keyrune", () => {
    expect(bundles.keyrune).toContain("/keyrune.svg");
    expect(bundles.keyrune).toContain("ss-grad");
    expect(bundles.keyrune).not.toContain("/mana.svg");
    expect(bundles.keyrune).not.toContain("ms-cost");
  });

  it("leaves Keyrune out of an app that uses only Mana", () => {
    expect(bundles.mana).toContain("/mana.svg");
    expect(bundles.mana).toContain("ms-cost");
    expect(bundles.mana).not.toContain("/keyrune.svg");
    expect(bundles.mana).not.toContain("ss-grad");
  });

  // A page with only Keyrune's gradient icons should not pay for Mana's core to place the defs, nor for the icon components it does not render.
  it("leaves Mana and the icon components out of an app that uses only KeyruneDefs", () => {
    expect(bundles.keyruneDefs).toContain("ss-defs");
    expect(bundles.keyruneDefs).toContain("ss-grad-mythic");
    expect(bundles.keyruneDefs).not.toContain("ms-defs");
    expect(bundles.keyruneDefs).not.toContain("ms-grad");
    expect(bundles.keyruneDefs).not.toContain("/mana.svg");
    expect(bundles.keyruneDefs).not.toContain("/keyrune.svg");
  });

  it("leaves Keyrune and the icon components out of an app that uses only ManaDefs", () => {
    expect(bundles.manaDefs).toContain("ms-defs");
    expect(bundles.manaDefs).toContain("ms-grad-multicolor");
    expect(bundles.manaDefs).not.toContain("ss-defs");
    expect(bundles.manaDefs).not.toContain("ss-grad");
    expect(bundles.manaDefs).not.toContain("/keyrune.svg");
    expect(bundles.manaDefs).not.toContain("/mana.svg");
  });

  it("ships only the icons an app imports, and no icon data in sprite mode", () => {
    for (const d of paths([ssLeg])) expect(bundles.inline).toContain(d);
    for (const d of paths([ss40k, ssAfr, msW])) {
      expect(bundles.inline).not.toContain(d);
    }
    for (const d of paths([ssLeg])) expect(bundles.keyrune).not.toContain(d);
    // One icon's worth of path data, not the whole set (about 400 KB).
    expect(bundles.inline.length - bundles.keyrune.length).toBeLessThan(2000);
  });
});
