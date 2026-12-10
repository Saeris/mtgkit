import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { diffFiles, identifier, readSvgFont } from "@mtgkit/icon-pipeline";
import sharp from "sharp";
import { optimize } from "svgo";
import { describe, expect, it } from "vite-plus/test";
import {
  generate,
  generatedDir,
  svgFile,
  upstreamDir
} from "../../scripts/generate";
import * as iconExports from "../generated/icons";
import { numerals } from "../generated/layouts";
import {
  categories,
  paints,
  resolveSymbol,
  symbols,
  upstreamVersion,
  type IconData
} from "../index";

// Generating takes a few seconds, so the tests that need it share one run.
let cached: ReturnType<typeof generate> | undefined;
const generated = () => {
  cached ??= generate();
  return cached;
};

const file = (path: string) => readFileSync(join(generatedDir, path), "utf8");
const upstream = (path: string) =>
  readFileSync(join(upstreamDir, path), "utf8");

describe("src/generated", () => {
  it("is what `vp run generate` produces from the installed mana-font (run it after bumping mana-font)", () => {
    expect(diffFiles(generatedDir, generated().files)).toEqual([]);
  });

  it("has no file name Windows cannot check out", () => {
    const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
    expect(
      [...generated().files.keys()].filter((path) =>
        reserved.test(path.split("/").at(-1)!)
      )
    ).toEqual([]);
  });

  it("names the upstream version it came from", () => {
    const manifest = JSON.parse(upstream("package.json")) as {
      version: string;
    };
    expect(upstreamVersion).toBe(manifest.version);
    expect(JSON.parse(file("metadata.json"))).toMatchObject({
      upstreamVersion
    });
  });

  it("publishes in metadata.json what metadata.ts exports, and none of iconElement's layouts or the generator's bookkeeping", () => {
    const metadata = JSON.parse(file("metadata.json")) as {
      symbols: object[];
    };
    expect(Object.keys(metadata)).toEqual([
      "upstreamVersion",
      "categories",
      "aliases",
      "symbols"
    ]);
    expect(metadata.symbols).toEqual(symbols);
  });

  it("ships upstream's licence beside the glyphs and a notice in every image", () => {
    const licence = file("MANA-LICENSE.md");
    expect(licence).toContain("SIL OFL 1.1");
    expect(licence).toContain("MIT License");
    expect(licence).toContain("copyright Wizards of the Coast");
    expect(file("sprite.svg")).toContain("see MANA-LICENSE.md");
    expect(file("svg/w.svg")).toContain("Andrew Gioia");
  });
});

describe("upstream coverage", () => {
  it("has a symbol for every class upstream's stylesheet gives a glyph, in its order", () => {
    // `.ms-w::before { content: "\e600"; }`: every lone class with a glyph of its own.
    const classes = [
      ...upstream("css/mana.css").matchAll(
        /(?<selectors>[^{}]+)\{[^{}]*?\bcontent:\s*"\\e[0-9a-f]{3}"[^{}]*\}/g
      )
    ].flatMap(({ groups }) =>
      groups!
        .selectors!.split(",")
        .map(
          (selector) =>
            /^\s*\.ms-(?<code>[\w-]+)::before\s*$/.exec(selector)?.groups!.code
        )
        .filter((code) => code !== undefined)
    );
    expect(symbols.map(({ code }) => code)).toEqual([...new Set(classes)]);
    expect(symbols).toHaveLength(560);
  });

  it("covers every symbol upstream's icon page lists", () => {
    const documented = [
      ...upstream("docs/icons.html").matchAll(
        /<i class="ms ms-(?<code>[\w-]+)(?: ms-cost)?"><\/i>/g
      )
    ].map((m) => m.groups!.code!);
    expect(documented.length).toBeGreaterThan(350);
    expect(documented.filter((code) => !resolveSymbol(code))).toEqual([]);
  });

  it("gives every symbol a name, one of upstream's categories and an exported icon", () => {
    const exported = new Set(Object.keys(iconExports));
    const incomplete = symbols.filter(
      ({ name, category, icon }) =>
        name === "" ||
        !categories.includes(category) ||
        !exported.has(identifier("ms", icon))
    );
    expect(incomplete.map(({ code }) => code)).toEqual([]);
    const headings = [
      ...upstream("docs/icons.html").matchAll(
        /<h4[^>]*>(?<heading>[^<]*)<\/h4>/g
      )
    ].map((m) => m.groups!.heading!.replaceAll("&amp;", "&"));
    expect(categories.toSorted()).toEqual(headings.toSorted());
  });

  it("takes names from upstream's icon page and spells out the rest", () => {
    const names = new Map(symbols.map(({ code, name }) => [code, name]));
    expect(names.get("w")).toBe("White");
    expect(names.get("wu")).toBe("White or Blue");
    expect(names.get("2w")).toBe("Two Generic or White");
    expect(names.get("gup")).toBe("Green or Blue Phyrexian");
    expect(names.get("wp")).toBe("White Phyrexian");
    expect(names.get("ability-flying")).toBe("Flying");
  });

  it("corrects the one plain typo in upstream's names, and only while upstream still has it", () => {
    // `generate` throws once upstream fixes it, so the correction cannot outlive the typo.
    expect(upstream("docs/icons.html")).toContain("The Ring Tempts Your");
    expect(resolveSymbol("ability-the-ring-tempts-you")!.name).toBe(
      "The Ring Tempts You"
    );
  });

  it("accounts for every upstream SVG file: each draws a glyph some icon uses", () => {
    const files = readdirSync(join(upstreamDir, "svg")).map((name) =>
      name.replace(/\.svg$/, "")
    );
    expect(files).toHaveLength(308);
    expect(Object.keys(generated().svgMap).toSorted()).toEqual(
      files.toSorted()
    );
  });
});

