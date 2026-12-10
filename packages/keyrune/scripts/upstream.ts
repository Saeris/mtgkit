// Reads what Keyrune's LESS sources say: the set catalogue (icons.less), which glyph each pseudo-element shows for every combination of `.ss-duo` and `.ss-border` (core, duo, border, icons), and the rarity colours and gradients (rarities.less).
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface Rule {
  selector: string;
  property: string;
  value: string;
  important: boolean;
  order: number;
}

const stripComments = (source: string): string =>
  source.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/\/\/[^\n]*/g, "");

/** Flattens nested LESS (`&` and descendant nesting only, which is all Keyrune uses) into one rule per selector and declaration. */
export const flattenLess = (source: string, prefix: string): Rule[] => {
  const text = stripComments(source).replaceAll("@{ss-prefix}", prefix);
  const rules: Rule[] = [];
  let i = 0;
  const declare = (selectors: readonly string[], declaration: string): void => {
    const groups = /^(?<property>[\w-]+)\s*:\s*(?<value>[\s\S]+)$/.exec(
      declaration.trim()
    )?.groups;
    if (!groups || selectors.length === 0) return;
    const important = groups.value!.trim().endsWith("!important");
    const value = groups.value!.trim().replace(/\s*!important$/, "");
    for (const selector of selectors) {
      rules.push({
        selector,
        property: groups.property!,
        value,
        important,
        order: 0
      });
    }
  };
  const block = (parents: readonly string[]): void => {
    let buffer = "";
    while (i < text.length) {
      const char = text[i++]!;
      if (char === "{") {
        const own = buffer
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
        buffer = "";
        block(
          parents.length === 0
            ? own
            : parents.flatMap((parent) =>
                own.map((selector) =>
                  selector.includes("&")
                    ? selector.replaceAll("&", parent)
                    : `${parent} ${selector}`
                )
              )
        );
      } else if (char === ";" || char === "}") {
        declare(parents, buffer);
        buffer = "";
        if (char === "}") return;
      } else buffer += char;
    }
  };
  block([]);
  return rules;
};

export type Pseudo = "before" | "after" | "marker";

const isPseudo = (value: string | undefined): value is Pseudo =>
  value === "before" || value === "after" || value === "marker";

interface Compound {
  pseudo: Pseudo | undefined;
  classes: string[];
  not: string[];
}

const parseSelector = (selector: string): Compound | undefined => {
  const groups =
    /^(?<compound>(?:\.[\w-]+|:not\(\.[\w-]+\))+)(?:::?(?<pseudo>before|after|marker))?$/.exec(
      selector
    )?.groups;
  // Anything else (descendant selectors, attribute selectors) is skipped here; `assertModelled` fails `generate` on one that names an `ss` class.
  if (!groups) return undefined;
  const compound = groups.compound!;
  return {
    pseudo: isPseudo(groups.pseudo) ? groups.pseudo : undefined,
    classes: [
      ...compound
        .replaceAll(/:not\([^)]*\)/g, "")
        .matchAll(/\.(?<name>[\w-]+)/g)
    ].map((m) => m.groups!.name!),
    not: [...compound.matchAll(/:not\(\.(?<name>[\w-]+)\)/g)].map(
      (m) => m.groups!.name!
    )
  };
};

/** Selectors naming an `ss` class that {@link cascade} cannot read and skips, each with why skipping it is safe. Empty today: every selector in Keyrune's stylesheet is a compound of classes and `:not(.class)`, optionally with a pseudo-element. */
const unreadSelectors: Readonly<Record<string, string>> = {};

/**
 * Layout declarations the generator does not read, with every value upstream uses today. Layers stack at the glyph's origin at the glyph's size (`assembleIcon`), which is what each of these values does; keyrune.css reproduces the element's own box (sizes, fixed width) by hand.
 *
 * - On a pseudo-element (a layer): absolutely positioned at 0 0, one em, the full box.
 * - On one set's element: the three-layer sets' `display: list-item` (the `::marker` layer) and `text-align: revert`, which here compose in place instead (PLAN, Phase 2 amendment 5).
 */
const layerLayout: Readonly<Record<string, readonly string[]>> = {
  position: ["absolute"],
  left: ["0"],
  top: ["0"],
  right: [],
  bottom: [],
  width: ["100%"],
  height: ["100%"],
  "font-size": ["1em"],
  display: ["block"],
  translate: [],
  transform: [],
  margin: [],
  "margin-left": [],
  "margin-top": [],
  padding: [],
  "line-height": []
};
const setLayout: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(Object.keys(layerLayout).map((name) => [name, []])),
  display: ["list-item"],
  "list-style-position": ["inside"],
  "text-align": ["revert"]
};

