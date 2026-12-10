// Generates src/generated from the pinned `keyrune` devDependency and the Scryfall snapshot beside this file (set names and release dates, see sets.ts): icon data, sprite, per-icon SVGs, stylesheets and metadata. Run `vp run generate` after bumping `keyrune` or `vp run sync-sets`; the output is committed. `vp test` fails while it is stale.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import {
  assembleIcon,
  identifier,
  readSvgFont,
  renderIconFile,
  renderIconsCss,
  renderIconsModule,
  renderSprite,
  writeFiles,
  type Family,
  type Glyph,
  type Icon
} from "@mtgkit/icon-pipeline";
import { paints, type LayerRole } from "../src/paints";
import { nameSets, readSnapshot } from "./sets";
import { layered, stylesheet, type ColourException } from "./stylesheet";
import {
  assertModelled,
  cascade,
  codepoint,
  rarityNames,
  readCatalogue,
  readRarities,
  readRules,
  type Pseudo
} from "./upstream";

export const upstreamDir = dirname(
  createRequire(import.meta.url).resolve("keyrune/package.json")
);
export const generatedDir = join(import.meta.dirname, "../src/generated");

/**
 * Upstream SVG files whose names are not glyph names in the font, mapped to the glyph they draw (checked by shape in the tests).
 */
export const svgGlyphs: Readonly<Record<string, string>> = {
  // Named `con_` on disk (its <title> is "con").
  con_: "e642",
  // The Avatar: The Last Airbender Eternal border, `tle-border` in the font.
  tle: "ea0b",
  // `Y26-Alchemy-2026` in the font.
  y26: "ea1b"
};

// Windows reserves these names whatever the extension, so `con.svg` could not be checked out there; upstream names it `con_.svg` too.
const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/** The per-icon file for an icon code, relative to src/generated. */
export const svgFile = (code: string): string =>
  `svg/${reserved.test(code) ? `${code}_` : code}.svg`;

/** Upstream SVG files no icon draws, and why. Every other file must map to a glyph some icon uses. */
export const excludedSvgs: Readonly<Record<string, string>> = {
  "tla-rarity":
    "A rarity layer for Avatar: The Last Airbender that matches no glyph in the font and no rule in the stylesheet; tla's bordered symbol uses `tla` itself.",
  "otc-inner":
    "duo.less draws Outlaws of Thunder Junction Commander's inner layer with the Secrets of Strixhaven Commander glyph (\\ea1d), so the font's otc-inner glyph is unused."
};

const modes = {
  plain: [],
  duo: ["ss-duo"],
  border: ["ss-border"],
  both: ["ss-duo", "ss-border"]
} as const satisfies Record<string, readonly string[]>;
type Mode = keyof typeof modes;

const isMode = (name: string): name is Mode => name in modes;

const classesFor = (code: string, mode: Mode, rarity?: string): Set<string> =>
  new Set([
    "ss",
    `ss-${code}`,
    ...modes[mode],
    ...(rarity ? [`ss-${rarity}`] : [])
  ]);

const rarityChecks = [undefined, ...rarityNames, "foil"] as const;

/** The colour `keyrune.css` gives each optional layer per rarity, before per-set exceptions (see stylesheet.ts). */
const expected: Record<
  "inner" | "highlight" | "border" | "outline" | "stroke",
  (rarity: (typeof rarityChecks)[number]) => string
> = {
  inner: (rarity) => (rarity === "common" ? "#fff" : "#000"),
  highlight: () => "#fff",
  border: (rarity) =>
    rarity === undefined || rarity === "common" ? "#fff" : "#000",
  outline: () => "#000",
  stroke: (rarity) => (rarity === "common" ? "#fff" : "#000")
};

