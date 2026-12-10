// Reads what Mana's stylesheet says: which glyph each pseudo-element shows for a combination of classes and how it is laid out (css/mana.css, upstream's build of its Sass), and the symbol catalogue (names and categories from docs/icons.html).
import { readFileSync } from "node:fs";

export type Pseudo = "before" | "after";

interface Rule {
  classes: readonly string[];
  pseudo: Pseudo | undefined;
  property: string;
  value: string;
  important: boolean;
  order: number;
}

export interface Selector {
  classes: readonly string[];
  pseudo: Pseudo | undefined;
}

/** One rule block of the stylesheet: its selectors and declarations in source order. Selectors that are not a compound of classes, optionally with `::before` or `::after`, are dropped: those in {@link unreadSelectors}, and `@font-face` blocks. Any other selector naming an `ms` class fails, so an upstream rule the generator cannot read is never skipped silently. */
export interface Block {
  selectors: readonly Selector[];
  declarations: ReadonlyArray<readonly [property: string, value: string]>;
}

const isPseudo = (value: string | undefined): value is Pseudo =>
  value === "before" || value === "after";

/** Selectors naming an `ms` class that the generator does not read, each with why skipping it is safe. A new one upstream fails `generate` until it is modelled or listed here. */
const unreadSelectors: Readonly<Record<string, string>> = {
  // Nesting a cost inside a half (`<span class="ms-half"><i class="ms ms-cost">`): a two-element structure, not one icon. Not supported (PLAN, Phase 3 amendment 8).
  "span.ms-half": "Styles a wrapper element around an icon.",
  "span.ms-half > .ms-cost": "Styles an icon inside a wrapper element.",
  // The level symbol's number is a child element upstream's docs put inside it.
  ".ms-level > span": "Styles a child element, not the icon.",
  // A list marker on `defense-print`, which neither the sprite nor CSS image mode draws (PLAN, Phase 3 amendment 8).
  ".ms-defense-print::marker": "A list marker, not a glyph layer."
};

export const readBlocks = (file: string): Block[] =>
  [
    ...readFileSync(file, "utf8")
      .replaceAll(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/(?<selectors>[^{}]+)\{(?<body>[^{}]*)\}/g)
  ]
    .map(({ groups }) => ({
      selectors: groups!.selectors!.split(",").flatMap((selector) => {
        const match =
          /^(?<compound>(?:\.[\w-]+)+)(?:::(?<pseudo>before|after))?$/.exec(
            selector.trim()
          );
        if (!match) {
          if (
            /\.ms(?:-|\b)/.test(selector) &&
            !(selector.trim() in unreadSelectors)
          ) {
            throw new Error(
              `${file}: the generator cannot read the selector "${selector.trim()}". Model it, or list it in \`unreadSelectors\` with why it is safe to skip.`
            );
          }
          return [];
        }
        const { compound, pseudo } = match.groups!;
        return [
          {
            classes: [...compound!.matchAll(/\.(?<name>[\w-]+)/g)].map(
              (m) => m.groups!.name!
            ),
            pseudo: isPseudo(pseudo) ? pseudo : undefined
          }
        ];
      }),
      declarations: groups!
        .body!.split(";")
        .map((declaration) =>
          /^\s*(?<property>[\w-]+)\s*:\s*(?<value>[\s\S]+?)\s*$/.exec(
            declaration
          )
        )
        .filter((match) => match !== null)
        .map(
          ({ groups: declaration }) =>
            [declaration!.property!, declaration!.value!] as const
        )
    }))
    .filter(({ selectors }) => selectors.length > 0);

/** Every declaration of every block, one per selector, for {@link cascade}. */
export const readRules = (file: string): Rule[] =>
  readBlocks(file)
    .flatMap(({ selectors, declarations }) =>
      selectors.flatMap(({ classes, pseudo }) =>
        declarations.map(([property, value]) => ({
          classes,
          pseudo,
          property,
          value: value.replace(/\s*!important$/, ""),
          important: value.endsWith("!important"),
          order: 0
        }))
      )
    )
    .map((rule, order) => ({ ...rule, order }));

/** Resolves one property of an element with `classes` (or of its pseudo-element) by importance, specificity and source order. Inherited values are the caller's business. */
export const cascade = (
  rules: readonly Rule[],
  classes: ReadonlySet<string>,
  pseudo: Pseudo | undefined,
  property: string
): string | undefined => {
  const key = (rule: Rule): number[] => [
    Number(rule.important),
    rule.classes.length,
    rule.order
  ];
  let winner: Rule | undefined;
  for (const rule of rules) {
    if (
      rule.property !== property ||
      rule.pseudo !== pseudo ||
      !rule.classes.every((name) => classes.has(name))
    ) {
      continue;
    }
    const [a, b] = [key(rule), winner ? key(winner) : []];
    const index = a.findIndex((value, i) => value !== b[i]);
    if (!winner || a[index]! > b[index]!) winner = rule;
  }
  return winner?.value;
};

/** A `content: "\e600"` value as a code point (`e600`); undefined for no content or for text such as a loyalty number. */
export const codepoint = (content: string | undefined): string | undefined =>
  /^"\\(?<hex>e[0-9a-f]{3})"$/i.exec(content ?? "")?.groups?.hex?.toLowerCase();

/** A `content: "+3"` value as its text. */
export const text = (content: string | undefined): string | undefined =>
  /^"(?<text>[^"\\]*)"$/.exec(content ?? "")?.groups?.text;

/** A length in em (`.55em`, `-0.38em`, `0`) as a number; undefined for anything else. */
export const em = (value: string | undefined): number | undefined => {
  if (value === "0") {
    return 0;
  }
  const match = /^(?<number>-?\d*\.?\d+)em$/.exec(value ?? "");
  return match ? Number(match.groups!.number) : undefined;
};

export interface CatalogueEntry {
  code: string;
  name: string;
  category: string;
}

/** The symbols upstream's icon page lists, in its order, under its `<h4>` headings. An entry may stand for several classes (`tribal, multiple`). Entries whose code is not a class (colour indicator combinations, duo variants) are returned too; the caller ignores them. */
export const readCatalogue = (file: string): CatalogueEntry[] => {
  const html = readFileSync(file, "utf8");
  const entries: CatalogueEntry[] = [];
  let category: string | undefined;
  for (const match of html.matchAll(
    /<h4[^>]*>(?<heading>[^<]*)<\/h4>|<i class="ms [^"]*"><\/i>\s*(?<name>[^<]*?)\s*<em>\((?<codes>[^)]*)\)<\/em>/g
  )) {
    const { heading, name: label, codes } = match.groups!;
    if (heading !== undefined) {
      category = heading.replaceAll("&amp;", "&");
      continue;
    }
    if (!category) {
      throw new Error(`${file}: ${codes} has no heading`);
    }
    const name = label!
      .replaceAll("&nbsp;", "")
      .replaceAll("&amp;", "&")
      .trim();
    for (const code of codes!.split(/\s*,\s*/)) {
      entries.push({ code, name, category });
    }
  }
  return entries;
};
