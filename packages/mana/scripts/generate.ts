// Generates src/generated from the pinned `mana-font` devDependency: icon data, sprite, per-icon SVGs, stylesheets and metadata. Run `vp run generate` after bumping `mana-font`; the output is committed. `vp test` fails while it is stale.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import {
  assembleIcon,
  identifier,
  optimizePaths,
  pathBounds,
  readSvgFont,
  renderIconFile,
  renderIconsModule,
  renderSprite,
  writeFiles,
  type Family,
  type Glyph,
  type Icon
} from "@mtgkit/icon-pipeline";
import { paints, type LayerRole } from "../src/paints";
import { layout, type Layout, type Placed } from "./layout";
import { iconsCss, stylesheet, type StyledSymbol } from "./stylesheet";
import {
  cascade,
  codepoint,
  em,
  readBlocks,
  readCatalogue,
  readRules,
  text
} from "./upstream";

export const upstreamDir = dirname(
  createRequire(import.meta.url).resolve("mana-font/package.json")
);
export const generatedDir = join(import.meta.dirname, "../src/generated");

// Windows reserves these names whatever the extension.
const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i;

/** The per-icon file for an icon code, relative to src/generated. */
export const svgFile = (code: string): string =>
  `svg/${reserved.test(code) ? `${code}_` : code}.svg`;

/** Symbols upstream's icon page does not list, with the category they belong to (next to the documented symbols they are drawn like). */
export const undocumented: Readonly<Record<string, string>> = {
  hand: "Card Symbols",
  library: "Card Symbols",
  graveyard: "Card Symbols",
  exile: "Card Symbols",
  "dfc-saga": "Double-Faced Cards",
  "dfc-saga-creature": "Double-Faced Cards",
  "ability-combat-condition": "Arena Ability Symbols",
  "ability-mentor": "Arena Ability Symbols",
  "ci-1": "Color Indicators",
  "ci-2": "Color Indicators",
  "ci-3": "Color Indicators",
  "ci-4": "Color Indicators",
  // The school symbols without their duo layers.
  "watermark-lorehold": "Strixhaven School Symbols",
  "watermark-prismari": "Strixhaven School Symbols",
  "watermark-quandrix": "Strixhaven School Symbols",
  "watermark-silverquill": "Strixhaven School Symbols",
  "watermark-witherbloom": "Strixhaven School Symbols"
};

/** Names upstream's icon page gives no symbol for, where the code alone reads badly. Other undocumented codes are named from their code (`ability-crew` → "Crew"). */
const names: Readonly<Record<string, string>> = {
  p: "Phyrexian Mana",
  tk: "Ticket",
  "ci-1": "One Color",
  "ci-2": "Two Colors",
  "ci-3": "Three Colors",
  "ci-4": "Four Colors"
};

const colourNames: Readonly<Record<string, string>> = {
  w: "White",
  u: "Blue",
  b: "Black",
  r: "Red",
  g: "Green",
  c: "Colorless",
  "2": "Two Generic"
};

/** A name from the code itself: split costs by their halves (`2w` → "Two Generic or White", `wup` → "White or Blue Phyrexian"), anything else by its last words. */
const nameFromCode = (code: string, category: string | undefined): string => {
  const split = /^(?<first>[wubrgc2])(?<second>[wubrg])(?<phyrexian>p?)$/.exec(
    code
  )?.groups;
  if (split) {
    return `${colourNames[split.first!]} or ${colourNames[split.second!]}${split.phyrexian ? " Phyrexian" : ""}`;
  }
  const single = /^(?<colour>[wubrg])p$/.exec(code)?.groups;
  if (single) return `${colourNames[single.colour!]} Phyrexian`;
  const words = code
    .replace(
      /^(?:ability-duels|ability|counter|watermark|guild|clan|school|dfc|ci)-/,
      ""
    )
    .split("-");
  if (category === undefined) throw new Error(`${code}: no category`);
  return words.map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");
};

/** Upstream text that is plainly a typo: what upstream says, and what is used instead. `generate` fails once upstream no longer says it, so a fix never outlives the typo. */
interface Fix {
  upstream: string;
  fixed: string;
}

/** Loyalty numbers, keyed by symbol and number. */
const contentFixes: Readonly<Record<string, Fix>> = {
  // _loyalty.scss gives `.ms-loyalty-up.ms-loyalty-11` the content "+10".
  "loyalty-up 11": { upstream: "+10", fixed: "+11" }
};

/** Names from upstream's icon page, keyed by code. */
const nameFixes: Readonly<Record<string, Fix>> = {
  "ability-the-ring-tempts-you": {
    upstream: "The Ring Tempts Your",
    fixed: "The Ring Tempts You"
  }
};

const applyFix = (
  fixes: Readonly<Record<string, Fix>>,
  key: string,
  value: string | undefined
): string | undefined => {
  const fix = fixes[key];
  if (!fix) return value;
  if (value !== fix.upstream) {
    throw new Error(
      `Upstream's ${key} is ${JSON.stringify(value)} now, not ${JSON.stringify(fix.upstream)}: remove the fix`
    );
  }
  return fix.fixed;
};

const loyaltyNumbers = Array.from({ length: 21 }, (_, n) => n);

const sorted = (values: Set<number>): number[] =>
  [...values].toSorted((a, b) => a - b);