describe("aliases", () => {
  it("resolves classes drawn and styled alike to one icon, keeping their own name and category", () => {
    expect(resolveSymbol("energy")).toMatchObject({
      code: "energy",
      icon: "e"
    });
    expect(resolveSymbol("counter-goad")).toMatchObject({
      icon: "ability-goad",
      category: "Print/Punch-out Counters"
    });
    expect(iconExports.msEnergy).toBe(iconExports.msE);
  });

  it("keeps a symbol its own icon when upstream styles it differently from a symbol drawn the same", () => {
    // `.ms-cost.ms-wp` is white and scaled, `.ms-cost.ms-p` grey; `.ms-cost.ms-tap-alt` is scaled, tap-3ed is not.
    expect(resolveSymbol("wp")!.icon).not.toBe(resolveSymbol("p")!.icon);
    expect(resolveSymbol("tap-3ed")!.icon).not.toBe(
      resolveSymbol("tap-alt")!.icon
    );
  });

  it("covers upstream's _aliases.scss, except the school watermarks its compiled CSS does not give the duo layers", () => {
    // `.#{variables.$ms-prefix}-watermark { &-azorius { @extend .#{variables.$ms-prefix}-guild-azorius; } }`, skipping the colour indicator classes, which are not symbols.
    let block = "";
    const pairs: (readonly [string, string])[] = [];
    for (const line of upstream("sass/_aliases.scss").split("\n")) {
      block =
        /^\.#\{variables\.\$ms-prefix\}-(?<block>[\w-]+) \{/.exec(line)?.groups!
          .block ?? block;
      const extend =
        /&-(?<alias>[\w-]+) \{ @extend \.#\{variables\.\$ms-prefix\}-(?<target>[\w-]+); \}/.exec(
          line
        )?.groups;
      if (extend && block !== "ci") {
        pairs.push([`${block}-${extend.alias}`, extend.target!]);
      }
    }
    expect(pairs.length).toBeGreaterThan(70);
    const apart = pairs
      .filter(
        ([alias, target]) =>
          resolveSymbol(alias)!.icon !== resolveSymbol(target)!.icon
      )
      .map(([alias]) => alias);
    expect(apart).toEqual([
      "watermark-lorehold",
      "watermark-prismari",
      "watermark-quandrix",
      "watermark-silverquill",
      "watermark-witherbloom"
    ]);
  });
});

describe("sprite.svg", () => {
  const sprite = file("sprite.svg");

  it("is well-formed XML", () => {
    expect(() => optimize(sprite, { plugins: [] })).not.toThrow();
  });

  it("has exactly one symbol and one view per icon", () => {
    const icons = [...new Set(symbols.map(({ icon }) => icon))];
    expect(
      [...sprite.matchAll(/<symbol id="ms-(?<id>[^"]+)"/g)]
        .map((m) => m.groups!.id!)
        .toSorted()
    ).toEqual(icons.toSorted());
    expect(
      [...sprite.matchAll(/<view id="ms-(?<id>[^"]+)-view"/g)]
        .map((m) => m.groups!.id!)
        .toSorted()
    ).toEqual(icons.toSorted());
  });

  it("carries the gradients `ms-mechanic` and `ms-grad` point at", () => {
    for (const id of ["ms-grad-mechanic", "ms-grad-multicolor"]) {
      expect(sprite).toContain(`<linearGradient id="${id}"`);
      expect(file("mana.css")).toContain(`url(#${id})`);
    }
  });

  it("has every glyph a cost places on its own", () => {
    const placed = generated().symbols.flatMap(({ cost }) =>
      (cost?.parts ?? []).flatMap(({ icon }) => (icon ? [icon] : []))
    );
    expect(placed.length).toBeGreaterThan(0);
    expect(
      placed.filter((icon) => !sprite.includes(`<symbol id="ms-${icon}"`))
    ).toEqual([]);
  });
});

