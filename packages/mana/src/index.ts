import {
  boxes,
  layouts,
  numerals,
  type Layout,
  type Part
} from "./generated/layouts";
import {
  categories,
  gradients,
  symbols,
  upstreamVersion,
  type Category,
  type SymbolCode,
  type SymbolInfo
} from "./generated/metadata";
import { paints, type LayerRole, type Role } from "./paints";
import type { IconData, IconLayer } from "./types";

export { categories, gradients, paints, symbols, upstreamVersion };
export type {
  Category,
  IconData,
  IconLayer,
  LayerRole,
  Role,
  SymbolCode,
  SymbolInfo
};

export const sizes = ["2x", "3x", "4x", "5x", "6x"] as const;
export type Size = (typeof sizes)[number];

/** The loyalty numbers a loyalty symbol can show (`loyalty={3}` on `loyalty-up` reads "+3"). */
export const loyaltyRange = { min: 0, max: 20 } as const;

/** Where sprite-mode icons look for the sprite unless told otherwise: serve `@mtgkit/mana/sprite.svg` at this path. */
export const defaultSprite = "/mana.svg";

/** The braced symbols of card text whose letters are not a code. */
const notation: Readonly<Record<string, string>> = {
  t: "tap",
  q: "untap",
  a: "acorn",
  pw: "planeswalker",
  "∞": "infinity",
  "½": "1-2"
};

/**
 * A symbol as card data or a template may pass it, as a code: lower case, a number as its digits, and card notation (`{W}`, `{W/U}`, `{2/W}`, `{G/W/P}`, `{T}`) as the code that draws it. Anything that is not a string or a number is no code.
 */
const codeOf = (symbol: unknown): string | undefined => {
  if (typeof symbol === "number") return String(symbol);
  if (typeof symbol !== "string") return undefined;
  const braced = /^\{(?<inner>[^{}]*)\}$/.exec(symbol)?.groups?.inner;
  const code = (braced ?? symbol)
    .toLowerCase()
    // `1/2` is a half, not `12`; a hybrid's halves are written together (`w/u` → `wu`).
    .replaceAll(/(?<=\d)\/(?=\d)/g, "-")
    .replaceAll("/", "");
  return (braced === undefined ? undefined : notation[code]) ?? code;
};

// Built on first use, so a bundle that never looks a symbol up drops `symbols`.
let symbolsByCode: Map<string, SymbolInfo> | undefined;

/** Looks a symbol up by code or card notation, in any case: `W`, `{W}`, `{W/U}`, `{2/W}`, `{G/W/P}`, `{T}`, `{½}`, and a number as its digits. Aliases resolve to their own entry, whose `icon` is the canonical code. A missing code is unknown, not an error: `card?.cost` is `undefined` until the card loads. */
export const resolveSymbol = (
  code: string | undefined
): SymbolInfo | undefined => {
  const key = codeOf(code);
  if (key === undefined) return undefined;
  symbolsByCode ??= new Map(symbols.map((symbol) => [symbol.code, symbol]));
  return symbolsByCode.get(key);
};

interface CommonProps {
  size?: Size | undefined;
  /** Fixed width (upstream's `ms-fw`): every icon takes the same 1em width, centred. With `cost`, the circle becomes a pill 1em wide, as upstream. */
  fixed?: boolean | undefined;
  /** Draws the symbol as a mana cost (upstream's `ms-cost`): in a circle coloured by the symbol, split costs in two halves. */
  cost?: boolean | undefined;
  /** Adds the cost's drop shadow (upstream's `ms-shadow`); implies `cost`, as in v1. */
  shadow?: boolean | undefined;
  /** Only the right half of the symbol (upstream's `ms-half`), for half mana costs. */
  half?: boolean | undefined;
  /** The number on a loyalty symbol (`loyalty-up`, `loyalty-down`, `loyalty-zero`, `loyalty-start`), 0 to 20. Other symbols and other numbers only get the class. */
  loyalty?: number | undefined;
  /** The accessible name. Without one (or with an empty string) the icon is decorative and hidden from assistive technology. A number a template passes is used as its digits. */
  title?: string | undefined;
  /** Extra classes, appended. `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-ci ms-ci-wu` and the other upstream modifiers work through the stylesheet. */
  class?: string | undefined;
}

/** Sprite mode: the icon is a `<use>` of the sprite, so no glyph path data ships in JavaScript. */
export interface SpriteProps extends CommonProps {
  /** A symbol code or card notation (`{W/U}`), in any case. The key is required, but the value may be `undefined` while data loads. Unknown and missing codes do not throw: they draw nothing (a cost draws an empty circle), as upstream's font does. */
  symbol: SymbolCode | (string & {}) | undefined;
  /** The sprite URL. Defaults to `defaultSprite`. */
  sprite?: string | undefined;
  icon?: undefined;
}