/** Single declarations that differ from the values above but still leave the layer where the generator puts it, keyed by selector. */
const layoutExceptions: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  // Centres an absolutely positioned glyph as wide as its box: left 50% and translate -50% cancel out.
  ".ss-border.ss-tla::before": { left: "50%", translate: "-50%" },
  ".ss-border.ss-tla.ss-fw::before": { translate: "0" }
};

/** Classes keyrune.css styles by hand, whose own layout (the font's box, sizes, fixed width) is not a set's. */
const sharedClasses = new Set([
  "ss",
  "ss-2x",
  "ss-3x",
  "ss-4x",
  "ss-5x",
  "ss-6x",
  "ss-fw",
  "ss-duo",
  "ss-border",
  "ss-grad"
]);

/**
 * Fails when upstream's stylesheet says something the generator would silently ignore: a selector naming an `ss` class that the cascade cannot read, or a layout declaration with a value other than the known no-ops above. An upstream release that moves or resizes a layer then fails `generate` instead of rendering wrong.
 */
export const assertModelled = (rules: readonly Rule[]): void => {
  for (const { selector, property, value } of rules) {
    const compound = parseSelector(selector);
    if (!compound) {
      if (/\.ss(?:-|\b)/.test(selector) && !(selector in unreadSelectors)) {
        throw new Error(
          `Keyrune's stylesheet has a selector the generator cannot read: ${selector}. Model it, or list it in \`unreadSelectors\` with why it is safe to skip.`
        );
      }
      continue;
    }
    const known = compound.pseudo
      ? layerLayout
      : compound.classes.every((name) => sharedClasses.has(name))
        ? undefined
        : setLayout;
    const allowed = known?.[property];
    if (
      allowed &&
      !allowed.includes(value) &&
      layoutExceptions[selector]?.[property] !== value
    ) {
      throw new Error(
        `Keyrune's stylesheet sets ${property}: ${value} on ${selector}, which the generator does not model (it expects ${allowed.length > 0 ? allowed.join(" or ") : "none"}).`
      );
    }
  }
};

/** Importance, then specificity, then source order. */
const beats = (a: readonly number[], b: readonly number[]): boolean => {
  const index = a.findIndex((value, i) => value !== b[i]);
  return index !== -1 && a[index]! > b[index]!;
};

/** Resolves one property of one pseudo-element of an element with `classes`, by importance, specificity and source order. */
export const cascade = (
  rules: readonly Rule[],
  classes: ReadonlySet<string>,
  pseudo: Pseudo,
  property: string
): string | undefined => {
  let winner: { key: [number, number, number]; value: string } | undefined;
  for (const rule of rules) {
    if (rule.property !== property) continue;
    const compound = parseSelector(rule.selector);
    if (compound?.pseudo !== pseudo) continue;
    if (
      !compound.classes.every((name) => classes.has(name)) ||
      compound.not.some((name) => classes.has(name))
    ) {
      continue;
    }
    const key: [number, number, number] = [
      rule.important ? 1 : 0,
      compound.classes.length + compound.not.length,
      rule.order
    ];
    if (!winner || beats(key, winner.key)) winner = { key, value: rule.value };
  }
  return winner?.value;
};

/** Every rule of Keyrune's stylesheet, in the order `keyrune.less` imports its parts. */
export const readRules = (lessDir: string): Rule[] => {
  const files = [
    "core",
    "sizes",
    "duo",
    "rarities",
    "width",
    "icons",
    "border"
  ];
  return files
    .flatMap((file) =>
      flattenLess(readFileSync(join(lessDir, `${file}.less`), "utf8"), "ss")
    )
    .map((rule, order) => ({ ...rule, order }));
};

/** A `content: "\e600"` value as a code point (`e600`), or undefined for no content. */
export const codepoint = (content: string | undefined): string | undefined => {
  if (
    content === undefined ||
    /^(?<quote>['"])\k<quote>$/.test(content) ||
    content === "none"
  ) {
    return undefined;
  }
  const hex = /^"\\(?<hex>[0-9a-f]+)"$/i.exec(content)?.groups?.hex;
  if (!hex) throw new Error(`Unexpected content value ${content}`);
  return hex.toLowerCase();
};

export interface CatalogueEntry {
  code: string;
  name: string;
  category: string;
  codepoint: string;
}

// Trailing notes upstream adds to a set's name about how it is drawn, not what it is called.
const notes =
  /\s*\((?:inner|special glyph|updated [^)]*|this is the border[^)]*|using [^)]*|alias of [^)]*)\)$/i;

/**
 * The set catalogue from icons.less, in upstream order. Categories are its `/** Name *\/` block comments; a set's name is the `// comment` on its own selector line, or the rule's comment when a grouped selector line has none.
 */