const roleFor = (
  pseudo: Pseudo,
  shownIn: string,
  stroked: boolean
): LayerRole => {
  const roles: Record<string, LayerRole | undefined> = {
    "before:plain,duo,border,both": stroked ? "symbol" : "symbol-flat",
    "before:plain,duo": stroked ? undefined : "symbol-unbordered",
    "before:border,both": stroked ? undefined : "symbol-bordered",
    "before:plain,border": stroked ? "symbol-unduo" : "symbol-unduo-flat",
    "before:duo,both": stroked ? "symbol-duo" : "symbol-duo-flat",
    // `inner` becomes `highlight` below when upstream forces it white.
    "after:duo,both": "inner",
    "after:border,both": "border",
    "marker:border,both": "outline"
  };
  const role = roles[`${pseudo}:${shownIn}`];
  if (!role) {
    throw new Error(
      `No layer role for a ${stroked ? "stroked " : ""}::${pseudo} shown in ${shownIn}`
    );
  }
  return role;
};

const normaliseColour = (value: string | undefined): string | undefined =>
  value
    ?.toLowerCase()
    .replace(/^#(?<r>\w)(?<g>\w)(?<b>\w)$/, "#$<r>$<r>$<g>$<g>$<b>$<b>")
    .replace(/^#(?<r>\w)\k<r>(?<g>\w)\k<g>(?<b>\w)\k<b>$/, "#$<r>$<g>$<b>");

/** The field of upstream's package.json the notice names. */
interface Manifest {
  version: string;
}

const isManifest = (value: unknown): value is Manifest =>
  typeof value === "object" &&
  value !== null &&
  "version" in value &&
  typeof value.version === "string";

/** What `generate` produces: the files of src/generated, and the intermediate data the tests check them against. */
export interface Generated {
  files: Map<string, string>;
  icons: Icon[];
  sets: Array<{
    code: string;
    name: string;
    category: string;
    released?: string;
    icon: string;
    viewBox: string;
    layers: string[];
  }>;
  /** Each upstream SVG file's name, with the glyph it draws. */
  svgMap: Record<string, string>;
  identifiers: string[];
}

export const generate = (): Generated => {
  const manifest: unknown = JSON.parse(
    readFileSync(join(upstreamDir, "package.json"), "utf8")
  );
  if (!isManifest(manifest)) {
    throw new Error("keyrune's package.json has no version");
  }
  const lessDir = join(upstreamDir, "less");
  const rules = readRules(lessDir);
  assertModelled(rules);
  const catalogue = nameSets(
    readCatalogue(join(lessDir, "icons.less")),
    readSnapshot()
  );
  // The font's own 1024-unit em at integer precision: the fidelity of upstream's binary fonts.
  const font = readSvgFont(join(upstreamDir, "fonts/keyrune.svg"), {
    emHeight: 1024,
    precision: 0
  });
  const rarities = readRarities(lessDir);
  const notice = `Generated from Keyrune ${manifest.version} by Andrew Gioia (https://github.com/andrewgioia/keyrune); do not edit, run \`vp run generate\`. Keyrune's glyphs are GPL-3.0 and its fonts SIL OFL 1.1, see KEYRUNE-LICENSE.md. Set symbols are trademarks of Wizards of the Coast.`;

  const glyph = (cp: string): Glyph => {
    const found = font.get(cp);
    if (!found) throw new Error(`No glyph \\${cp} in the Keyrune font`);
    return found.glyph;
  };

  // The layers of every set, and the colours upstream gives them where keyrune.css's defaults would differ.
  const exceptions: ColourException[] = [];
  const layersOf = (
    code: string
  ): {
    base: string;
    layers: Array<{ role: LayerRole; codepoint: string }>;
  } => {
    const stroke = cascade(
      rules,
      classesFor(code, "border"),
      "before",
      "-webkit-text-stroke"
    );
    const stroked = stroke !== undefined && stroke !== "0";
    const layers: Array<{ role: LayerRole; codepoint: string }> = [];
    for (const pseudo of ["marker", "before", "after"] as const) {
      const shown = new Map<string, Mode[]>();
      for (const mode of Object.keys(modes).filter(isMode)) {
        const cp = codepoint(
          cascade(rules, classesFor(code, mode), pseudo, "content")
        );
        if (cp) shown.set(cp, [...(shown.get(cp) ?? []), mode]);
      }
      for (const [cp, shownIn] of shown) {
        let role = roleFor(pseudo, shownIn.join(","), stroked);
        if (role === "inner" || role === "border" || role === "outline") {
          const colours = rarityChecks.map((rarity) =>
            normaliseColour(
              cascade(
                rules,
                classesFor(code, role === "inner" ? "duo" : "border", rarity),
                pseudo,
                "color"
              )
            )
          );
          if (
            role === "inner" &&
            colours.every((colour) => colour === "#fff")
          ) {
            role = "highlight";
          }
          const kind = role;
          rarityChecks.forEach((rarity, index) => {
            const colour = colours[index];
            if (colour && colour !== expected[kind](rarity)) {
              exceptions.push({ code, rarity, property: kind, colour });
            }
          });
        }
        layers.push({ role, codepoint: cp });
      }
    }
    if (stroked) {
      rarityChecks.forEach((rarity) => {
        const colour = normaliseColour(
          cascade(
            rules,
            classesFor(code, "border", rarity),
            "before",
            "-webkit-text-stroke"
          )?.split(/\s+/)[1]
        );
        if (colour && colour !== expected.stroke(rarity)) {
          exceptions.push({ code, rarity, property: "stroke", colour });
        }
      });
    }
    const base = codepoint(
      cascade(rules, classesFor(code, "plain"), "before", "content")
    );
    if (!base) throw new Error(`${code}: no glyph`);
    return { base, layers };
  };

  // Sets drawn identically share one icon; the canonical code is the one the font names the glyph after.
  const groups = new Map<
    string,
    {
      base: string;
      layers: Array<{ role: LayerRole; codepoint: string }>;
      codes: string[];
    }
  >();
  for (const entry of catalogue) {
    const { base, layers } = layersOf(entry.code);
    if (base !== entry.codepoint) {
      throw new Error(
        `${entry.code}: icons.less says \\${entry.codepoint}, the cascade says \\${base}`
      );
    }
    const key = JSON.stringify(layers);
    const group = groups.get(key) ?? { base, layers, codes: [] };
    group.codes.push(entry.code);
    groups.set(key, group);
  }
  const byCode = new Map(catalogue.map((entry) => [entry.code, entry]));
  const icons: Icon[] = [];
  const iconOf = new Map<string, Icon>();
  for (const { base, layers, codes } of groups.values()) {
    const names = font.get(base)?.names ?? [];
    const code =
      codes.find((candidate) => names.includes(candidate)) ?? codes[0]!;
    const icon = assembleIcon({
      code,
      name: byCode.get(code)!.name,
      aliases: codes.filter((alias) => alias !== code),
      base: glyph(base),
      layers: layers.map(({ role, codepoint: cp }) => ({
        role,
        glyph: glyph(cp)
      }))
    });
    icons.push(icon);
    for (const alias of codes) iconOf.set(alias, icon);
  }

  // Every upstream SVG file draws a glyph some icon uses, or is excluded with a reason.
  const used = new Set(
    [...groups.values()].flatMap(({ layers }) =>
      layers.map(({ codepoint: cp }) => cp)
    )
  );
  const glyphByName = new Map(
    [...font].flatMap(([cp, { names }]) =>
      names.map((name) => [name, cp] as const)
    )
  );
  const svgs = readdirSync(join(upstreamDir, "svg"))
    .filter((file) => file.endsWith(".svg"))
    .map((file) => file.slice(0, -4));
  for (const name of [
    ...Object.keys(svgGlyphs),
    ...Object.keys(excludedSvgs)
  ]) {
    if (!svgs.includes(name)) {
      throw new Error(
        `svg/${name}.svg is mapped or excluded but no longer exists upstream`
      );
    }
  }
  const svgMap = Object.fromEntries(
    svgs.flatMap((name) => {
      if (name in excludedSvgs) return [];
      const cp = svgGlyphs[name] ?? glyphByName.get(name);
      if (!cp) {
        throw new Error(
          `svg/${name}.svg matches no glyph in the font: map it in svgGlyphs or exclude it`
        );
      }
      if (!used.has(cp)) {
        throw new Error(
          `svg/${name}.svg draws \\${cp}, which no icon uses: exclude it with a reason`
        );
      }
      return [[name, cp] as const];
    })
  );

  const gradients = Object.fromEntries(
    Object.entries(rarities).map(([name, { gradient }]) => {
      const radians = (gradient.angle * Math.PI) / 180;
      const [dx, dy] = [Math.sin(radians), -Math.cos(radians)];
      // CSS stretches an angled gradient line so its ends meet the box's corners; in bounding-box units that is |sin| + |cos|.
      const length = Math.abs(dx) + Math.abs(dy);
      const at = (sign: number, value: number): string =>
        String(Math.round((0.5 + (sign * value * length) / 2) * 1e4) / 1e4);
      return [
        name,
        {
          id: `ss-grad-${name}`,
          x1: at(-1, dx),
          y1: at(-1, dy),
          x2: at(1, dx),
          y2: at(1, dy),
          stops: gradient.stops.map(([offset, color]) => ({
            offset: String(offset),
            color
          }))
        }
      ];
    })
  );
  const defs = Object.values(gradients)
    .map(
      ({ id, x1, y1, x2, y2, stops }) =>
        `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(({ offset, color }) => `<stop offset="${offset}" stop-color="${color}"/>`).join("")}</linearGradient>`
    )
    .join("");

  const family: Family = {
    prefix: "ss",
    paints,
    // Stroke geometry for the `.ss-border` outline (0.1em of the 1024-unit em, as upstream's -webkit-text-stroke): keyrune.css sets the same on inline and sprite icons.
    rootAttributes: {
      "stroke-width": "102.4",
      "stroke-linejoin": "round",
      "paint-order": "stroke"
    },
    defs,
    notice
  };

  const categories = [...new Set(catalogue.map(({ category }) => category))];
  const sets = catalogue.map(({ code, name, category, released }) => {
    const icon = iconOf.get(code)!;
    return {
      code,
      name,
      category,
      ...(released !== undefined && { released }),
      icon: icon.code,
      viewBox: icon.viewBox.join(" "),
      layers: icon.layers.map(({ role }) => role)
    };
  });
  const fallbackCodepoint = codepoint(
    cascade(rules, new Set(["ss"]), "before", "content")
  );
  const fallbackSet = catalogue.find(
    (entry) => entry.codepoint === fallbackCodepoint
  )?.code;
  if (!fallbackSet) {
    throw new Error(`The default glyph \\${fallbackCodepoint} is no set's`);
  }
  const rarityColours = Object.fromEntries(
    Object.entries(rarities).map(([name, { color }]) => [name, color])
  );

  const metadata = [
    `// ${notice}`,
    `import type { LayerRole } from "../paints";`,
    "",
    `/** The upstream Keyrune version these icons were generated from (not this package's version). */`,
    `export const upstreamVersion = ${JSON.stringify(manifest.version)};`,
    "",
    `/** Upstream's glyph for codes it does not know (\`.ss:before\`): unknown set codes render this. */`,
    `export const fallbackSet = ${JSON.stringify(fallbackSet)};`,
    "",
    `export type SetCode = ${catalogue.map(({ code }) => JSON.stringify(code)).join(" | ")};`,
    "",
    `export type Category = ${categories.map((category) => JSON.stringify(category)).join(" | ")};`,
    "",
    `export const categories: readonly Category[] = ${JSON.stringify(categories)};`,
    "",
    `export interface SetInfo {`,
    `  readonly code: SetCode;`,
    `  /** The set's name: Scryfall's where Scryfall has the set, otherwise upstream's. */`,
    `  readonly name: string;`,
    `  readonly category: Category;`,
    `  /** The release date as \`YYYY-MM-DD\`, from Scryfall; an alias has its set's. Absent where there is no set to date, such as the Magic symbol, the guild symbols and Alchemy's yearly symbols. */`,
    `  readonly released?: string;`,
    `  /** The canonical code of the icon that draws this set: the sprite symbol id and the \`./icons\` export. Differs from \`code\` for aliases. */`,
    `  readonly icon: SetCode;`,
    `  readonly viewBox: string;`,
    `  /** The roles of the icon's layers, bottom to top. */`,
    `  readonly layers: readonly LayerRole[];`,
    `}`,
    "",
    `/** Every set class upstream defines, in upstream order. */`,
    `export const sets: readonly SetInfo[] = [\n${sets.map((set) => `  ${JSON.stringify(set)}`).join(",\n")}\n];`,
    "",
    `/** Rarity and foil colours, from upstream's rarities.less. */`,
    `export const rarityColors = ${JSON.stringify(rarityColours)} as const;`,
    "",
    `/** The gradient paint servers \`.ss-grad\` uses, keyed by rarity (\`common\` is upstream's plain \`.ss-grad\`). The sprite carries them; inline icons carry the one they use. */`,
    `export const gradients = ${JSON.stringify(gradients)} as const;`,
    ""
  ].join("\n");

  // What sprite mode needs to draw a code, and nothing else: the renderer imports this instead of `sets`, so a bundle that renders icons carries no set names, categories or dates. Every icon is one 1024-unit em tall, so its width is its viewBox.
  const drawn = Object.fromEntries(
    sets.map(({ code, icon, viewBox }) => {
      const width = /^0 0 (?<width>[\d.]+) 1024$/.exec(viewBox)?.groups?.width;
      if (width === undefined) {
        throw new Error(`${code}: the viewBox ${viewBox} is not one em tall`);
      }
      return [code, icon === code ? Number(width) : icon];
    })
  );
  const drawings = [
    `// ${notice}`,
    "",
    `/** Each set code with the width of its icon's viewBox (\`0 0 {width} 1024\`), or for an alias the code of the icon that draws it. The icon \`{code}\` is the sprite symbol \`ss-{code}\`. */`,
    `export const drawings: Readonly<Record<string, number | string>> = ${JSON.stringify(drawn)};`,
    ""
  ].join("\n");

  // The pipeline's class-per-icon rules open with the notice, which `layered` puts back first, outside the layer.
  const iconRules = renderIconsCss(icons, family, {
    sprite: "sprite.svg",
    fallback: fallbackSet
  });
  const noticeLine = `/* ${notice} */\n`;
  if (!iconRules.startsWith(noticeLine)) {
    throw new Error("icons.css does not open with the notice");
  }

  const files = new Map<string, string>([
    ["metadata.ts", metadata],
    ["drawings.ts", drawings],
    [
      "metadata.json",
      `${JSON.stringify({ upstreamVersion: manifest.version, fallbackSet, categories, rarities, sets }, null, 2)}\n`
    ],
    [
      "icons.ts",
      renderIconsModule(icons, family, {
        typeName: "IconData",
        typeImport: "../types"
      })
    ],
    ["sprite.svg", renderSprite(icons, family)],
    ["icons.css", layered(notice, iconRules.slice(noticeLine.length))],
    ["keyrune.css", stylesheet({ notice, rarities, gradients, exceptions })],
    [
      "KEYRUNE-LICENSE.md",
      readFileSync(join(upstreamDir, "LICENSE.md"), "utf8").replaceAll(
        "\r\n",
        "\n"
      )
    ],
    ...icons.map(
      (icon) => [svgFile(icon.code), renderIconFile(icon, family)] as const
    )
  ]);
  return {
    files,
    icons,
    sets,
    svgMap,
    identifiers: icons.map((icon) => identifier("ss", icon.code))
  };
};

// Run as a script (`vp run generate`), not when a test imports it. `import.meta.main` would say so, but needs Node 24.2 and `engines` allows 24.0.
if (resolve(process.argv[1] ?? "") === import.meta.filename) {
  writeFiles(generatedDir, generate().files);
}