/** Inline mode: the icon's paths are rendered in place from data imported from `@mtgkit/mana/icons`. */
export interface InlineProps extends CommonProps {
  icon: IconData;
  symbol?: undefined;
  sprite?: undefined;
}

/** The props every framework component accepts (plus its own pass-through attributes). */
export type ManaProps = SpriteProps | InlineProps;

type PropName = keyof SpriteProps | keyof InlineProps;
const names = [
  "symbol",
  "icon",
  "sprite",
  "size",
  "fixed",
  "cost",
  "shadow",
  "half",
  "loyalty",
  "title",
  "class"
] as const satisfies readonly PropName[];

/** Every prop key `iconElement` reads, so a framework component can tell its core props from attributes to pass through to the `<svg>`. A compile error here means the list and `ManaProps` have drifted apart. */
export const propNames: [Exclude<PropName, (typeof names)[number]>] extends [
  never
]
  ? typeof names
  : never = names;

/** A framework-neutral description of an SVG element: what `renderToString` serialises and what each framework component renders. Attribute names are SVG/DOM names (`class`, `viewBox`, `stop-color`, `aria-hidden`, `stroke-width`). */
export interface SvgElement {
  readonly tag:
    | "svg"
    | "title"
    | "defs"
    | "linearGradient"
    | "stop"
    | "g"
    | "use"
    | "path";
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: ReadonlyArray<SvgElement | string>;
}

const element = (
  tag: SvgElement["tag"],
  attributes: Readonly<Record<string, string>>,
  children: ReadonlyArray<SvgElement | string> = []
): SvgElement => ({ tag, attributes, children });

const num = (value: number): string => String(Math.round(value * 100) / 100);
/** A scale factor, finer than a coordinate: 0.512 of a 1000-unit numeral is a whole unit per 2000. */
const factor = (value: number): string => String(Math.round(value * 1e4) / 1e4);

const gradientDefs = (name: keyof typeof gradients): SvgElement => {
  const { id, x1, y1, x2, y2, stops } = gradients[name];
  return element(
    "linearGradient",
    { id, x1, y1, x2, y2 },
    stops.map(({ offset, color }) =>
      element("stop", { offset, "stop-color": color })
    )
  );
};

/**
 * A box with rounded corners (top left, top right, bottom right, bottom left), shrunk as CSS shrinks radii that do not fit, as path data. With `side`, only the part where `side(x, y) <= 0`, for a half-plane `side` (a split cost's halves).
 */
