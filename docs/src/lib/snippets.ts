// The copy formats of the detail panel. Shared by the detail pages (rendered at build time) and the browser's client script (which fills the panel in place), so it must not import the cores: their metadata would ship to the browser.

export type Family = "keyrune" | "mana";

/** The styling the toolbar sets, as component props (plus a text colour, which is CSS, not a prop). */
export interface Style {
  /** Keyrune: a rarity name (`common` … `timeshifted`). */
  readonly rarity?: string | undefined;
  readonly gradient?: boolean | undefined;
  readonly foil?: boolean | undefined;
  /** Mana: only applied where the symbol is a cost symbol. */
  readonly cost?: boolean | undefined;
  readonly shadow?: boolean | undefined;
  /** A CSS colour, or undefined for the text colour. */
  readonly color?: string | undefined;
}

export const frameworks = ["react", "vue", "svelte", "astro"] as const;
export type Framework = (typeof frameworks)[number];

export const formats = [
  ...frameworks,
  "core",
  "sprite",
  "css",
  "code"
] as const;
export type Format = (typeof formats)[number];

export const formatLabels: Readonly<Record<Format, string>> = {
  react: "React",
  vue: "Vue",
  svelte: "Svelte",
  astro: "Astro",
  core: "renderToString",
  sprite: "Sprite <use>",
  css: "CSS class",
  code: "Code"
};

const component = (family: Family): string =>
  family === "keyrune" ? "Keyrune" : "Mana";

const prefix = (family: Family): string => (family === "keyrune" ? "ss" : "ms");

type Prop = readonly [name: string, value: string | true];

/** The props a component needs for `code` in `style`, in the order the docs write them. */
export const propsFor = (
  family: Family,
  code: string,
  style: Style,
  costable: boolean
): Prop[] => {
  if (family === "keyrune") {
    return [
      ["set", code],
      ...(style.rarity ? [["rarity", style.rarity] as const] : []),
      ...(style.gradient && !style.foil ? [["gradient", true] as const] : []),
      ...(style.foil ? [["foil", true] as const] : [])
    ];
  }
  return [
    ["symbol", code],
    ...(costable && style.cost && !style.shadow
      ? [["cost", true] as const]
      : []),
    ...(costable && style.shadow ? [["shadow", true] as const] : [])
  ];
};

/** The classes `iconElement` gives the root `<svg>` for these props (sizes and fixed width aside), in its order. */
export const classesFor = (
  family: Family,
  code: string,
  style: Style,
  costable: boolean
): string => {
  const p = prefix(family);
  if (family === "keyrune") {
    return [
      p,
      `${p}-${code}`,
      style.rarity && `${p}-${style.rarity}`,
      (style.gradient || style.foil) && `${p}-grad`,
      style.foil && `${p}-foil`
    ]
      .filter(Boolean)
      .join(" ");
  }
  const cost = costable && (style.cost || style.shadow);
  return [
    p,
    `${p}-${code}`,
    cost && `${p}-cost`,
    costable && style.shadow && `${p}-shadow`
  ]
    .filter(Boolean)
    .join(" ");
};

const attribute = ([name, value]: Prop): string =>
  value === true ? name : `${name}="${value}"`;

const tag = (name: string, props: Prop[], style?: string): string =>
  `<${name} ${[...props.map(attribute), ...(style ? [style] : [])].join(" ")} />`;

const coreValue = ([name, value]: Prop): string =>
  `${name}: ${value === true ? "true" : JSON.stringify(value)}`;

/** Sets `style="color: …"` on the root of a markup string. */
const withColor = (markup: string, color: string | undefined): string =>
  color
    ? markup.replace(/^<(?<tag>\w+)/u, `<$<tag> style="color: ${color}"`)
    : markup;

export interface SnippetInput {
  readonly family: Family;
  readonly code: string;
  readonly style: Style;
  readonly costable: boolean;
  /** The sprite-mode markup for these props: `renderToString` at build time, the rendered icon in the browser. */
  readonly markup: string;
}

/** Every copy format for one icon. */
export const snippets = ({
  family,
  code,
  style,
  costable,
  markup
}: SnippetInput): Record<Format, string> => {
  const name = component(family);
  const props = propsFor(family, code, style, costable);
  const color = style.color;
  const htmlStyle = color ? `style="color: ${color}"` : undefined;
  const jsxStyle = color ? `style={{ color: "${color}" }}` : undefined;
  const pkg = `@mtgkit/${family}`;
  return {
    react: `import { ${name} } from "@mtgkit/react";\n\n${tag(name, props, jsxStyle)}`,
    vue: `<script setup lang="ts">\nimport { ${name} } from "@mtgkit/vue";\n</script>\n\n<template>\n  ${tag(name, props, htmlStyle)}\n</template>`,
    svelte: `<script lang="ts">\n  import { ${name} } from "@mtgkit/svelte";\n</script>\n\n${tag(name, props, htmlStyle)}`,
    astro: `---\nimport { ${name} } from "@mtgkit/astro";\n---\n\n${tag(name, props, htmlStyle)}`,
    core: `import { renderToString } from "${pkg}";\n\nrenderToString({ ${props.map(coreValue).join(", ")} });`,
    sprite: withColor(markup, color),
    css: `<i class="${classesFor(family, code, style, costable)}"${htmlStyle ? ` ${htmlStyle}` : ""}></i>`,
    code
  };
};