export const readCatalogue = (file: string): CatalogueEntry[] => {
  const entries: CatalogueEntry[] = [];
  let category: string | undefined;
  let pending: Array<{ code: string; name: string | undefined }> = [];
  const lines = readFileSync(file, "utf8").split("\n");
  for (const [index, line] of lines.entries()) {
    const heading = /^\s*\*\s+(?<heading>.+?)\s*\*\/\s*$/.exec(line)?.groups
      ?.heading;
    if (heading && lines[index - 1]?.trim() === "/**") {
      category = heading;
      continue;
    }
    const selector =
      /^\.@\{ss-prefix\}-(?<code>[\w-]+):before\s*,?\s*(?:\{\s*content:\s*"\\[0-9a-f]+";\s*\})?\s*(?:\/\/\s*(?<comment>.*))?$/i.exec(
        line.trim()
      )?.groups;
    if (!selector) {
      if (line.includes("@{ss-prefix}")) {
        throw new Error(`icons.less: cannot read line ${index + 1}: ${line}`);
      }
      continue;
    }
    const comment = selector.comment?.trim();
    pending.push({
      code: selector.code!,
      name: comment === "" ? undefined : comment
    });
    const content = /\{\s*content:\s*"\\(?<hex>[0-9a-f]+)";\s*\}/i.exec(line)
      ?.groups?.hex;
    if (!content) continue;
    for (const { code, name } of pending) {
      const fullName = name ?? comment;
      if (!category || !fullName) {
        throw new Error(
          `icons.less: ${code} has no ${category ? "name" : "category"}`
        );
      }
      entries.push({
        code,
        name: fullName.replace(notes, ""),
        category,
        codepoint: content.toLowerCase()
      });
    }
    pending = [];
  }
  if (pending.length > 0) {
    throw new Error(
      `icons.less: selectors without a rule: ${pending.map(({ code }) => code).join(", ")}`
    );
  }
  return entries;
};

export interface Gradient {
  angle: number;
  stops: ReadonlyArray<readonly [offset: number, color: string]>;
}

export const rarityNames = [
  "common",
  "uncommon",
  "rare",
  "mythic",
  "timeshifted"
] as const;

/** Each rarity's colour and gradient, plus foil's. */
export type Rarities = Record<
  (typeof rarityNames)[number] | "foil",
  { color: string; gradient: Gradient }
>;

/** Rarity colours and gradients from rarities.less, plus foil, which upstream styles as a rarity. `common` has no gradient of its own: it uses the base `.ss-grad` one. */
export const readRarities = (lessDir: string): Rarities => {
  const rules = flattenLess(
    readFileSync(join(lessDir, "rarities.less"), "utf8"),
    "ss"
  ).map((rule, order) => ({ ...rule, order }));
  const gradientOf = (classes: string[]): Gradient => {
    const value = cascade(rules, new Set(classes), "before", "background");
    const match =
      /^linear-gradient\(\s*(?<angle>-?\d+)deg\s*,(?<stops>.*)\)$/.exec(
        value ?? ""
      )?.groups;
    if (!match) {
      throw new Error(
        `rarities.less: no standard linear-gradient for .${classes.join(".")}::before, found ${value}`
      );
    }
    const stops = match.stops!.split(",").map((stop) => {
      const parts =
        /^\s*(?<color>#[0-9a-f]{3,8})\s+(?<offset>\d+(?:\.\d+)?)%\s*$/i.exec(
          stop
        )?.groups;
      if (!parts) {
        throw new Error(`rarities.less: unexpected gradient stop "${stop}"`);
      }
      return [Number(parts.offset) / 100, parts.color!.toLowerCase()] as const;
    });
    return { angle: Number(match.angle), stops };
  };
  const colorOf = (name: string): string => {
    const rule = rules.find(
      (r) => r.selector === `.ss-${name}` && r.property === "color"
    );
    if (!rule) throw new Error(`rarities.less: no colour for .ss-${name}`);
    return rule.value.toLowerCase();
  };
  const rarity = (
    name: keyof Rarities
  ): { color: string; gradient: Gradient } => ({
    color: colorOf(name),
    gradient: gradientOf([
      "ss",
      "ss-grad",
      ...(name === "common" ? [] : [`ss-${name}`])
    ])
  });
  // In `rarityNames` order, then foil: the stylesheet and the sprite's gradients follow it.
  return {
    common: rarity("common"),
    uncommon: rarity("uncommon"),
    rare: rarity("rare"),
    mythic: rarity("mythic"),
    timeshifted: rarity("timeshifted"),
    foil: rarity("foil")
  };
};