describe("loyalty numbers", () => {
  it("has an outline for every character a loyalty symbol writes", () => {
    const written = new Set(
      // Loyalty numbers are ASCII (`+12`), so splitting into UTF-16 units splits them into characters.
      generated().symbols.flatMap(({ loyalty }) =>
        (loyalty?.text.join("") ?? "").split("")
      )
    );
    expect([...written].toSorted()).toEqual(Object.keys(numerals).toSorted());
    expect(written).toEqual(new Set("+-0123456789".split("")));
  });

  it("draws Mana's own numerals, not MPlantin's outlines", () => {
    const plantin = readSvgFont(join(upstreamDir, "fonts/mplantin.svg"), {
      emHeight: 1000,
      precision: 0
    });
    const metadata = file("layouts.ts");
    for (const digit of "0123456789") {
      const outline = plantin
        .get(digit.codePointAt(0)!.toString(16))!
        .glyph.paths.join("");
      expect(metadata).not.toContain(outline.slice(0, 40));
    }
  });
});

/** The preludes of a stylesheet's top-level statements, comments removed: `@layer mtgkit` for a layer block, a selector for a rule. Text outside any block (a stray `@import …;`) joins the next prelude or ends the list. */
const topLevel = (css: string): string[] => {
  const text = css.replaceAll(/\/\*[\s\S]*?\*\//g, "");
  const preludes: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{" && depth++ === 0) {
      preludes.push(text.slice(start, i).trim());
    } else if (text[i] === "}" && --depth === 0) {
      start = i + 1;
    }
  }
  const rest = text.slice(start).trim();
  return rest ? [...preludes, rest] : preludes;
};

