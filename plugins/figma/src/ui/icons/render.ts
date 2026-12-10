/**
 * Turns an entry and the toolbar's options into what Figma gets: the cores draw the icon (`iconElement`, inline mode), their stylesheets decide its colours (`cascade.ts`), and this module flattens the result into one `<path>` per painted layer with concrete colours, plus a Figma fill for each.
 *
 * The same rendering feeds the grid's previews, with `currentColor` left in place for the base colour so the previews follow the plugin's theme.
 */

import keyruneCss from "@mtgkit/keyrune/css?raw";
import type { rarities } from "@mtgkit/keyrune";
import {
  iconElement as keyruneElement,
  paints as keyrunePaints
} from "@mtgkit/keyrune";
import manaCss from "@mtgkit/mana/css?raw";
import { iconElement as manaElement, paints as manaPaints } from "@mtgkit/mana";
import type { FillSpec, InsertRequest, Rgb } from "../../ipc/contract.js";
import { computeStyle, parseStylesheet, resolveValue } from "./cascade.js";
import type { Entry } from "./catalog.js";

export type Rarity = (typeof rarities)[number];

export interface Options {
  /** The inserted frame's height in px. */
  size: number;
  /** The colour of a symbol nothing else colours, as `#rrggbb`. */
  color: string;
  keyrune: {
    rarity: Rarity | "none";
    gradient: boolean;
    foil: boolean;
    duo: boolean;
  };
  mana: { cost: boolean; shadow: boolean };
}

export const defaultOptions: Options = {
  size: 32,
  color: "#000000",
  keyrune: { rarity: "none", gradient: false, foil: false, duo: false },
  mana: { cost: false, shadow: false }
};

/** One painted shape: a `<path>` with its paints resolved. */
export interface Layer {
  /** The core's paint role (`symbol`, `inner`, `cost`, `shadow`, …). */
  name: string;
  d: string;
  transform?: string;
  fill: string;
  stroke?: string;
  strokeWidth?: string;
}

interface Gradient {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stops: ReadonlyArray<{ offset: string; color: string }>;
}

export interface Rendered {
  viewBox: string;
  width: number;
  height: number;
  layers: Layer[];
  gradients: Map<string, Gradient>;
}

interface Element {
  readonly tag: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: ReadonlyArray<Element | string>;
}

const stylesheets = {
  keyrune: parseStylesheet(keyruneCss),
  mana: parseStylesheet(manaCss)
};

const rolePaints: Record<
  Entry["family"],
  Record<string, Readonly<Record<string, string>>>
> = { keyrune: keyrunePaints, mana: manaPaints };

/** The role whose paint attributes a path carries, read back from the core's `paints`. */
const roleOf = (
  family: Entry["family"],
  attributes: Readonly<Record<string, string>>
): string =>
  Object.entries(rolePaints[family]).find(
    ([, paint]) =>
      paint.fill === attributes.fill && paint.stroke === attributes.stroke
  )?.[0] ?? "path";

type Matrix = [number, number, number, number, number, number];

const identity: Matrix = [1, 0, 0, 1, 0, 0];

const parseMatrix = (transform: string): Matrix => {
  const numbers = /^matrix\((?<args>[^)]*)\)$/u
    .exec(transform.trim())
    ?.groups?.args?.trim()
    .split(/[\s,]+/u)
    .map(Number);
  if (numbers?.length !== 6 || numbers.some(Number.isNaN)) {
    throw new Error(`Unsupported transform "${transform}"`);
  }
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = numbers;
  return [a, b, c, d, e, f];
};

const multiply = (
  [a, b, c, d, e, f]: Matrix,
  [g, h, i, j, k, l]: Matrix
): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f
];

const isIdentity = (matrix: Matrix): boolean =>
  matrix.every((value, i) => value === identity[i]);

const round = (value: number): number => Math.round(value * 1e4) / 1e4;

const visible = (paint: string): boolean =>
  paint !== "none" && paint !== "transparent";

/** The core's drawing of an entry with these options. */
const draw = (entry: Entry, options: Options): Element => {
  if (entry.family === "keyrune") {
    const { rarity, gradient, foil, duo } = options.keyrune;
    return keyruneElement({
      icon: entry.icon,
      rarity: rarity === "none" ? undefined : rarity,
      gradient,
      foil,
      class: duo ? "ss-duo" : undefined
    });
  }
  return manaElement({
    icon: entry.icon,
    cost: options.mana.cost,
    shadow: options.mana.shadow
  });
};

