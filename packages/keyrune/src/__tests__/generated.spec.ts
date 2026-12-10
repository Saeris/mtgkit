import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  diffFiles,
  identifier,
  pathBounds,
  readSvgFile,
  readSvgFont
} from "@mtgkit/icon-pipeline";
import sharp from "sharp";
import { optimize } from "svgo";
import { describe, expect, it } from "vite-plus/test";
import {
  excludedSvgs,
  generate,
  generatedDir,
  svgFile,
  svgGlyphs,
  upstreamDir
} from "../../scripts/generate";
import { snapshotFile } from "../../scripts/sets";
import { readCatalogue, readRarities } from "../../scripts/upstream";
import * as iconExports from "../generated/icons";
import {
  fallbackSet,
  paints,
  resolveSet,
  sets,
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

describe("src/generated", () => {
  it("is what `vp run generate` produces from the installed keyrune (run it after bumping keyrune)", () => {
    expect(diffFiles(generatedDir, generated().files)).toEqual([]);
  });

  it("has no file name Windows cannot check out (`con` is `svg/con_.svg`, as upstream names it)", () => {
    const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
    expect(
      [...generated().files.keys()].filter((path) =>
        reserved.test(path.split("/").at(-1)!)
      )
    ).toEqual([]);
    expect(generated().files.has("svg/con_.svg")).toBe(true);
  });

  it("names the upstream version it came from", () => {
    const upstream = JSON.parse(
      readFileSync(join(upstreamDir, "package.json"), "utf8")
    ) as { version: string };
    expect(upstreamVersion).toBe(upstream.version);
    expect(JSON.parse(file("metadata.json"))).toMatchObject({
      upstreamVersion
    });
  });

  it("keeps build-time bookkeeping out of the published metadata.json", () => {
    expect(Object.keys(JSON.parse(file("metadata.json")))).toEqual([
      "upstreamVersion",
      "fallbackSet",
      "categories",
      "rarities",
      "sets"
    ]);
  });

  it("ships upstream's licence beside the glyphs and a notice in every image", () => {
    expect(file("KEYRUNE-LICENSE.md")).toContain("GPL 3.0");
    expect(file("sprite.svg")).toContain("see KEYRUNE-LICENSE.md");
    expect(file("svg/leg.svg")).toContain("Andrew Gioia");
  });
});

describe("upstream coverage", () => {
  it("gives every set class in icons.less an icon, a name and a category (`Category` is a union of upstream's headings)", () => {
    const less = readFileSync(join(upstreamDir, "less/icons.less"), "utf8");
    const classes = [
      ...new Set(
        [...less.matchAll(/\.@\{ss-prefix\}-(?<code>[\w-]+):before/g)].map(
          ({ groups }) => groups!.code!
        )
      )
    ];
    expect(sets.map(({ code }) => code)).toEqual(classes);
    const exported = new Set(Object.keys(iconExports));
    const incomplete = sets.filter(
      ({ name, icon }) => name === "" || !exported.has(identifier("ss", icon))
    );
    expect(incomplete.map(({ code }) => code)).toEqual([]);
  });

  it("strips upstream's drawing notes from names but keeps real qualifiers", () => {
    // Upstream's own names, before Scryfall's replace them: they still name every code Scryfall does not have.
    const names = new Map(
      readCatalogue(join(upstreamDir, "less/icons.less")).map(
        ({ code, name }) => [code, name]
      )
    );
    expect(names.get("c16")).toBe("Commander 2016");
    expect(names.get("afr")).toBe("Adventures in the Forgotten Realms");
    expect(names.get("sld")).toBe("Secret Lair Drop");
    expect(names.get("1e")).toBe("Alpha (MODO)");
    expect(names.get("ice2")).toBe("Ice Age (Original)");
    expect(names.get("psld")).toBe("Secret Lair Drop Promos");
  });

  it("accounts for every upstream SVG file: it draws a glyph an icon uses, or is excluded with a reason", () => {
    const files = readdirSync(join(upstreamDir, "svg")).map((name) =>
      name.replace(/\.svg$/, "")
    );
    const { svgMap } = generated();
    expect(files).toHaveLength(434);
    expect(
      files.filter((name) => !(name in svgMap || name in excludedSvgs))
    ).toEqual([]);
    expect(Object.keys(svgMap)).toHaveLength(
      files.length - Object.keys(excludedSvgs).length
    );
  });

  it("maps the SVG files that are not named after a glyph to a glyph of the same shape", () => {
    const font = readSvgFont(join(upstreamDir, "fonts/keyrune.svg"), {
      emHeight: 1024,
      precision: 0
    });
    // Same width and height (the font sometimes sits a few units lower than the SVG export).
    const different = Object.entries(svgGlyphs).filter(([name, codepoint]) => {
      const svg = pathBounds(
        readSvgFile(join(upstreamDir, `svg/${name}.svg`)).paths.join("")
      ).map((value) => value * 32);
      const glyph = pathBounds(font.get(codepoint)!.glyph.paths.join(""));
      return (
        Math.abs(svg[2]! - svg[0]! - (glyph[2] - glyph[0])) >= 4 ||
        Math.abs(svg[3]! - svg[1]! - (glyph[3] - glyph[1])) >= 4
      );
    });
    expect(different).toEqual([]);
  });

  it("draws unknown codes with upstream's default glyph", () => {
    expect(fallbackSet).toBe("pmtg1");
  });
});

describe("aliases", () => {
  it("resolves classes that share a drawing to one icon", () => {
    expect(resolveSet("xdnd")).toMatchObject({
      code: "xdnd",
      icon: "afr",
      category: "Core"
    });
    // An alias keeps its own name and category: Secret Lair Drop reuses the Media Insert symbol.
    expect(resolveSet("sld")).toMatchObject({
      name: "Secret Lair Drop",
      category: "Secret Lairs",
      icon: "pmei"
    });
    expect(iconExports.ssSld).toBe(iconExports.ssPmei);
  });
});

const set = (code: string) => resolveSet(code)!;

// The names are what the docs site, the Figma plugin and every app built on the package show, so a wrong one is a visible bug.
describe("set names and release dates", () => {
  it("takes Scryfall's name where upstream's comment names another set", () => {
    expect(set("xln").name).toBe("Ixalan");
    expect(set("rix").name).toBe("Rivals of Ixalan");
    expect(set("plc").name).toBe("Planar Chaos");
    expect(set("sir").name).toBe("Shadows over Innistrad Remastered");
  });

  it("names a From the Vault or Duel Decks set with its series, not one bare word", () => {
    expect(set("v09").name).toBe("From the Vault: Exiled");
    expect(set("dd2").name).toBe("Duel Decks: Jace vs. Chandra");
  });

  it("gives each Alchemy set its own name, not the name of its year's symbol", () => {
    expect(set("ybro").name).toBe("Alchemy: The Brothers' War");
    expect(set("yone").name).toBe("Alchemy: Phyrexia");
    // `y23` is the 2023 year's symbol; Alchemy: Dominaria is `ydmu`.
    expect(set("y23").name).toBe("Alchemy 2023");
  });

  it("lets codes share a name only when they are one set, so they share a date too", () => {
    const dates = new Map<string, Set<string | undefined>>();
    for (const { name, released } of sets) {
      dates.set(name, (dates.get(name) ?? new Set()).add(released));
    }
    expect([...dates].filter(([, days]) => days.size > 1)).toEqual([]);
  });

  it("reads `evg` as Keyrune means it, the 2007 Duel Deck, where Scryfall's `evg` is the 2014 anthology", () => {
    expect(set("evg")).toMatchObject({
      name: "Duel Decks: Elves vs. Goblins",
      released: "2007-11-16"
    });
  });

  it("dates a second code for a set with that set's date, but not a code that only borrows a drawing", () => {
    expect(set("xdnd").released).toBe(set("afr").released);
    // Heroes of the Realm is drawn with the Media Insert symbol but is a product of its own.
    expect(set("htr").icon).toBe("pmei");
    expect(set("htr")).toMatchObject({
      name: "2016 Heroes of the Realm",
      released: "2017-09-20"
    });
  });

  it("keeps upstream's name, and no date, for a symbol that is no set Scryfall knows", () => {
    expect(set("pmtg1").name).toBe("Magic symbol");
    expect(set("pmtg1").released).toBeUndefined();
  });

  it("dates sets with real `YYYY-MM-DD` days, which sort as strings", () => {
    const invalid = sets.filter(
      ({ released }) =>
        released !== undefined &&
        !(
          /^\d{4}-\d{2}-\d{2}$/.test(released) &&
          new Date(`${released}T00:00:00Z`).toISOString().startsWith(released)
        )
    );
    expect(invalid).toEqual([]);
  });

  it("has no HTML entity or stray whitespace in any name, which consumers would show verbatim", () => {
    const names = [
      ...sets.map(({ name }) => name),
      ...Object.values(iconExports).map(({ name }) => name)
    ];
    expect(
      names.filter(
        (name) =>
          /&(?:[a-z]+|#\d+);/i.test(name) ||
          name !== name.trim() ||
          /\s{2}/.test(name)
      )
    ).toEqual([]);
  });
});

describe("scryfall-sets.json", () => {
  it("holds only each set's name and release date, sorted by code, so a refresh diffs readably", () => {
    const snapshot = JSON.parse(readFileSync(snapshotFile, "utf8")) as Record<
      string,
      object
    >;
    const codes = Object.keys(snapshot);
    expect(codes).toEqual(codes.toSorted());
    expect(
      Object.entries(snapshot).filter(
        ([, facts]) =>
          !("name" in facts) ||
          Object.keys(facts).some(
            (key) => key !== "name" && key !== "released_at"
          )
      )
    ).toEqual([]);
  });
});

describe("sprite.svg", () => {
  const sprite = file("sprite.svg");

  it("is well-formed XML", () => {
    expect(() => optimize(sprite, { plugins: [] })).not.toThrow();
  });

  it("has exactly one symbol and one view per icon, ids prefixed `ss-` so a page can inline it beside Mana's sprite (`2u` and `br` are codes in both)", () => {
    const icons = [...new Set(sets.map(({ icon }) => `ss-${icon}`))];
    expect(
      [...sprite.matchAll(/<symbol id="(?<id>[^"]+)"/g)]
        .map(({ groups }) => groups!.id!)
        .toSorted()
    ).toEqual(icons.toSorted());
    expect(
      [...sprite.matchAll(/<view id="(?<id>[^"]+)-view"/g)]
        .map(({ groups }) => groups!.id!)
        .toSorted()
    ).toEqual(icons.toSorted());
  });

  it("carries the gradients `.ss-grad` points at", () => {
    for (const name of [
      "common",
      "uncommon",
      "rare",
      "mythic",
      "timeshifted",
      "foil"
    ]) {
      expect(sprite).toContain(`<linearGradient id="ss-grad-${name}"`);
      expect(file("keyrune.css")).toContain(`url(#ss-grad-${name})`);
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

describe("the shipped stylesheets", () => {
  // An unlayered author rule beats every layered one, so a rule emitted outside the layer would silently outrank every consumer override that relies on the layer, and one in a second layer would split the package's own cascade.
  it.each(["keyrune.css", "icons.css"])(
    "%s is the licence notice, then every rule in one `@layer mtgkit` block",
    (name) => {
      const css = file(name);
      expect(css).toMatch(
        /^\/\* Generated from Keyrune [^*]*\*\/\n\n@layer mtgkit \{\n/
      );
      expect(topLevel(css)).toEqual(["@layer mtgkit"]);
    }
  );

  it("reads each rarity colour through its theme token with upstream's colour as the fallback, and never declares the token", () => {
    const css = file("keyrune.css").replaceAll(/\/\*[\s\S]*?\*\//g, "");
    const upstream = readRarities(join(upstreamDir, "less"));
    const mentions = css.match(/--ss-rarity-[\w-]+/g) ?? [];
    const reads = [
      ...css.matchAll(/var\(--ss-rarity-(?<name>[\w-]+), (?<colour>[^)]+)\)/g)
    ].map(({ groups }) => [groups!.name!, groups!.colour!]);
    // Every mention is a read with a fallback, so nothing sets a token on an element and blocks an ancestor's.
    expect(reads).toHaveLength(mentions.length);
    // Each is read twice, by the rarity's `color` and by the linked-parameters branch, and with no token set the colour is upstream's.
    const expected = Object.entries(upstream).map(([name, { color }]) => [
      name,
      color
    ]);
    expect(expected.map(([name]) => name)).toEqual([
      "common",
      "uncommon",
      "rare",
      "mythic",
      "timeshifted",
      "foil"
    ]);
    expect(reads).toHaveLength(expected.length * 2);
    for (const [name, colour] of expected) {
      expect(
        reads.filter((read) => read[0] === name && read[1] === colour)
      ).toHaveLength(2);
      expect(css).toContain(
        `.ss-${name} { color: var(--ss-rarity-${name}, ${colour}); }`
      );
    }
  });
});

describe("keyrune.css", () => {
  /** Each rule's selector and declarations, `@supports` blocks included. */
  const rules = [
    ...file("keyrune.css")
      .replaceAll(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/(?<selector>[^{}@]+)\{(?<body>[^{}]*)\}/g)
  ].map(({ groups }) => ({
    selector: groups!.selector!.trim(),
    properties: [...groups!.body!.matchAll(/(?<property>[\w-]+)\s*:/g)].map(
      (m) => m.groups!.property!
    )
  }));

  it("sets no height or width that could beat a caller's own on the <svg>, since author CSS outranks SVG attributes", () => {
    // A rule may size CSS image icons (`:not(svg)`), the zero-size defs holder, or an <svg> only while it has no attribute of its own.
    const overriding = rules.flatMap(({ selector, properties }) =>
      (["height", "width"] as const)
        .filter((property) => properties.includes(property))
        .flatMap((property) =>
          selector
            .split(",")
            .map((part) => part.trim())
            .filter(
              (part) =>
                !part.includes(":not(svg)") &&
                !part.startsWith("svg.ss-defs") &&
                !part.includes(`:not([${property}])`)
            )
            .map((part) => `${part} { ${property} }`)
        )
    );
    expect(overriding).toEqual([]);
    // The rules that do size icons are still there.
    expect(rules.map(({ selector }) => selector)).toEqual(
      expect.arrayContaining([
        "svg.ss:not([width])",
        ":where(.ss:not(svg))",
        ".ss.ss-fw:not([width])"
      ])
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
/** What a browser draws with no stylesheet, built from the icon data: the layers whose paint falls back to the text colour (black), and none of the optional ones. */
const plain = ({ viewBox, layers }: IconData): string => {
  const [, , width, height] = viewBox.split(" ").map(Number);
  const visible = layers.filter(
    ({ role }) => !/none\)+$/.test(paints[role].fill)
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${Math.round((width! / height!) * 3200) / 100}" height="32">${visible.map(({ d }) => `<path d="${d}"/>`).join("")}</svg>`;
};
describe("svg/*.svg", () => {
  const multiLayer = Object.values(iconExports).filter(
    ({ layers }) => layers.length > 1
  );

  it("renders multi-layer icons in librsvg (sharp) as a browser does without a stylesheet, not with every hidden layer painted black", async () => {
    expect(multiLayer.length).toBeGreaterThan(40);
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
    const fortyK = file("svg/40k.svg");
    expect(fortyK).toContain(
      `[data-role="highlight"]{fill:env(--ss-highlight, var(--ss-highlight, none))}`
    );
    expect(fortyK).not.toMatch(/<path[^>]*(?:env|var)\(/);
    expect(file("sprite.svg")).not.toContain("<style");
    expect(file("sprite.svg")).toMatch(/<path fill="env\(--ss-/);
  });
});