/** Each `var(--{prefix}x, fallback)` in the rules of `css` as `[x, fallback]`, and how many times the rules mention the prefix at all. */
const tokenReads = (source: string, prefix: string) => {
  const css = source.replaceAll(/\/\*[\s\S]*?\*\//g, "");
  return {
    mentions: css.split(prefix).length - 1,
    reads: [
      ...css.matchAll(
        new RegExp(
          String.raw`var\(${prefix}(?<name>[a-z]+), (?<colour>[^)]+)\)`,
          "g"
        )
      )
    ].map(({ groups }) => [groups!.name!, groups!.colour!] as const)
  };
};

describe("the shipped stylesheets", () => {
  // An unlayered author rule beats every layered one, so a rule emitted outside the layer would silently outrank every consumer override that relies on the layer, and one in a second layer would split the package's own cascade.
  it.each(["mana.css", "icons.css"])(
    "%s is the licence notice, then every rule in one `@layer mtgkit` block",
    (name) => {
      const css = file(name);
      expect(css).toMatch(
        /^\/\* Generated from Mana [^*]*\*\/\n\n@layer mtgkit \{\n/
      );
      expect(topLevel(css)).toEqual(["@layer mtgkit"]);
    }
  );

  // Upstream's own values, read from its CSS without the generator, so a token's fallback cannot drift from the colour upstream ships.
  const css = upstream("css/mana.css");
  const costOf = (colour: string): string =>
    new RegExp(
      String.raw`\.ms-cost\.ms-${colour}\b[^{]*\{\s*background-color:\s*(?<value>#[0-9a-f]+);`,
      "i"
    ).exec(css)!.groups!.value!;
  const paletteOf = (colour: string): string =>
    new RegExp(
      String.raw`--ms-mana-${colour}:\s*(?<value>#[0-9a-f]+);`,
      "i"
    ).exec(css)!.groups!.value!;

  it("reads each colour's cost circle through --ms-cost-{colour} with upstream's colour as the fallback, and never declares the token", () => {
    const { mentions, reads } = tokenReads(file("mana.css"), "--ms-cost-");
    // Every mention is a read with a fallback, so nothing sets a token on an element and blocks an ancestor's.
    expect(reads).toHaveLength(mentions);
    expect(new Set(reads.map(([name]) => name))).toEqual(
      new Set(["w", "u", "b", "r", "g"])
    );
    expect(reads.filter(([name, colour]) => colour !== costOf(name))).toEqual(
      []
    );
    // The Phyrexian symbols share their colour's circle upstream, so they share its token.
    expect(file("mana.css")).toContain(
      `.ms-cost.ms-w, .ms-cost.ms-wp { --ms-cost: var(--ms-cost-w, ${costOf("w")}); }`
    );
  });

  it("reads upstream's split cost palette (--ms-mana-{colour}) with upstream's colours as the fallbacks, and no longer declares it on .ms, where an ancestor could not set it", () => {
    const { mentions, reads } = tokenReads(file("mana.css"), "--ms-mana-");
    expect(reads).toHaveLength(mentions);
    expect(new Set(reads.map(([name]) => name))).toEqual(
      new Set(["w", "u", "b", "r", "g", "c"])
    );
    expect(
      reads.filter(([name, colour]) => colour !== paletteOf(name))
    ).toEqual([]);
  });
});

describe("mana.css", () => {
  /** Each rule's selector and declarations, `@supports` blocks included. */
  const rules = [
    ...file("mana.css")
      .replaceAll(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/(?<selector>[^{}@]+)\{(?<body>[^{}]*)\}/g)
  ].map(({ groups }) => ({
    selector: groups!.selector!.trim(),
    properties: [...groups!.body!.matchAll(/(?<property>[\w-]+)\s*:/g)].map(
      (m) => m.groups!.property!
    )
  }));

  it("sets no height or width that could beat a caller's own on the <svg>, since author CSS outranks SVG attributes", () => {
    // A rule may size CSS image icons (`:not(svg)`), the zero-size defs holder, or an <svg> only while it has no attribute of its own. A colour indicator (`ms-ci`) is a CSS box with no glyph, which iconElement draws as an empty width="0" <svg>, so its size can only come from CSS.
    const overriding = rules.flatMap(({ selector, properties }) =>
      (["height", "width"] as const)
        .filter((property) => properties.includes(property))
        .flatMap((property) =>
          // The selector list's own commas, not those inside `:not(…)`.
          selector
            .split(/,(?![^(]*\))/)
            .map((part) => part.trim())
            .filter(
              (part) =>
                !/:not\([^)]*\bsvg\b/.test(part) &&
                !part.startsWith("svg.ms-defs") &&
                part !== ".ms-ci" &&
                !part.includes(`:not([${property}])`)
            )
            .map((part) => `${part} { ${property} }`)
        )
    );
    expect(overriding).toEqual([]);
    expect(rules.map(({ selector }) => selector)).toEqual(
      expect.arrayContaining(["svg.ms:not([width])", ":where(.ms:not(svg))"])
    );
  });
});

/** The share of a render's pixels that are opaque and nearly black. */
const blackShare = async (svg: string): Promise<number> => {
  const { data, info } = await sharp(Buffer.from(svg), { density: 288 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let black = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (
      data[i + 3]! > 128 &&
      data[i]! < 40 &&
      data[i + 1]! < 40 &&
      data[i + 2]! < 40
    ) {
      black += 1;
    }
  }
  return black / (info.width * info.height);
};
/** A paint's fallback, the colour a browser uses with no custom property set: `env(--a, var(--a, env(--b, var(--b, red))))` is red. */
const fallback = (paint: string): string => {
  const inner = /^env\((?<name>--[\w-]+), var\(\k<name>, (?<rest>.*)\)\)$/.exec(
    paint
  );
  return inner ? fallback(inner.groups!.rest!) : paint;
};
/** What a browser draws with no stylesheet, built from the icon data: each layer in its paint's fallback (the text colour is black), and none of the optional ones. */
const plain = ({ viewBox, layers }: IconData): string => {
  const [, , width, height] = viewBox.split(" ").map(Number);
  const paths = layers.map(({ role, d }) => {
    const fill = fallback(paints[role].fill);
    return `<path fill="${fill === "currentColor" ? "#000" : fill}" d="${d}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${Math.round((width! / height!) * 3200) / 100}" height="32">${paths.join("")}</svg>`;
};
describe("svg/*.svg", () => {
  const multiLayer = Object.values(iconExports).filter(
    ({ layers }) => layers.length > 1
  );

  it("renders multi-layer icons in librsvg (sharp) as a browser does without a stylesheet, not with every hidden layer painted black", async () => {
    expect(new Set(multiLayer).size).toBeGreaterThan(20);
    const renders = await Promise.all(
      [...new Set(multiLayer)].map(async (icon) => ({
        code: icon.code,
        rendered: await blackShare(file(svgFile(icon.code))),
        expected: await blackShare(plain(icon))
      }))
    );
    const wrong = renders
      .filter(({ rendered, expected }) => Math.abs(rendered - expected) > 0.005)
      .map(({ code, rendered }) => `${code}: ${rendered.toFixed(3)}`);
    expect(wrong).toEqual([]);
  });

  it("keeps the env()/var() paints for browsers in a <style>, and plain attributes elsewhere, while the sprite keeps them as attributes", () => {
    const multicolor = file("svg/multicolor.svg");
    expect(multicolor).toContain(
      `[data-role="inner"]{fill:env(--ms-inner, var(--ms-inner, none))}`
    );
    expect(multicolor).not.toMatch(/<path[^>]*(?:env|var)\(/);
    expect(file("sprite.svg")).not.toContain("<style");
    expect(file("sprite.svg")).toMatch(/<path fill="env\(--ms-/);
  });
});