/**
 * Renders an entry to flat, resolved layers. `color` is the colour the icon inherits (`currentColor` for previews). Invisible layers (an unused duo or border layer) are dropped. Throws on anything the flattening cannot represent, such as a `<use>` or a nested `<svg>`.
 */
export const render = (
  entry: Entry,
  options: Options,
  color: string
): Rendered => {
  const root = draw(entry, options);
  const style = computeStyle(stylesheets[entry.family], {
    classes: new Set(root.attributes.class?.split(/\s+/u)),
    attributes: new Set(Object.keys(root.attributes))
  });
  const declared = style.get("color");
  const rootColor =
    declared === undefined ? color : resolveValue(declared, style, color);
  const layers: Layer[] = [];
  const gradients = new Map<string, Gradient>();

  interface Context {
    color: string;
    fill: string | undefined;
    stroke: string | undefined;
    strokeWidth: string | undefined;
    matrix: Matrix;
  }

  const visit = (node: Element | string, context: Context): void => {
    if (typeof node === "string") return;
    const { tag, attributes, children } = node;
    if (tag === "title") return;
    if (tag === "defs") {
      for (const child of children) {
        if (typeof child === "string" || child.tag !== "linearGradient") {
          throw new Error(`Unsupported <defs> content in ${entry.id}`);
        }
        const {
          id = "",
          x1 = "0",
          y1 = "0",
          x2 = "1",
          y2 = "0"
        } = child.attributes;
        gradients.set(id, {
          x1,
          y1,
          x2,
          y2,
          stops: child.children.flatMap((stop) =>
            typeof stop === "string"
              ? []
              : [
                  {
                    offset: stop.attributes.offset ?? "0",
                    color: stop.attributes["stop-color"] ?? "#000"
                  }
                ]
          )
        });
      }
      return;
    }
    if (tag !== "g" && tag !== "path") {
      throw new Error(`Cannot flatten <${tag}> in ${entry.id}`);
    }
    const inner: Context = {
      color:
        attributes.color === undefined
          ? context.color
          : resolveValue(attributes.color, style, context.color),
      fill: attributes.fill ?? context.fill,
      stroke: attributes.stroke ?? context.stroke,
      strokeWidth: attributes["stroke-width"] ?? context.strokeWidth,
      matrix:
        attributes.transform === undefined
          ? context.matrix
          : multiply(context.matrix, parseMatrix(attributes.transform))
    };
    if (tag === "g") {
      for (const child of children) visit(child, inner);
      return;
    }
    const fill = resolveValue(inner.fill ?? "black", style, inner.color);
    const stroke =
      inner.stroke === undefined
        ? "none"
        : resolveValue(inner.stroke, style, inner.color);
    if (!visible(fill) && !visible(stroke)) return;
    layers.push({
      name: roleOf(entry.family, attributes),
      d: attributes.d ?? "",
      ...(isIdentity(inner.matrix)
        ? {}
        : { transform: `matrix(${inner.matrix.map(round).join(" ")})` }),
      fill,
      ...(visible(stroke)
        ? { stroke, strokeWidth: inner.strokeWidth ?? "1" }
        : {})
    });
  };

  const top: Context = {
    color: rootColor,
    fill: style.get("fill"),
    stroke: style.get("stroke"),
    strokeWidth: style.get("stroke-width")?.replace(/px$/u, ""),
    matrix: identity
  };
  for (const child of root.children) visit(child, top);

  const viewBox = root.attributes.viewBox ?? "0 0 0 0";
  const [, , width = 0, height = 0] = viewBox.split(" ").map(Number);
  return { viewBox, width, height, layers, gradients };
};

const named: Readonly<Record<string, string>> = {
  black: "#000000",
  white: "#ffffff"
};

/** Parses the colours the cores' stylesheets use (`#rgb`, `#rrggbb`, `rgb()`/`rgba()`, `black`, `white`) to 0–1 channels and alpha. */
export const parseColor = (value: string): Rgb & { a: number } => {
  const text = named[value.toLowerCase()] ?? value;
  const hex = /^#(?<digits>[\da-f]{3}|[\da-f]{6})$/iu.exec(text)?.groups
    ?.digits;
  if (hex !== undefined) {
    const full =
      hex.length === 3
        ? hex.replaceAll(/(?<digit>.)/gu, "$<digit>$<digit>")
        : hex;
    const [r = 0, g = 0, b = 0] = [0, 2, 4].map(
      (at) => Number.parseInt(full.slice(at, at + 2), 16) / 255
    );
    return { r, g, b, a: 1 };
  }
  const args = /^rgba?\((?<args>[^)]*)\)$/iu
    .exec(text)
    ?.groups?.args?.split(/[\s,/]+/u)
    .filter(Boolean)
    .map(Number);
  if (args && (args.length === 3 || args.length === 4)) {
    const [r = 0, g = 0, b = 0, a = 1] = args;
    return { r: r / 255, g: g / 255, b: b / 255, a };
  }
  throw new Error(`Unsupported colour "${value}"`);
};