const roundedBox = (
  width: number,
  height: number,
  radii: readonly number[],
  offset: readonly [number, number] = [0, 0],
  side?: (x: number, y: number) => number
): string => {
  const [dx, dy] = offset;
  const [tl = 0, tr = 0, br = 0, bl = 0] = radii;
  const fit = Math.min(
    1,
    ...[
      [width, tl + tr],
      [width, bl + br],
      [height, tl + bl],
      [height, tr + br]
    ].map(([room, sum]) => (sum! > 0 ? room! / sum! : 1))
  );
  const [a, b, c, d] = [tl * fit, tr * fit, br * fit, bl * fit];
  // The outline clockwise from the top left, as straight edges and quarter arcs (angles clockwise from the x axis).
  type Segment =
    | { line: readonly [number, number, number, number] }
    | {
        arc: readonly [
          cx: number,
          cy: number,
          r: number,
          from: number,
          to: number
        ];
      };
  const quarter = Math.PI / 2;
  const segments: Segment[] = [
    { line: [a, 0, width - b, 0] },
    { arc: [width - b, b, b, -quarter, 0] },
    { line: [width, b, width, height - c] },
    { arc: [width - c, height - c, c, 0, quarter] },
    { line: [width - c, height, d, height] },
    { arc: [d, height - d, d, quarter, 2 * quarter] },
    { line: [0, height - d, 0, a] },
    { arc: [a, a, a, 2 * quarter, 3 * quarter] }
  ];
  const inside = side ?? ((): number => -1);
  // Each segment cut where it crosses the half-plane's edge, keeping the pieces inside.
  const pieces: Array<{
    from: [number, number];
    to: [number, number];
    arc?: number;
  }> = [];
  for (const segment of segments) {
    if ("line" in segment) {
      const [x0, y0, x1, y1] = segment.line;
      if (x0 === x1 && y0 === y1) continue;
      const at = (t: number): [number, number] => [
        x0 + (x1 - x0) * t,
        y0 + (y1 - y0) * t
      ];
      const [f0, f1] = [inside(x0, y0), inside(x1, y1)];
      const cuts = f0 * f1 < 0 ? [f0 / (f0 - f1)] : [];
      const ts = [0, ...cuts, 1];
      for (let i = 0; i < ts.length - 1; i++) {
        if (inside(...at((ts[i]! + ts[i + 1]!) / 2)) <= 0) {
          pieces.push({ from: at(ts[i]!), to: at(ts[i + 1]!) });
        }
      }
    } else {
      const [cx, cy, r, from, to] = segment.arc;
      if (r === 0) continue;
      const at = (angle: number): [number, number] => [
        cx + r * Math.cos(angle),
        cy + r * Math.sin(angle)
      ];
      // Where the circle meets the edge: `side` is linear, so side(at(θ)) = k + p cos θ + q sin θ.
      const k = inside(cx, cy);
      const p = inside(cx + r, cy) - k;
      const q = inside(cx, cy + r) - k;
      const amplitude = Math.hypot(p, q);
      const phase = Math.atan2(q, p);
      const cuts =
        side && amplitude > Math.abs(k)
          ? [
              phase + Math.acos(-k / amplitude),
              phase - Math.acos(-k / amplitude)
            ]
              .map(
                (angle) =>
                  from +
                  ((((angle - from) % (4 * quarter)) + 4 * quarter) %
                    (4 * quarter))
              )
              .filter((angle) => angle > from && angle < to)
              .toSorted((x, y) => x - y)
          : [];
      const angles = [from, ...cuts, to];
      for (let i = 0; i < angles.length - 1; i++) {
        if (inside(...at((angles[i]! + angles[i + 1]!) / 2)) <= 0) {
          pieces.push({ from: at(angles[i]!), to: at(angles[i + 1]!), arc: r });
        }
      }
    }
  }
  if (pieces.length === 0) return "";
  // Start after a gap, so the half-plane's edge closes the outline.
  const start = pieces.findIndex((piece, i) => {
    const previous = pieces.at(i - 1)!;
    return (
      Math.hypot(
        previous.to[0] - piece.from[0],
        previous.to[1] - piece.from[1]
      ) > 1e-6
    );
  });
  const ordered = [
    ...pieces.slice(Math.max(start, 0)),
    ...pieces.slice(0, Math.max(start, 0))
  ];
  const point = ([x, y]: readonly [number, number]): string =>
    `${num(x + dx)} ${num(y + dy)}`;
  let path = `M${point(ordered[0]!.from)}`;
  let pen = ordered[0]!.from;
  for (const { from, to, arc } of ordered) {
    if (Math.hypot(pen[0] - from[0], pen[1] - from[1]) > 1e-6) {
      path += `L${point(from)}`;
    }
    path +=
      arc === undefined
        ? `L${point(to)}`
        : `A${num(arc)} ${num(arc)} 0 0 1 ${point(to)}`;
    pen = to;
  }
  return `${path}Z`;
};

/**
 * Both gradients `ms-mechanic` and the multicolour `ms-grad` paint with, in a zero-size `<svg class="ms-defs">` (mana.css takes it out of the layout). Render it once, high in the page and before any icon, when inline gradient icons can sit in hidden content.
 *
 * Each inline gradient icon carries its own copy of the gradient it uses, under a shared id (`ms-grad-mechanic`), and `url(#ms-grad-mechanic)` paints with the first element in the document that has that id. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint every later gradient icon with nothing, and Chromium does the same for a collapsed `<details>`. A copy placed before all of them, and never hidden, is the one every icon uses. `serialize(sharedDefs())` gives its markup.
 */
export const sharedDefs = (): SvgElement =>
  element(
    "svg",
    { class: "ms-defs", width: "0", height: "0", "aria-hidden": "true" },
    [
      element("defs", {}, [
        gradientDefs("mechanic"),
        gradientDefs("multicolor")
      ])
    ]
  );

/** A title a template may pass: a number is its digits; an empty string or anything else is no title. */
const titleOf = (title: unknown): string | undefined =>
  typeof title === "number" && Number.isFinite(title)
    ? String(title)
    : typeof title === "string" && title !== ""
      ? title
      : undefined;

/** A code's layout, and the code itself, in any case or card notation; `undefined` for an unknown code. */
const layoutOf = (
  symbol: unknown
): { code: string; icon: string; layout: Layout } | undefined => {
  const code = codeOf(symbol);
  if (code === undefined || !Object.hasOwn(layouts, code)) return undefined;
  const layout = layouts[code]!;
  return { code, icon: layout.icon ?? code, layout };
};

