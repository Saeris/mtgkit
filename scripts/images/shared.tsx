/**
 * What the image generators in this folder share: the palette, the fonts, the render-to-PNG helper and the pieces the images are built from (the colour stripe, the mark, set and mana symbols). Images are React elements that takumi (https://takumi.kane.tw) lays out and draws, without a browser.
 *
 * The fonts are files in the repository's packages, so an image renders the same on every machine: Beleren Bold from `@mtgkit/beleren` for headings, Inter from Fontsource for body text.
 *
 * Icons are drawn by the cores' `iconElement`, their colours resolved from the cores' stylesheets (icon.tsx).
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  iconElement as keyruneElement,
  type InlineProps as KeyruneProps
} from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import {
  iconElement as manaElement,
  type InlineProps as ManaProps
} from "@mtgkit/mana";
import { Renderer } from "@takumi-rs/core";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { icon, parseStylesheet, type Rules } from "./icon";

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

/** Draws `element` into a `width` × `height` image, a PNG unless `format` says otherwise (WebP is lossless). With `scale`, the layout is in CSS pixels of `width / scale` × `height / scale`, drawn `scale` times as dense. */
export const render = async (
  element: ReactNode,
  {
    width,
    height,
    scale = 1,
    format = "png"
  }: { width: number; height: number; scale?: number; format?: "png" | "webp" }
): Promise<Buffer> => {
  const { node, css } = await fromJsx(element);
  return renderer.render(node, {
    width,
    height,
    devicePixelRatio: scale,
    format,
    css
  });
};

/** Draws `element` into a `width` × `height` PNG at `path`, as {@link render} does. */
export const renderPng = async (
  element: ReactNode,
  path: string,
  options: { width: number; height: number; scale?: number }
): Promise<void> => {
  const png = await render(element, options);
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

/** The cores' stylesheets, read for {@link icon}. */
export const stylesheets: Readonly<Record<"keyrune" | "mana", Rules>> = {
  keyrune: parseStylesheet(read("@mtgkit/keyrune/css").toString()),
  mana: parseStylesheet(read("@mtgkit/mana/css").toString())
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