const toHex = ({ r, g, b }: Rgb): string =>
  `#${[r, g, b]
    .map((channel) =>
      Math.round(channel * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;

const gradientId = (paint: string): string | undefined =>
  /^url\(#(?<id>[^)]+)\)$/u.exec(paint)?.groups?.id;

/** A layer's fill as a Figma paint. */
export const toFill = (
  paint: string,
  gradients: ReadonlyMap<string, Gradient>
): FillSpec | null => {
  if (paint === "none" || paint === "transparent") return null;
  const id = gradientId(paint);
  if (id !== undefined) {
    const gradient = gradients.get(id);
    if (!gradient) throw new Error(`Unknown gradient "${id}"`);
    return {
      type: "GRADIENT_LINEAR",
      from: [Number(gradient.x1), Number(gradient.y1)],
      to: [Number(gradient.x2), Number(gradient.y2)],
      stops: gradient.stops.map(({ offset, color }) => ({
        position: Number(offset),
        color: parseColor(color)
      }))
    };
  }
  const { a, ...color } = parseColor(paint);
  return { type: "SOLID", color, opacity: a };
};

const escape = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");

/** A paint as SVG attributes: concrete colours become `#rrggbb` plus an opacity, which every importer reads; `currentColor` and gradient references pass through. */
const paintAttributes = (name: "fill" | "stroke", paint: string): string => {
  if (paint === "currentColor" || gradientId(paint) !== undefined) {
    return ` ${name}="${escape(paint)}"`;
  }
  const { a, ...rgb } = parseColor(paint);
  return ` ${name}="${toHex(rgb)}"${a < 1 ? ` ${name}-opacity="${round(a)}"` : ""}`;
};

/** The rendering as an SVG document: one top-level `<path>` per layer, bottom to top, and the gradients they use. With `size`, the root gets that width and height in px. */
export const toSvg = (
  { viewBox, layers, gradients }: Rendered,
  size?: { width: number; height: number }
): string => {
  const used = [
    ...new Set(layers.map((layer) => gradientId(layer.fill)).filter(Boolean))
  ];
  const defs = used
    .map((id) => {
      const { x1, y1, x2, y2, stops } = gradients.get(id ?? "")!;
      return `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops
        .map(({ offset, color }) => {
          const { a, ...rgb } = parseColor(color);
          return `<stop offset="${offset}" stop-color="${toHex(rgb)}"${a < 1 ? ` stop-opacity="${round(a)}"` : ""}/>`;
        })
        .join("")}</linearGradient>`;
    })
    .join("");
  const paths = layers
    .map(
      ({ d, transform, fill, stroke, strokeWidth }) =>
        `<path${paintAttributes("fill", fill)}${
          stroke === undefined
            ? ""
            : `${paintAttributes("stroke", stroke)} stroke-width="${strokeWidth}"`
        }${transform === undefined ? "" : ` transform="${transform}"`} d="${escape(d)}"/>`
    )
    .join("");
  const dimensions = size
    ? ` width="${round(size.width)}" height="${round(size.height)}"`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${dimensions} viewBox="${viewBox}">${defs ? `<defs>${defs}</defs>` : ""}${paths}</svg>`;
};

const familyNames = { keyrune: "Keyrune", mana: "Mana" } as const;

/** What the sandbox needs to insert `entry` with `options`: the frame is `options.size` px tall. */
export const toInsertRequest = (
  entry: Entry,
  options: Options
): InsertRequest => {
  const rendered = render(entry, options, options.color);
  const height = options.size;
  const width = (options.size * rendered.width) / rendered.height;
  return {
    name: `${familyNames[entry.family]} / ${entry.code.toUpperCase()} / ${entry.name}`,
    svg: toSvg(rendered, { width, height }),
    width: round(width),
    height: round(height),
    layers: rendered.layers.map(({ name, fill }) => ({
      name,
      fill: toFill(fill, rendered.gradients)
    }))
  };
};