/**
 * Turns component props into the `<svg>` to render. Pure and deterministic: no ids are generated, so server and client output match.
 *
 * The `<svg>` is upstream's box for the symbol in 1024 units to the em: the glyph's advance box, the cost circle (1.3em), the half box or the fixed 1em width; `height` is that box's height in em.
 *
 * - Sprite mode: the symbol is a `<use href="{sprite}#ms-{icon}">` of the sprite, laid out from a compact table of codes (no symbol names), with `x`, `y`, `width` and `height` where a cost, half or fixed width moves or scales it.
 * - Inline mode: one `<path>` per layer with its role's paint, in a `<g transform>` where moved or scaled. With an `ms-mechanic` or `ms-grad` class the icon carries the gradient it uses in `<defs>` (id `ms-grad-…`), and the sprite has its own. Copies share the id, so see `sharedDefs` when such icons can be hidden.
 * - With `ms-duo`, a split cost leaves out the glyph upstream's `.ms-duo::after` empties, in both modes.
 * - A cost draws its circle (`cost`, or `split-top` and `split-bottom` halves) and with `shadow` two `shadow` copies under it; a symbol upstream lays out glyph by glyph in a cost (split, snow) places each glyph on its own. A half keeps the right half and cuts the drawing with a nested `<svg>`. A loyalty number is one `<path>` per character in the `number` paint.
 * - `title` gives `role="img"`, `aria-label` and a `<title>` (the tooltip); without it the icon is `aria-hidden`.
 */
