/**
 * A core's inline icon as an `<svg>` takumi can draw. Icons are described by the cores' `iconElement`, but their colours (rarity colours and gradients, foil, a cost's circle and shadow, a split cost's halves) come from the cores' stylesheets, through classes and custom properties that takumi's SVG renderer does not read. So each icon's paints are resolved here, by the Figma plugin's replay of those stylesheets (`plugins/figma/src/ui/icons/cascade.ts`), and takumi gets an `<svg>` with concrete colours.
 *
 * Nothing here reads a file: the stylesheet is handed in as text, so this draws the same in Node (the image generators in this folder) and in a browser (the picture apps/upkeep shares a deck as).
 */

import type { SvgElement as KeyruneElement } from "@mtgkit/keyrune";
import type { SvgElement as ManaElement } from "@mtgkit/mana";
import { createElement, type CSSProperties, type ReactElement } from "react";
import {
  computeStyle,
  parseStylesheet,
  resolveValue
} from "../../plugins/figma/src/ui/icons/cascade";

export { parseStylesheet };

/** A core's stylesheet, read by {@link parseStylesheet}. */
export type Rules = ReturnType<typeof parseStylesheet>;

/** The element tree either core's `iconElement` returns. */
type SvgElement = KeyruneElement | ManaElement;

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
 * The icon `iconElement` describes, the stylesheet's cascade (`rules`) replayed on the root and its paints resolved. The icon takes the box a browser gives it, its `height` (`1em`, a cost's `1.3em` at the stylesheet's `0.95em`) by the viewBox's width, so `fontSize` sizes it; `style` adds to that box, and a drawing narrower than a width given there is centred in it.
 *
 * The cores' stylesheets let an icon paint outside its viewBox (`overflow: visible`), but takumi clips an `<svg>` to its viewBox, so the `<svg>` is drawn with its viewBox widened by {@link overflow} on every side, and as much larger than the box, centred on it and spilling out of it as the browser's drawing does.
 */
export const icon = (
  { attributes, children }: SvgElement,
  rules: Rules,
  style?: CSSProperties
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
