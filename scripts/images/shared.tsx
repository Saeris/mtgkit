/**
 * What the image generators in this folder share: the palette, the fonts, the render-to-PNG helper and the pieces the images are built from (the colour stripe, the mark, set and mana symbols). Images are React elements that takumi (https://takumi.kane.tw) lays out and draws, without a browser.
 *
 * The fonts are files in the repository's packages, so an image renders the same on every machine: Beleren Bold from `@mtgkit/beleren` for headings, Inter from Fontsource for body text.
 *
 * Icons are drawn by the cores' `iconElement`, but their colours (rarity colours and gradients, foil, a cost's circle and shadow, a split cost's halves) come from the cores' stylesheets, through classes and custom properties that takumi's SVG renderer does not read. So each icon's paints are resolved here, by the Figma plugin's replay of those stylesheets (`plugins/figma/src/ui/icons/cascade.ts`), and takumi gets an `<svg>` with concrete colours.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  iconElement as keyruneElement,
  type InlineProps as KeyruneProps,
  type SvgElement as KeyruneElement
} from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import {
  iconElement as manaElement,
  type InlineProps as ManaProps,
  type SvgElement as ManaElement
} from "@mtgkit/mana";
import { Renderer } from "@takumi-rs/core";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import {
  createElement,
  type CSSProperties,
  type ReactElement,
  type ReactNode
} from "react";
import {
  computeStyle,
  parseStylesheet,
  resolveValue
} from "../../plugins/figma/src/ui/icons/cascade";

/** The bytes of a file a package exports. */
const read = (specifier: string): Buffer =>
  readFileSync(fileURLToPath(import.meta.resolve(specifier)));

/** The five colours of mana, in WUBRG order, as the stripe along the top of every image. */
const stripe = ["#f0f2c0", "#b5cde3", "#aca29a", "#db8664", "#93b483"];

export interface Theme {
  /** Text and plain icons. */
  ink: string;
  /** The wordmark and the mark. */
  brand: string;
  /** Secondary text. */
  soft: string;
  background: string;
  /** The plugin window's background. */
  card: string;
  /** Hairlines. */
  line: string;
}

export const light: Theme = {
  ink: "#14283a",
  brand: "#284558",
  soft: "#4a6173",
  background: "#f8fafc",
  card: "#fff",
  line: "#d9e0e6"
};

export const dark: Theme = {
  ink: "#eef1f4",
  brand: "#e8ebef",
  soft: "#a9b7c2",
  background: "#16222c",
  card: "#2c2c2c",
  line: "#33434f"
};

export const headingFont = "Beleren";
export const bodyFont = "Inter";

const renderer = new Renderer();
await Promise.all([
  renderer.registerFont({
    name: headingFont,
    weight: 700,
    data: read("@mtgkit/beleren/files/beleren-latin-700-normal.woff2")
  }),
  ...[400, 600].map(async (weight) =>
    renderer.registerFont({
      name: bodyFont,
      weight,
      data: read(`@fontsource/inter/files/inter-latin-${weight}-normal.woff2`)
    })
  )
]);

/** Draws `element` into a `width` × `height` PNG at `path`. With `scale`, the layout is in CSS pixels of `width / scale` × `height / scale`, drawn `scale` times as dense. */
export const renderPng = async (
  element: ReactNode,
  path: string,
  {
    width,
    height,
    scale = 1
  }: { width: number; height: number; scale?: number }
): Promise<void> => {
  const { node, css } = await fromJsx(element);
  const png = await renderer.render(node, {
    width,
    height,
    devicePixelRatio: scale,
    css
  });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png);
};

/** The page an image is drawn on: the theme's background and ink, and the stripe along the top, `stripeHeight` tall. */
export const Page = ({
  theme,
  stripeHeight,
  children
}: {
  theme: Theme;
  stripeHeight: number;
  children: ReactNode;
}): ReactElement => (
  <div
    style={{
      display: "flex",
      position: "relative",
      width: "100%",
      height: "100%",
      background: theme.background,
      color: theme.ink,
      fontFamily: bodyFont
    }}
  >
    <div
      style={{
        display: "flex",
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: stripeHeight
      }}
    >
      {stripe.map((colour) => (
        <div key={colour} style={{ flexGrow: 1, background: colour }} />
      ))}
    </div>
    {children}
  </div>
);

type Rules = ReturnType<typeof parseStylesheet>;

/** The element tree either core's `iconElement` returns. */
type SvgElement = KeyruneElement | ManaElement;