/** The distinct x and y coordinates of a path made only of straight horizontal and vertical lines, sorted. */
const edges = (d: string): readonly [number[], number[]] => {
  const xs = new Set<number>();
  const ys = new Set<number>();
  let [x, y] = [0, 0];
  for (const { groups } of d.matchAll(
    /(?<command>[MmLlHhVvZz])(?<args>[^MmLlHhVvZz]*)/g
  )) {
    const { command, args } = groups!;
    const values = args!.match(/-?\d*\.?\d+(?:e-?\d+)?/g)?.map(Number) ?? [];
    const relative = command === command!.toLowerCase();
    switch (command!.toLowerCase()) {
      case "h": {
        for (const value of values) x = relative ? x + value : value;
        break;
      }
      case "v": {
        for (const value of values) y = relative ? y + value : value;
        break;
      }
      case "z": {
        break;
      }
      default: {
        for (let i = 0; i < values.length; i += 2) {
          [x, y] = relative
            ? [x + values[i]!, y + values[i + 1]!]
            : [values[i]!, values[i + 1]!];
          xs.add(x);
          ys.add(y);
        }
      }
    }
    xs.add(x);
    ys.add(y);
  }
  return [sorted(xs), sorted(ys)] as const;
};

const round = (value: number): number => Math.round(value * 100) / 100;

/** A `<linearGradient>`'s end points in bounding-box units, and its stops. */
interface Gradient {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stops: Array<{ offset: string; color: string }>;
}

const parseGradient = (value: string | undefined, where: string): Gradient => {
  const match =
    /^linear-gradient\(\s*(?<angle>-?\d+)deg\s*,(?<stops>.*)\)$/.exec(
      value ?? ""
    )?.groups;
  if (!match) throw new Error(`${where}: no linear-gradient, found ${value}`);
  const stops = match.stops!.split(",").map((stop) => {
    const parts =
      /^\s*(?<color>#[0-9a-f]{3,8})\s+(?<offset>\d+(?:\.\d+)?)%\s*$/i.exec(
        stop
      )?.groups;
    if (!parts) throw new Error(`${where}: unexpected gradient stop "${stop}"`);
    return {
      offset: String(Number(parts.offset) / 100),
      color: parts.color!.toLowerCase()
    };
  });
  const radians = (Number(match.angle) * Math.PI) / 180;
  const [dx, dy] = [Math.sin(radians), -Math.cos(radians)];
  // CSS stretches an angled gradient line so its ends meet the box's corners; in bounding-box units that is |sin| + |cos|.
  const length = Math.abs(dx) + Math.abs(dy);
  const at = (sign: number, component: number): string =>
    String(Math.round((0.5 + (sign * component * length) / 2) * 1e4) / 1e4);
  return {
    x1: at(-1, dx),
    y1: at(-1, dy),
    x2: at(1, dx),
    y2: at(1, dy),
    stops
  };
};

/** `-0.06em 0.07em 0 #111, 0 0.06em 0 #111` as offsets in ems. */
const parseShadow = (
  value: string | undefined
): Array<{ x: number; y: number }> =>
  (value ?? "").split(",").map((shadow) => {
    const [x, y] = shadow.trim().split(/\s+/).map(em);
    if (x === undefined || y === undefined) {
      throw new Error(`Unexpected box-shadow "${value}"`);
    }
    return { x, y };
  });

/** `0 1em 1em 0` as top-left, top-right, bottom-right, bottom-left radii in ems. */
const parseRadii = (value: string | undefined): number[] => {
  const parts = (value ?? "").split(/\s+/).map(em);
  const radii = parts.filter((part) => part !== undefined);
  if (radii.length !== parts.length || ![1, 4].includes(radii.length)) {
    throw new Error(`Unexpected border-radius "${value}"`);
  }
  return radii.length === 1
    ? [radii[0]!, radii[0]!, radii[0]!, radii[0]!]
    : radii;
};

/** The classes of a symbol with modifiers (`ms ms-w ms-cost`). */
const classesFor = (code: string, ...modifiers: string[]): Set<string> =>
  new Set(["ms", `ms-${code}`, ...modifiers.map((name) => `ms-${name}`)]);

/** Whether two layouts place the same glyph from the same pseudo-element. */
const same = (a: Placed, b: Placed): boolean =>
  a.pseudo === b.pseudo && a.codepoint === b.codepoint;

/** The fields of upstream's package.json the notice and licence name. */
interface Manifest {
  version: string;
  author: string;
}

const isManifest = (value: unknown): value is Manifest =>
  typeof value === "object" &&
  value !== null &&
  "version" in value &&
  typeof value.version === "string" &&
  "author" in value &&
  typeof value.author === "string";

/** A glyph placed in a cost's box: the icon `icon` (the whole drawing when absent), or only layer `layer` of the symbol's own icon in inline mode. */
interface CostPart {
  icon?: string;
  layer?: number;
  offset?: number;
  x: number;
  y: number;
  scale: number;
  half?: number;
  unduo?: true;
  attributes?: Record<string, string>;
}

/** How `ms-cost` lays a symbol out: the circle's box and the glyphs in it. */
interface CostLayout {
  width: number;
  height: number;
  split?: boolean;
  halfWidth?: number;
  parts: CostPart[];
}

/** A symbol as metadata describes it. */
interface SymbolEntry extends StyledSymbol {
  name: string;
  category: string;
  /** The roles of the icon's layers, bottom to top. */
  layers: string[];
  cost?: CostLayout;
}

/** Everything `generate` produces: the files to write, and the data the tests check them against. */
export interface Generated {
  files: Map<string, string>;
  icons: Icon[];
  symbols: SymbolEntry[];
  /** Each upstream SVG file's name, with the glyph it draws. */
  svgMap: Record<string, string>;
  identifiers: string[];
}