export const iconElement = (props: ManaProps): SvgElement => {
  const { size, fixed, half } = props;
  const title = titleOf(props.title);
  const shadow = props.shadow === true;
  const cost = props.cost === true || shadow;
  const found = layoutOf(props.icon?.code ?? props.symbol);
  const info = found?.layout;
  const code = props.icon?.code ?? found?.code;
  const sprite = props.sprite ?? defaultSprite;
  const extra = props.class?.split(/\s+/) ?? [];
  const duo = extra.includes("ms-duo");
  const glyphWidth = props.icon
    ? Number(props.icon.viewBox.split(" ")[2])
    : (info?.w ?? 0);
  const loyalty =
    Number.isInteger(props.loyalty) &&
    props.loyalty! >= loyaltyRange.min &&
    props.loyalty! <= loyaltyRange.max
      ? props.loyalty!
      : undefined;

  // The box and where the symbol's glyphs go in it.
  let width = info?.width ?? glyphWidth;
  let height = 1024;
  let parts: readonly Part[] = [{ x: 0, y: 0, scale: 1 }];
  let split = false;
  if (cost) {
    const layout = info?.cost;
    width = layout?.width ?? boxes.cost.width;
    height = layout?.height ?? boxes.cost.height;
    parts = layout?.parts ?? [
      { x: (boxes.cost.width - glyphWidth) / 2, y: boxes.cost.y, scale: 1 }
    ];
    split = layout?.split === true;
  }
  let shift = 0;
  let radii: readonly number[] = boxes.cost.radii;
  if (half) {
    shift = cost ? boxes.half.costShift : boxes.half.shift;
    width = (cost && info?.cost?.halfWidth) || boxes.half.width;
    radii = boxes.half.radii;
  } else if (fixed) {
    // Upstream centres the line in the fixed width: the cost's content, or the glyph (whatever box `ms-100` has).
    shift = (boxes.fixed.width - (cost ? width : glyphWidth)) / 2;
    width = boxes.fixed.width;
  }

  const place = ({
    icon,
    layer,
    offset = 0,
    x,
    y,
    scale,
    half: halfShift,
    unduo,
    attributes = {}
  }: Part): SvgElement[] => {
    const left =
      x +
      (half && cost ? (halfShift ?? shift) : shift) -
      (props.icon ? offset * scale : 0);
    const moved = left !== 0 || y !== 0 || scale !== 1;
    if (props.icon) {
      const layers =
        layer === undefined ? props.icon.layers : [props.icon.layers[layer]!];
      const paths = layers.map(({ role, d }) =>
        element("path", { ...paints[role], d })
      );
      if (!moved && Object.keys(attributes).length === 0) return paths;
      return [
        element(
          "g",
          {
            ...(moved
              ? {
                  transform: `matrix(${factor(scale)} 0 0 ${factor(scale)} ${num(left)} ${num(y)})`
                }
              : {}),
            ...attributes
          },
          paths
        )
      ];
    }
    // Sprite mode draws a glyph from its own icon, with the plain symbol's paint, so the glyph `ms-duo` empties is left out here.
    if (duo && unduo) return [];
    const drawn = icon === undefined ? found : layoutOf(icon);
    if (!drawn) return [];
    const drawnWidth = drawn.layout.w;
    // A `<use>` of a symbol fills its own box: give it one unless the symbol's box is the icon's.
    const fills = !moved && drawnWidth === width && height === 1024;
    return [
      element("use", {
        href: `${sprite}#ms-${drawn.icon}`,
        ...(fills
          ? {}
          : {
              x: num(left),
              y: num(y),
              width: num(drawnWidth * scale),
              height: num(1024 * scale)
            }),
        ...attributes
      })
    ];
  };

  const background: SvgElement[] = [];
  if (cost) {
    const box = (
      role: Role,
      offset?: readonly [number, number],
      side?: (x: number, y: number) => number
    ): SvgElement =>
      element("path", {
        ...paints[role],
        d: roundedBox(width, height, radii, offset, side)
      });
    if (shadow) {
      for (const { x, y } of boxes.cost.shadow) {
        background.push(box("shadow", [x, y]));
      }
    }
    if (split) {
      // Upstream's 135deg gradient with a hard stop at 50%: the edge runs at 45 degrees through the box's centre. The top half lies over the whole box, so no seam shows along the edge.
      const centre = (width + height) / 2;
      background.push(
        box("split-bottom"),
        box("split-top", undefined, (x, y) => x + y - centre)
      );
    } else background.push(box("cost"));
  }

  let drawing = parts.flatMap(place);
  if (half) {
    // The half box hides what falls outside it, as upstream's `overflow: hidden`.
    drawing = [
      element("svg", { width: num(width), height: num(height) }, drawing)
    ];
  }

  const number: SvgElement[] = [];
  const text =
    loyalty === undefined ? "" : (info?.loyalty?.text[loyalty] ?? "");
  if (text && info?.loyalty) {
    const { size: fontSize, baseline } = info.loyalty;
    const scale = fontSize / 1000;
    // Loyalty numbers are ASCII (`+12`), so splitting into UTF-16 units splits them into characters.
    const characters = text.split("").map((char) => numerals[char]!);
    let pen =
      (width -
        characters.reduce((sum, { advance }) => sum + advance, 0) * scale) /
      2;
    for (const { advance, d } of characters) {
      number.push(
        element("path", {
          ...paints.number,
          transform: `matrix(${factor(scale)} 0 0 ${factor(scale)} ${num(pen)} ${num(baseline)})`,
          d
        })
      );
      pen += advance * scale;
    }
  }

  const graded = props.icon
    ? [
        ...(extra.includes("ms-mechanic") ? (["mechanic"] as const) : []),
        ...(extra.includes("ms-grad") ? (["multicolor"] as const) : [])
      ]
    : [];
  const classes = [
    "ms",
    code && `ms-${code}`,
    size && (sizes as readonly string[]).includes(size) && `ms-${size}`,
    cost && "ms-cost",
    shadow && "ms-shadow",
    half && "ms-half",
    fixed && "ms-fw",
    loyalty !== undefined && `ms-loyalty-${loyalty}`,
    props.class
  ];
  return element(
    "svg",
    {
      class: classes.filter(Boolean).join(" "),
      viewBox: `0 0 ${num(width)} ${num(height)}`,
      // A zero-width viewBox gives no aspect ratio, which would leave the width to the browser.
      ...(width === 0 ? { width: "0" } : {}),
      height: `${Math.round((height / 1024) * 1e4) / 1e4}em`,
      ...(title
        ? { role: "img", "aria-label": title }
        : { "aria-hidden": "true" })
    },
    [
      ...(title ? [element("title", {}, [title])] : []),
      ...(graded.length > 0
        ? [element("defs", {}, graded.map(gradientDefs))]
        : []),
      ...background,
      ...drawing,
      ...number
    ]
  );
};

const escapeText = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (value: string): string =>
  escapeText(value).replaceAll('"', "&quot;");

/** An `SvgElement` tree as markup, every element closed explicitly and text and attribute values escaped: what `renderToString` returns for `iconElement(props)`. */
export const serialize = ({ tag, attributes, children }: SvgElement): string =>
  `<${tag}${Object.entries(attributes)
    .map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
    .join(
      ""
    )}>${children.map((child) => (typeof child === "string" ? escapeText(child) : serialize(child))).join("")}</${tag}>`;

/** The canonical markup for `props`: `iconElement` serialised. Framework components must render the same markup. */
export const renderToString = (props: ManaProps): string =>
  serialize(iconElement(props));