const stylesheets = {
  keyrune: parseStylesheet(read("@mtgkit/keyrune/css").toString()),
  mana: parseStylesheet(read("@mtgkit/mana/css").toString())
};

/** The root `<svg>` properties the stylesheets set that an SVG renderer reads as presentation attributes. */
const presentation = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linejoin",
  "paint-order"
];

/** A value that reads the stylesheet: `env(--ss-fill, var(--ss-fill, currentColor))`. */
const reference = /\b(?:env|var)\(/u;

/** A core's element as React elements, every paint that reads the stylesheet resolved against the root's computed `style`. `currentColor` stays, for the renderer to resolve through the `color` attributes. */
const toReact = (
  { tag, attributes, children }: SvgElement,
  style: ReadonlyMap<string, string>
): ReactElement =>
  createElement(
    tag,
    Object.fromEntries(
      Object.entries(attributes).map(([name, value]) => [
        name,
        reference.test(value)
          ? resolveValue(value, style, "currentColor")
          : value
      ])
    ),
    ...children.map((child) =>
      typeof child === "string" ? child : toReact(child, style)
    )
  );

/** How far past its viewBox, as a fraction of its height, an icon may paint: a cost's shadow reaches about 5% past the circle, below and to the left, and a border's stroke half its 10% width. */
const overflow = 0.1;

/**
 * A core's inline icon as an `<svg>` takumi can draw: the stylesheet's cascade replayed on the root and its paints resolved. The icon takes the box a browser gives it, its `height` (`1em`, a cost's `1.3em` at the stylesheet's `0.95em`) by the viewBox's width, so `fontSize` sizes it; `style` adds to that box, and a drawing narrower than a width given there is centred in it.
 *
 * The cores' stylesheets let an icon paint outside its viewBox (`overflow: visible`), but takumi clips an `<svg>` to its viewBox, so the `<svg>` is drawn with its viewBox widened by {@link overflow} on every side, and as much larger than the box, centred on it and spilling out of it as the browser's drawing does.
 */
const icon = (
  { attributes, children }: SvgElement,
  rules: Rules,
  style: CSSProperties | undefined
): ReactElement => {
  const computed = computeStyle(rules, {
    classes: new Set(attributes.class?.split(/\s+/u)),
    attributes: new Set(Object.keys(attributes))
  });
  const resolved = (name: string): string | undefined => {
    const value = computed.get(name);
    return value === undefined
      ? undefined
      : resolveValue(value, computed, "currentColor");
  };
  const [x = 0, y = 0, width = 0, height = 0] = (attributes.viewBox ?? "")
    .split(/\s+/u)
    .map(Number);
  /** The icon's height in em. */
  const em = Number.parseFloat(attributes.height ?? "1em");
  const pad = overflow * height;
  const svg = createElement(
    "svg",
    {
      viewBox: [x - pad, y - pad, width + 2 * pad, height + 2 * pad].join(" "),
      color: resolved("color"),
      ...Object.fromEntries(
        presentation.flatMap((name) => {
          const value = resolved(name);
          return value === undefined ? [] : [[name, value]];
        })
      ),
      style: {
        flexShrink: 0,
        width: `${100 + (200 * pad) / width}%`,
        height: `${100 + 200 * overflow}%`,
        objectFit: "contain"
      }
    },
    ...children.map((child) =>
      typeof child === "string" ? child : toReact(child, computed)
    )
  );
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        fontSize: computed.get("font-size"),
        width: `${(em * width) / height}em`,
        height: `${em}em`,
        ...style
      }}
    >
      {svg}
    </div>
  );
};

/** A set symbol from `@mtgkit/keyrune/icons`, with the core's props (`rarity`, `gradient`, `foil`, …). One em tall, in the text colour unless a rarity colours it. */
export const Keyrune = ({
  style,
  ...props
}: KeyruneProps & { style?: CSSProperties }): ReactElement =>
  icon(keyruneElement(props), stylesheets.keyrune, style);

/** A mana symbol from `@mtgkit/mana/icons`, with the core's props (`cost`, `shadow`, …). */
export const Mana = ({
  style,
  ...props
}: ManaProps & { style?: CSSProperties }): ReactElement =>
  icon(manaElement(props), stylesheets.mana, style);

/** The project's mark, the Legends set symbol, `height` tall in the text colour. */
export const Mark = ({ height }: { height: number }): ReactElement => (
  <Keyrune icon={ssLeg} style={{ fontSize: height }} />
);