export const generate = (): Generated => {
  const manifest: unknown = JSON.parse(
    readFileSync(join(upstreamDir, "package.json"), "utf8")
  );
  if (!isManifest(manifest)) {
    throw new Error("mana-font's package.json has no version or author");
  }
  const rules = readRules(join(upstreamDir, "css/mana.css"));
  const blocks = readBlocks(join(upstreamDir, "css/mana.css"));
  const fontFile = join(upstreamDir, "fonts/mana.svg");
  // The font's own 1024-unit em at integer precision: the fidelity of upstream's binary fonts.
  const font = readSvgFont(fontFile, { emHeight: 1024, precision: 0 });
  const face = /<font-face\b[^>]*>/.exec(readFileSync(fontFile, "utf8"))![0];
  const ascent =
    Number(/ascent="(?<ascent>[\d.]+)"/.exec(face)!.groups!.ascent) /
    Number(/units-per-em="(?<units>[\d.]+)"/.exec(face)!.groups!.units);
  const notice = `Generated from Mana ${manifest.version} by Andrew Gioia (https://github.com/andrewgioia/mana); do not edit, run \`vp run generate\`. Mana's font is SIL OFL 1.1 and its stylesheets MIT, see MANA-LICENSE.md. Mana, tap and card type symbols are copyright Wizards of the Coast.`;

  const glyph = (cp: string): Glyph => {
    const found = font.get(cp);
    if (!found) throw new Error(`No glyph \\${cp} in the Mana font`);
    return found.glyph;
  };
  const advance = (cp: string): number => glyph(cp).width / 1024;
  /** A glyph moved right by `dx` font units, as a layer of an icon. */
  const shifted = (cp: string, dx: number): Glyph => {
    const base = glyph(cp);
    if (dx === 0) return base;
    return {
      ...base,
      paths: base.paths.flatMap((d) =>
        optimizePaths(
          `<svg xmlns="http://www.w3.org/2000/svg"><path transform="translate(${dx} 0)" d="${d}"/></svg>`,
          `${base.source}+${dx}`,
          0
        )
      )
    };
  };

  // Every class upstream gives a glyph of its own (`.ms-w::before { content: "\e600" }`), in upstream order.
  const codes = [
    ...new Set(
      rules
        .filter(
          (rule) =>
            rule.classes.length === 1 &&
            rule.pseudo === "before" &&
            rule.property === "content" &&
            codepoint(rule.value)
        )
        .map((rule) => rule.classes[0]!.replace(/^ms-/, ""))
    )
  ];
  const lay = (classes: ReadonlySet<string>): Layout =>
    layout(rules, classes, advance, ascent);

  // The drawing of each symbol: its glyphs as upstream lays them out, plus the layers `.ms-duo` switches on.
  interface DrawnLayer {
    role: LayerRole;
    codepoint: string;
    x: number;
  }
  const drawingOf = (code: string): DrawnLayer[] => {
    const plain = lay(classesFor(code)).glyphs;
    const duo = lay(classesFor(code, "duo")).glyphs;
    for (const placed of [...plain, ...duo]) {
      if (placed.y !== 0 || placed.size !== 1) {
        throw new Error(
          `${code}: a ::${placed.pseudo} glyph is moved or resized outside a cost`
        );
      }
    }
    // A glyph both layouts show is drawn where the plain one puts it (\`.ms-duo::after\` also moves a split cost's second glyph onto the first, which no duo symbol is).
    const layers: DrawnLayer[] = [];
    for (const placed of [
      ...plain,
      ...duo.filter((d) => !plain.some((p) => same(p, d)))
    ]) {
      const inPlain = plain.some((p) => same(p, placed));
      const inDuo = duo.some((d) => same(d, placed));
      let role: LayerRole;
      if (placed.pseudo === "before") {
        role =
          inPlain && inDuo ? "symbol" : inPlain ? "symbol-unduo" : "symbol-duo";
      } else if (inPlain && placed.color !== undefined) {
        // The level symbol's arrow, which `.ms-duo` would hide too; that combination means nothing.
        if (placed.color !== "rgba(0, 0, 0, 0.25)") {
          throw new Error(`${code}: an overlay coloured ${placed.color}`);
        }
        role = "overlay";
      } else if (inPlain && inDuo) role = "symbol";
      else if (inDuo) role = "inner";
      // `.ms-duo::after { content: "" }` hides a split cost's second glyph.
      else role = "symbol-unduo";
      layers.push({
        role,
        codepoint: placed.codepoint,
        x: Math.round(placed.x * 1024)
      });
    }
    return layers;
  };

  // Symbols drawn identically and styled identically by every rule that names them (`.ms-cost.ms-wp`) share one icon, so an alias renders exactly as its canonical code in every mode; the canonical code is the one the font names the glyph after.
  const styling = (code: string): string[] =>
    rules
      .filter(({ classes }) => classes.includes(`ms-${code}`))
      .map(({ classes, pseudo, property, value, important }) =>
        JSON.stringify([
          classes.filter((name) => name !== `ms-${code}`).toSorted(),
          pseudo,
          property,
          value,
          important
        ])
      )
      .toSorted();
  const groups = new Map<string, { layers: DrawnLayer[]; codes: string[] }>();
  for (const code of codes) {
    const layers = drawingOf(code);
    const key = JSON.stringify([layers, styling(code)]);
    const group = groups.get(key) ?? { layers, codes: [] };
    group.codes.push(code);
    groups.set(key, group);
  }

  // Names and categories from upstream's icon page; an undocumented code takes the category of a documented code drawn the same way, or the table above.
  const catalogue = new Map(
    readCatalogue(join(upstreamDir, "docs/icons.html")).map((entry) => [
      entry.code,
      entry
    ])
  );
  const categoryOf = new Map<string, string>();
  const missing: string[] = [];
  const drawnAlike = new Map<string, string[]>();
  for (const { layers, codes: group } of groups.values()) {
    const key = JSON.stringify(layers);
    drawnAlike.set(key, [...(drawnAlike.get(key) ?? []), ...group]);
  }
  for (const group of drawnAlike.values()) {
    for (const code of group) {
      const category =
        catalogue.get(code)?.category ??
        group.map((other) => catalogue.get(other)?.category).find(Boolean) ??
        undocumented[code] ??
        // Split (hybrid) and Phyrexian costs, which upstream only shows on its attributes page.
        (/^(?:[wubrgc2][wubrg]p?|[wubrg]p)$/.test(code)
          ? "Mana & Resource Symbols"
          : undefined);
      if (!category) {
        missing.push(code);
        continue;
      }
      if (undocumented[code] && catalogue.has(code)) {
        throw new Error(
          `${code} is documented upstream now; remove it from \`undocumented\``
        );
      }
      categoryOf.set(code, category);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `No category for ${missing.join(", ")}; add them to \`undocumented\``
    );
  }
  for (const key of [...Object.keys(contentFixes), ...Object.keys(nameFixes)]) {
    const code = key.split(" ")[0]!;
    if (!codes.includes(code)) {
      throw new Error(`A fix names ${code}, which upstream no longer has`);
    }
  }
  const nameOf = (code: string): string =>
    applyFix(nameFixes, code, catalogue.get(code)?.name) ??
    names[code] ??
    nameFromCode(code, categoryOf.get(code));

  const icons: Icon[] = [];
  const iconOf = new Map<string, Icon>();
  const drawingOfIcon = new Map<string, DrawnLayer[]>();
  for (const { layers, codes: group } of groups.values()) {
    const base = layers.find(({ role }) => role !== "inner")!.codepoint;
    const fontNames = font.get(base)?.names ?? [];
    const code =
      group.find((candidate) => fontNames.includes(candidate)) ?? group[0]!;
    const width = Math.max(
      ...layers.map(({ codepoint: cp, x }) => x + glyph(cp).width)
    );
    const icon = assembleIcon({
      code,
      name: nameOf(code),
      aliases: group.filter((alias) => alias !== code),
      base: { ...glyph(base), width },
      layers: layers.map(({ role, codepoint: cp, x }) => ({
        role,
        glyph: shifted(cp, x)
      }))
    });
    icons.push(icon);
    drawingOfIcon.set(code, layers);
    for (const alias of group) iconOf.set(alias, icon);
  }
  // Icons that draw one glyph and nothing else: what a cost places when it lays a symbol's glyphs out one by one.
  const singleGlyph = new Map<string, string>();
  for (const [code, layers] of drawingOfIcon) {
    if (
      layers.length === 1 &&
      layers[0]!.role === "symbol" &&
      layers[0]!.x === 0
    ) {
      // Several icons may draw the glyph alone (\`p\`, \`wp\`, \`h\`): prefer the one the font names it after.
      const cp = layers[0]!.codepoint;
      const named = (candidate: string | undefined): boolean =>
        font.get(cp)?.names.includes(candidate ?? "") === true;
      if (
        !singleGlyph.has(cp) ||
        (named(code) && !named(singleGlyph.get(cp)))
      ) {
        singleGlyph.set(cp, code);
      }
    }
  }

  // The `ms-cost` layout of each symbol, where it differs from one glyph centred in the circle.
  const costBox = lay(new Set(["ms", "ms-cost"]));
  const defaultCost = (width: number): CostLayout => ({
    width: round(costBox.width * 1024),
    height: round(costBox.height * 1024),
    parts: [
      {
        x: round((costBox.width * 1024 - width) / 2),
        y: round(((1.35 - 1) / 2) * 1024),
        scale: 1
      }
    ]
  });
  const strokeWidth = (
    stroke: string | undefined,
    size: number
  ): Record<string, string> => {
    if (stroke === undefined) return {};
    const match = /^(?<width>\d+)px\s+(?<colour>#[0-9a-f]+)$/i.exec(
      stroke
    )?.groups;
    if (!match) throw new Error(`Unexpected -webkit-text-stroke "${stroke}"`);
    // A text stroke is in pixels whatever the size; this keeps its proportion at the default 16px font size (the cost's .95em).
    const pixelsPerEm =
      16 *
      em(cascade(rules, new Set(["ms-cost"]), undefined, "font-size"))! *
      size;
    return {
      stroke: match.colour!,
      "stroke-width": String(round((Number(match.width) / pixelsPerEm) * 1024))
    };
  };
  const attributes = (placed: Placed): Record<string, string> => ({
    ...(placed.color ? { color: placed.color } : {}),
    ...strokeWidth(placed.stroke, placed.size)
  });
  const defaultHalfWidth = round(
    em(cascade(rules, classesFor("w", "cost", "half"), undefined, "width"))! *
      1024
  );
  const costHalfShift = round(
    (lay(classesFor("w", "cost", "half")).glyphs[0]!.x -
      lay(classesFor("w", "cost")).glyphs[0]!.x) *
      1024
  );
  const costOf = (code: string): CostLayout | undefined => {
    const icon = iconOf.get(code)!;
    const drawing = drawingOfIcon
      .get(icon.code)!
      .filter(({ role }) => role !== "inner" && role !== "symbol-duo");
    const cost = lay(classesFor(code, "cost"));
    const glyphs = cost.glyphs;
    // Laid out as the plain drawing scaled and moved as one: place the whole icon.
    const scale = glyphs[0]?.size ?? 1;
    const [x0, y0] = [
      glyphs[0]!.x - (drawing[0]!.x / 1024) * scale,
      glyphs[0]!.y
    ];
    const whole =
      glyphs.length === drawing.length &&
      glyphs.every(
        (placed, i) =>
          placed.codepoint === drawing[i]!.codepoint &&
          Math.abs(placed.x - (x0 + (drawing[i]!.x / 1024) * scale)) < 1e-9 &&
          Math.abs(placed.y - y0) < 1e-9 &&
          Math.abs(placed.size - scale) < 1e-9 &&
          JSON.stringify(attributes(placed)) ===
            JSON.stringify(attributes(glyphs[0]!))
      );
    const layers = drawingOfIcon.get(icon.code)!;
    // How far `ms-half` moves each glyph, where that is not the usual distance (it is a margin in the glyph's own ems).
    const halved = lay(classesFor(code, "cost", "half")).glyphs;
    const halfShift = (i: number): { half?: number } => {
      const shift = round((halved[i]!.x - glyphs[i]!.x) * 1024);
      return shift === costHalfShift ? {} : { half: shift };
    };
    // Each glyph on its own needs an icon of that glyph alone (sprite mode) and a layer of the symbol's icon (inline mode). Where that is missing (the level symbol, whose arrow upstream's cost misplaces), the whole drawing stands in at the first glyph's place.
    const separable = glyphs.every(
      (placed) =>
        singleGlyph.has(placed.codepoint) &&
        layers.some(({ codepoint: cp }) => cp === placed.codepoint)
    );
    const parts =
      whole || !separable
        ? [
            {
              x: round(x0 * 1024),
              y: round(y0 * 1024),
              scale: round(scale * 1e4) / 1e4,
              ...halfShift(0),
              ...(Object.keys(attributes(glyphs[0]!)).length > 0
                ? { attributes: attributes(glyphs[0]!) }
                : {})
            }
          ]
        : glyphs.map((placed, i) => {
            const part = singleGlyph.get(placed.codepoint)!;
            // Which layer of the symbol's icon this glyph is. A split Phyrexian cost places one code point twice, from two layers (the second is the one `ms-duo` hides): the n-th glyph is the n-th layer. The snow cost places its one layer twice, the halo under the fill.
            const drawnBy = layers.flatMap(({ codepoint: cp }, index) =>
              cp === placed.codepoint ? [index] : []
            );
            const placings = glyphs.filter(
              ({ codepoint: cp }) => cp === placed.codepoint
            );
            const nth = glyphs
              .slice(0, i)
              .filter(({ codepoint: cp }) => cp === placed.codepoint).length;
            const layer =
              drawnBy.length === 1
                ? drawnBy[0]!
                : drawnBy.length === placings.length
                  ? drawnBy[nth]!
                  : undefined;
            if (layer === undefined) {
              throw new Error(
                `${code}: its cost places \\${placed.codepoint} ${placings.length} times, from ${drawnBy.length} layers`
              );
            }
            return {
              icon: part,
              layer,
              // `ms-duo` hides this glyph: inline mode through its layer's paint, sprite mode (whose `icon` draws it with the plain symbol paint) by leaving it out.
              ...(layers[layer]!.role === "symbol-unduo"
                ? { unduo: true as const }
                : {}),
              ...(layers[layer]!.x === 0 ? {} : { offset: layers[layer]!.x }),
              x: round(placed.x * 1024),
              y: round(placed.y * 1024),
              scale: round(placed.size * 1e4) / 1e4,
              ...halfShift(i),
              ...(Object.keys(attributes(placed)).length > 0
                ? { attributes: attributes(placed) }
                : {})
            };
          });
    const split = (
      cascade(rules, classesFor(code, "cost"), undefined, "background") ?? ""
    ).includes("linear-gradient");
    // `ms-half` narrows the box, unless a more specific width wins (split costs stay 1.3em wide).
    const halfWidth = round(lay(classesFor(code, "cost", "half")).width * 1024);
    const result: CostLayout = {
      width: round(cost.width * 1024),
      height: round(cost.height * 1024),
      ...(split ? { split } : {}),
      ...(halfWidth === defaultHalfWidth ? {} : { halfWidth }),
      parts
    };
    const [, , width] = icon.viewBox;
    return JSON.stringify(result) === JSON.stringify(defaultCost(width))
      ? undefined
      : result;
  };

  // Loyalty numbers: upstream writes them in MPlantin with `::after`. They are drawn here with Mana's own numerals (the same figures, as outlines) on MPlantin's metrics, read from upstream's copy of the font; no MPlantin outline is used.
  const plantinFile = join(upstreamDir, "fonts/mplantin.svg");
  const plantin = readSvgFont(plantinFile, { emHeight: 1000, precision: 0 });
  const plantinFace = /<font-face\b[^>]*>/.exec(
    readFileSync(plantinFile, "utf8").replaceAll(/\s+/g, " ")
  )![0];
  const plantinAscent = Number(
    /ascent="(?<ascent>[\d.]+)"/.exec(plantinFace)!.groups!.ascent
  );
  // Browsers on Windows lay MPlantin out with its win metrics, which are its bounding box.
  const [, plantinBottom, , plantinTop] = /bbox="(?<bbox>[^"]+)"/
    .exec(plantinFace)!
    .groups!.bbox!.split(/\s+/)
    .map(Number);
  if (plantinBottom === undefined || plantinTop === undefined) {
    throw new Error("MPlantin's bbox is not four numbers");
  }
  const plantinGlyph = (char: string): Glyph => {
    const found = plantin.get(char.codePointAt(0)!.toString(16));
    if (!found) throw new Error(`MPlantin has no "${char}"`);
    return found.glyph;
  };
  const loyaltyCodes = codes.filter((code) =>
    /^loyalty-(?:up|down|zero|start)$/.test(code)
  );
  if (loyaltyCodes.length !== 4) {
    throw new Error(
      `Expected four loyalty symbols, found ${loyaltyCodes.join(", ")}`
    );
  }
  const loyalty = Object.fromEntries(
    loyaltyCodes.map((code) => {
      const numbered = (n: number): Set<string> =>
        new Set([...classesFor(code), `ms-loyalty-${n}`]);
      const get = (property: string, n = 1): string | undefined =>
        cascade(rules, numbered(n), "after", property);
      if (
        get("left") !== "0" ||
        get("width") !== "100%" ||
        get("text-align") !== "center" ||
        get("position") !== "absolute"
      ) {
        throw new Error(
          `${code}: loyalty numbers are no longer centred across the symbol`
        );
      }
      const size = em(get("font-size"))!;
      const line = em(get("line-height"))! * size;
      const baseline =
        (line - ((plantinTop - plantinBottom) / 1000) * size) / 2 +
        (plantinTop / 1000) * size;
      const numbers = loyaltyNumbers.map(
        (n) =>
          applyFix(contentFixes, `${code} ${n}`, text(get("content", n))) ?? ""
      );
      return [
        code,
        {
          size: round(size * 1024),
          baseline: round(baseline * 1024),
          color: get("color"),
          text: numbers
        }
      ];
    })
  );
  // Each character on MPlantin's 1000-unit em, its pen at the origin on the baseline: Mana's numeral fitted to MPlantin's figure, and MPlantin's plus and hyphen as the bars they are.
  const characters = [
    ...new Set(
      // Loyalty numbers are ASCII (`+12`), so splitting into UTF-16 units splits them into characters.
      Object.values(loyalty).flatMap(({ text: numbers }) =>
        numbers.join("").split("")
      )
    )
  ].toSorted();
  const numerals = Object.fromEntries(
    characters.map((char) => {
      const metrics = plantinGlyph(char);
      const [px0, py0, px1, py1] = pathBounds(metrics.paths.join(""));
      let d: string;
      if (/\d/.test(char)) {
        const numeral = glyph((0xe6_05 + Number(char)).toString(16));
        const [mx0, my0, mx1, my1] = pathBounds(numeral.paths.join(""));
        const scale = (py1 - py0) / (my1 - my0);
        if (Math.abs((px1 - px0) / (mx1 - mx0) / scale - 1) > 0.03) {
          throw new Error(`Mana's numeral ${char} is not MPlantin's figure`);
        }
        d = numeral.paths
          .flatMap((path) =>
            optimizePaths(
              `<svg xmlns="http://www.w3.org/2000/svg"><path transform="matrix(${scale} 0 0 ${scale} ${px0 - mx0 * scale} ${py0 - plantinAscent - my0 * scale})" d="${path}"/></svg>`,
              `numeral ${char}`,
              0
            )
          )
          .join("");
      } else {
        // The plus and hyphen are axis-aligned bars: rebuild them from their edges.
        const [xs, ys] = edges(metrics.paths.join(""));
        const bar = (x0: number, y0: number, x1: number, y1: number): string =>
          `M${x0} ${y0 - plantinAscent}H${x1}V${y1 - plantinAscent}H${x0}Z`;
        if (char === "-" && xs.length === 2 && ys.length === 2) {
          d = bar(xs[0]!, ys[0]!, xs[1]!, ys[1]!);
        } else if (char === "+" && xs.length === 4 && ys.length === 4) {
          d =
            bar(xs[0]!, ys[1]!, xs[3]!, ys[2]!) +
            bar(xs[1]!, ys[0]!, xs[2]!, ys[3]!);
        } else throw new Error(`No outline for "${char}" in a loyalty number`);
      }
      return [char, { advance: metrics.width, d }];
    })
  );

  // Gradients: `.ms-mechanic` (Arena's gold) and the multicolour duo's `.ms-grad`.
  const gradients = {
    mechanic: {
      id: "ms-grad-mechanic",
      ...parseGradient(
        cascade(rules, new Set(["ms-mechanic"]), undefined, "background"),
        ".ms-mechanic"
      )
    },
    multicolor: {
      id: "ms-grad-multicolor",
      ...parseGradient(
        cascade(
          rules,
          classesFor("multicolor", "duo", "duo-color", "grad"),
          "after",
          "background"
        ),
        ".ms-multicolor.ms-grad::after"
      )
    }
  };
  const defs = Object.values(gradients)
    .map(
      ({ id, x1, y1, x2, y2, stops }) =>
        `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(({ offset, color }) => `<stop offset="${offset}" stop-color="${color}"/>`).join("")}</linearGradient>`
    )
    .join("");

  const family: Family = { prefix: "ms", paints, defs, notice };

  // The boxes `iconElement` draws around a symbol, from the cost, half, fixed width and shadow rules.
  const half = (modifiers: string[]): number => {
    const full = lay(classesFor("w", ...modifiers));
    const cut = lay(classesFor("w", ...modifiers, "half"));
    return round((cut.glyphs[0]!.x - full.glyphs[0]!.x) * 1024);
  };
  const boxes = {
    cost: {
      width: round(costBox.width * 1024),
      height: round(costBox.height * 1024),
      y: defaultCost(0).parts[0]!.y,
      radii: parseRadii(
        cascade(rules, classesFor("w", "cost"), undefined, "border-radius")
      ).map((r) => round(r * 1024)),
      shadow: parseShadow(
        cascade(
          rules,
          classesFor("w", "cost", "shadow"),
          undefined,
          "box-shadow"
        )
      ).map(({ x, y }) => ({ x: round(x * 1024), y: round(y * 1024) }))
    },
    half: {
      width: round(
        em(cascade(rules, classesFor("w", "half"), undefined, "width"))! * 1024
      ),
      radii: parseRadii(
        cascade(rules, classesFor("w", "half"), undefined, "border-radius")
      ).map((r) => round(r * 1024)),
      shift: half([]),
      costShift: half(["cost"])
    },
    fixed: {
      width: round(
        em(cascade(rules, classesFor("w", "fw"), undefined, "width"))! * 1024
      )
    }
  };

  const categories = [...new Set(codes.map((code) => categoryOf.get(code)!))];
  const symbols = codes.map((code) => {
    const icon = iconOf.get(code)!;
    const plain = lay(classesFor(code));
    const plainWidth = round(plain.width * 1024);
    const cost = costOf(code);
    return {
      code,
      name: nameOf(code),
      category: categoryOf.get(code)!,
      icon: icon.code,
      viewBox: icon.viewBox.join(" "),
      layers: icon.layers.map(({ role }) => role),
      ...(plainWidth === icon.viewBox[2] ? {} : { width: plainWidth }),
      ...(cost ? { cost } : {}),
      ...(loyalty[code] ? { loyalty: loyalty[code] } : {})
    };
  });
  const info = symbols.map(
    ({ code, name, category, icon, viewBox, layers }) => ({
      code,
      name,
      category,
      icon,
      viewBox,
      layers
    })
  );
  const layouts = symbols.map(
    ({ code, icon, viewBox, width, cost, loyalty: numbers }) => {
      const [x, y, w, h] = viewBox.split(" ").map(Number);
      if (x !== 0 || y !== 0 || h !== 1024) {
        throw new Error(`${code}: viewBox ${viewBox} is not "0 0 width 1024"`);
      }
      return [
        code,
        {
          ...(icon === code ? {} : { icon }),
          w,
          ...(width === undefined ? {} : { width }),
          ...(cost ? { cost } : {}),
          ...(numbers ? { loyalty: numbers } : {})
        }
      ] as const;
    }
  );
  const aliases = Object.fromEntries(
    icons
      .filter(({ aliases: list }) => list.length > 0)
      .map(({ code, aliases: list }) => [code, list])
  );

  // Every upstream SVG file draws a glyph some icon uses, or is excluded with a reason.
  const used = new Set(
    [...drawingOfIcon.values()].flatMap((layers) =>
      layers.map(({ codepoint: cp }) => cp)
    )
  );
  const glyphByName = new Map(
    [...font].flatMap(([cp, { names: list }]) =>
      list.map((name) => [name, cp] as const)
    )
  );
  const svgMap = Object.fromEntries(
    readdirSync(join(upstreamDir, "svg"))
      .filter((file) => file.endsWith(".svg"))
      .map((file) => file.slice(0, -4))
      .map((name) => {
        const cp = glyphByName.get(name);
        if (!cp) {
          throw new Error(`svg/${name}.svg matches no glyph in the font`);
        }
        if (!used.has(cp)) {
          throw new Error(`svg/${name}.svg draws \\${cp}, which no icon uses`);
        }
        return [name, cp] as const;
      })
  );

  const metadata = [
    `// ${notice}`,
    `import type { LayerRole } from "../paints";`,
    "",
    `/** The upstream Mana version these icons were generated from. */`,
    `export const upstreamVersion = ${JSON.stringify(manifest.version)};`,
    "",
    `export type SymbolCode = ${codes.map((code) => JSON.stringify(code)).join(" | ")};`,
    "",
    `export type Category = ${categories.map((category) => JSON.stringify(category)).join(" | ")};`,
    "",
    `export const categories: readonly Category[] = ${JSON.stringify(categories)};`,
    "",
    `export interface SymbolInfo {`,
    `  readonly code: SymbolCode;`,
    `  readonly name: string;`,
    `  readonly category: Category;`,
    `  /** The canonical code of the icon that draws this symbol: the sprite symbol id (\`ms-\` and this code) and the \`./icons\` export. Differs from \`code\` for aliases. */`,
    `  readonly icon: SymbolCode;`,
    `  readonly viewBox: string;`,
    `  /** The roles of the icon's layers, bottom to top. */`,
    `  readonly layers: readonly LayerRole[];`,
    `}`,
    "",
    `/** Every symbol class upstream defines, in upstream order. */`,
    `export const symbols: readonly SymbolInfo[] = [\n${info.map((symbol) => `  ${JSON.stringify(symbol)}`).join(",\n")}\n];`,
    "",
    `/** The gradient paint servers \`ms-mechanic\` and the multicolour \`ms-grad\` use. The sprite carries them; inline icons carry the one they use. */`,
    `export const gradients = ${JSON.stringify(gradients)} as const;`,
    ""
  ].join("\n");

  // What \`iconElement\` needs to lay a symbol out, apart from the public metadata so that rendering an icon does not bundle every symbol's name.
  const layoutModule = [
    `// ${notice}`,
    `// Internal to iconElement: not exported from the package, and free to change.`,
    "",
    `/** A glyph placed in a box, in the box's units (1024 to the em): the icon \`icon\` (the whole drawing when absent), or only layer \`layer\` of the symbol's own icon in inline mode. */`,
    `export interface Part {`,
    `  readonly icon?: string;`,
    `  readonly layer?: number;`,
    `  readonly x: number;`,
    `  readonly y: number;`,
    `  readonly scale: number;`,
    `  /** Where layer \`layer\` sits in the symbol's own icon (x, font units): inline mode moves it back by this much. */`,
    `  readonly offset?: number;`,
    `  /** How far \`ms-half\` moves this glyph, where that differs from \`boxes.half.costShift\`. */`,
    `  readonly half?: number;`,
    `  /** \`ms-duo\` hides this glyph (upstream's \`.ms-duo::after\` empties it). */`,
    `  readonly unduo?: true;`,
    `  /** Presentation attributes upstream sets on this glyph alone (\`color\`, a halo's \`stroke\`). */`,
    `  readonly attributes?: Readonly<Record<string, string>>;`,
    `}`,
    "",
    `/** How \`ms-cost\` lays a symbol out: the circle's box and the glyphs in it. */`,
    `export interface CostLayout {`,
    `  readonly width: number;`,
    `  readonly height: number;`,
    `  /** A split (hybrid) cost: the circle's top left and bottom right halves take two colours. */`,
    `  readonly split?: boolean;`,
    `  /** The box's width with \`ms-half\`, where that is not \`boxes.half.width\`. */`,
    `  readonly halfWidth?: number;`,
    `  readonly parts: readonly Part[];`,
    `}`,
    "",
    `/** How a loyalty symbol draws its number: the number's font size and baseline in the symbol's units, its colour, and the text for 0–20 (empty where upstream draws none). */`,
    `export interface LoyaltyLayout {`,
    `  readonly size: number;`,
    `  readonly baseline: number;`,
    `  readonly color: string | undefined;`,
    `  readonly text: readonly string[];`,
    `}`,
    "",
    `/** A symbol's layout: its icon (when that is not its own code), the icon's width (its viewBox is \`0 0 w 1024\`), its box when upstream makes it wider than its glyphs (\`ms-100\`), and its cost and loyalty layouts where they differ from the default. */`,
    `export interface Layout {`,
    `  readonly icon?: string;`,
    `  readonly w: number;`,
    `  readonly width?: number;`,
    `  readonly cost?: CostLayout;`,
    `  readonly loyalty?: LoyaltyLayout;`,
    `}`,
    "",
    `/** Every symbol's layout, by code. */`,
    `export const layouts: Readonly<Record<string, Layout>> = {\n${layouts.map(([code, entry]) => `  ${JSON.stringify(code)}: ${JSON.stringify(entry)}`).join(",\n")}\n};`,
    "",
    `/** The cost circle (\`ms-cost\`, its radii and two shadows), the half box (\`ms-half\`: its width, radii and how far it moves the glyphs without and with a cost) and the fixed width (\`ms-fw\`), in the units of a 1024-unit em. */`,
    `export const boxes = ${JSON.stringify(boxes)} as const;`,
    "",
    `/** The characters of loyalty numbers on a 1000-unit em, the pen at the origin on the baseline. */`,
    `export const numerals: Readonly<Record<string, { readonly advance: number; readonly d: string }>> = ${JSON.stringify(numerals)};`,
    ""
  ].join("\n");

  const files = new Map<string, string>([
    ["metadata.ts", metadata],
    ["layouts.ts", layoutModule],
    [
      "metadata.json",
      `${JSON.stringify({ upstreamVersion: manifest.version, categories, aliases, symbols: info }, null, 2)}\n`
    ],
    [
      "icons.ts",
      renderIconsModule(icons, family, {
        typeName: "IconData",
        typeImport: "../types"
      })
    ],
    ["sprite.svg", renderSprite(icons, family)],
    ["icons.css", iconsCss({ notice, symbols, sprite: "sprite.svg" })],
    [
      "mana.css",
      stylesheet({ notice, rules, blocks, symbols, boxes, gradients })
    ],
    [
      "MANA-LICENSE.md",
      `# Mana licence\n\nThe icons in this folder are generated from [Mana](https://github.com/andrewgioia/mana) ${manifest.version} by ${manifest.author}: the glyph outlines from its font (\`fonts/mana.svg\`) and the layout and colours from its stylesheet (\`css/mana.css\`). Loyalty numbers (in the \`.\` entry's \`numerals\`) are Mana's own numeral outlines, set on the metrics of the MPlantin font upstream also ships (advance widths and vertical extent), with the plus and minus drawn as plain bars at MPlantin's bar positions; no MPlantin outline is included. Upstream's licence terms, from its README:\n\n${/## License\n+(?<licence>[\s\S]*?)\s*$/.exec(readFileSync(join(upstreamDir, "README.md"), "utf8").replaceAll("\r\n", "\n"))!.groups!.licence}\n`
    ],
    ...icons.map(
      (icon) => [svgFile(icon.code), renderIconFile(icon, family)] as const
    )
  ]);
  return {
    files,
    icons,
    symbols,
    svgMap,
    identifiers: icons.map((icon) => identifier("ms", icon.code))
  };
};

// Run as a script (`vp run generate`), not when a test imports it. `import.meta.main` would say so, but needs Node 24.2 and `engines` allows 24.0.
if (resolve(process.argv[1] ?? "") === import.meta.filename) {
  writeFiles(generatedDir, generate().files);
}
