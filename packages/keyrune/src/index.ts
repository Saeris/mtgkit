import { drawings } from "./generated/drawings";
import {
  categories,
  fallbackSet,
  gradients,
  rarityColors,
  sets,
  upstreamVersion,
  type Category,
  type SetCode,
  type SetInfo
} from "./generated/metadata";
import { paints, type LayerRole } from "./paints";
import type { IconData, IconLayer } from "./types";

export {
  categories,
  fallbackSet,
  gradients,
  paints,
  rarityColors,
  sets,
  upstreamVersion
};
export type { Category, IconData, IconLayer, LayerRole, SetCode, SetInfo };

export const rarities = [
  "common",
  "uncommon",
  "rare",
  "mythic",
  "timeshifted"
] as const;
export type Rarity = (typeof rarities)[number];
/** The single-letter forms v1 accepted: `c`, `u`, `r`, `m`, `t`. */
export type RarityAlias = "c" | "u" | "r" | "m" | "t";

export const sizes = ["2x", "3x", "4x", "5x", "6x"] as const;
export type Size = (typeof sizes)[number];

/** Where sprite-mode icons look for the sprite unless told otherwise: serve `@mtgkit/keyrune/sprite.svg` at this path. */
export const defaultSprite = "/keyrune.svg";

/** Resolves a rarity or its first letter, in any case (`"m"`, `"M"`, `"Mythic"` → `"mythic"`), so card data's rarity can be passed as it is. Anything else, Scryfall's `special` and `bonus` included, is no rarity: upstream Keyrune has no colour for them. */
export const resolveRarity = (
  rarity: string | undefined
): Rarity | undefined => {
  if (typeof rarity !== "string") return undefined;
  const name = rarity.toLowerCase();
  return rarities.find(
    (candidate) =>
      candidate === name || (name.length === 1 && candidate.startsWith(name))
  );
};

/** A code as card data or a template may pass it: a number is its digits, anything else that is not a string is no code. */
const normalise = (code: unknown): string | undefined =>
  typeof code === "string"
    ? code.toLowerCase()
    : typeof code === "number"
      ? String(code)
      : undefined;

// Built on first use, so a bundle that never looks a set up drops `sets`.
let setsByCode: Map<string, SetInfo> | undefined;

/** Looks a set up by code, case-insensitively (card data often has `LEG`). Aliases resolve to their own entry, whose `icon` is the canonical code. A missing code is unknown, not an error: `card?.set` is `undefined` until the card loads. */
export const resolveSet = (code: string | undefined): SetInfo | undefined => {
  const key = normalise(code);
  if (key === undefined) return undefined;
  setsByCode ??= new Map(sets.map((set) => [set.code, set]));
  return setsByCode.get(key);
};

interface CommonProps {
  /** A rarity or its first letter, in any case; a string from card data type-checks, and an unknown one is no rarity. */
  rarity?: Rarity | RarityAlias | (string & {}) | undefined;
  size?: Size | undefined;
  /** Fixed width (upstream's `ss-fw`): every icon takes the same width, centred. */
  fixed?: boolean | undefined;
  /** Paints the symbol with its rarity's gradient (common's without a rarity). */
  gradient?: boolean | undefined;
  /** The foil colour; implies `gradient`, as in v1. Wins over `rarity`. */
  foil?: boolean | undefined;
  /** The accessible name. Without one (or with an empty string) the icon is decorative and hidden from assistive technology. A number a template passes is used as its digits. */
  title?: string | undefined;
  /** Extra classes, appended. */
  class?: string | undefined;
}

/** Sprite mode: the icon is a `<use>` of the sprite, so no path data ships in JavaScript. */
export interface SpriteProps extends CommonProps {
  /** A set code, in any case. The key is required, but the value may be `undefined` while data loads (`set={card?.set}`). An unknown or missing code does not throw: it draws upstream's fallback glyph (`fallbackSet`), as the font does. */
  set: SetCode | (string & {}) | undefined;
  /** The sprite URL. Defaults to `defaultSprite`. */
  sprite?: string | undefined;
  icon?: undefined;
}

/** Inline mode: the icon's paths are rendered in place from data imported from `@mtgkit/keyrune/icons`. */
export interface InlineProps extends CommonProps {
  icon: IconData;
  set?: undefined;
  sprite?: undefined;
}

/** The props every framework component accepts (plus its own pass-through attributes). */
export type KeyruneProps = SpriteProps | InlineProps;

type PropName = keyof SpriteProps | keyof InlineProps;
const names = [
  "set",
  "icon",
  "sprite",
  "rarity",
  "size",
  "fixed",
  "gradient",
  "foil",
  "title",
  "class"
] as const satisfies readonly PropName[];

/** Every prop key `iconElement` reads, so a framework component can tell its core props from attributes to pass through to the `<svg>`. A compile error here means the list and `KeyruneProps` have drifted apart. */
export const propNames: [Exclude<PropName, (typeof names)[number]>] extends [
  never
]
  ? typeof names
  : never = names;

/** A framework-neutral description of an SVG element: what `renderToString` serialises and what each framework component renders. Attribute names are SVG/DOM names (`class`, `viewBox`, `stop-color`, `aria-hidden`). */
export interface SvgElement {
  readonly tag:
    | "svg"
    | "title"
    | "defs"
    | "linearGradient"
    | "stop"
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

const linearGradient = (name: keyof typeof gradients): SvgElement => {
  const { id, x1, y1, x2, y2, stops } = gradients[name];
  return element(
    "linearGradient",
    { id, x1, y1, x2, y2 },
    stops.map(({ offset, color }) =>
      element("stop", { offset, "stop-color": color })
    )
  );
};

const gradientNames = [...rarities, "foil"] as const;

/**
 * Every gradient `ss-grad` and `ss-foil` paint with, in a zero-size `<svg class="ss-defs">` (keyrune.css takes it out of the layout). Render it once, high in the page and before any icon, when inline gradient icons can sit in hidden content.
 *
 * Each inline gradient icon carries its own copy of the gradient it uses, under a shared id (`ss-grad-rare`), and `url(#ss-grad-rare)` paints with the first element in the document that has that id. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint every later gradient icon with nothing, and Chromium does the same for a collapsed `<details>`. A copy placed before all of them, and never hidden, is the one every icon uses. `serialize(sharedDefs())` gives its markup.
 */
export const sharedDefs = (): SvgElement =>
  element(
    "svg",
    { class: "ss-defs", width: "0", height: "0", "aria-hidden": "true" },
    [element("defs", {}, gradientNames.map(linearGradient))]
  );

/** A title a template may pass: a number is its digits; an empty string or anything else is no title. */
const titleOf = (title: unknown): string | undefined =>
  typeof title === "number" && Number.isFinite(title)
    ? String(title)
    : typeof title === "string" && title !== ""
      ? title
      : undefined;

/**
 * Turns component props into the `<svg>` to render. Pure and deterministic: no ids are generated, so server and client output match.
 *
 * - Sprite mode: `<svg …><use href="{sprite}#ss-{icon}"></use></svg>`, the viewBox from a compact table of codes, so sprite mode carries no set names.
 * - Inline mode: one `<path>` per layer with its role's paint. With `gradient` or `foil`, the icon carries the one gradient it uses in `<defs>` (id `ss-grad-{rarity}`), and the sprite has its own. Copies share the id, so see `sharedDefs` when such icons can be hidden.
 * - `title` gives `role="img"`, `aria-label` and a `<title>` (the tooltip); without it the icon is `aria-hidden`.
 */
export const iconElement = (props: KeyruneProps): SvgElement => {
  const { size, fixed, gradient, foil } = props;
  const title = titleOf(props.title);
  const rarity = resolveRarity(props.rarity);
  let code: string | undefined;
  let viewBox: string;
  let content: SvgElement[];
  if (props.icon) {
    ({ code, viewBox } = props.icon);
    content = props.icon.layers.map(({ role, d }) =>
      element("path", { ...paints[role], d })
    );
  } else {
    const key = normalise(props.set);
    const known = key !== undefined && Object.hasOwn(drawings, key);
    const drawn = drawings[known ? key : fallbackSet]!;
    // An alias names the icon that draws it; an icon's own entry is its width.
    const icon = typeof drawn === "string" ? drawn : known ? key : fallbackSet;
    code = known ? key : undefined;
    viewBox = `0 0 ${drawings[icon]!} 1024`;
    content = [
      element("use", { href: `${props.sprite ?? defaultSprite}#ss-${icon}` })
    ];
  }
  const graded = gradient === true || foil === true;
  const classes = [
    "ss",
    code && `ss-${code}`,
    size && (sizes as readonly string[]).includes(size) && `ss-${size}`,
    fixed && "ss-fw",
    rarity && `ss-${rarity}`,
    graded && "ss-grad",
    foil && "ss-foil",
    props.class
  ];
  return element(
    "svg",
    {
      class: classes.filter(Boolean).join(" "),
      viewBox,
      height: "1em",
      ...(title
        ? { role: "img", "aria-label": title }
        : { "aria-hidden": "true" })
    },
    [
      ...(title ? [element("title", {}, [title])] : []),
      ...(graded && props.icon
        ? [
            element("defs", {}, [
              linearGradient(foil ? "foil" : (rarity ?? "common"))
            ])
          ]
        : []),
      ...content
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
export const renderToString = (props: KeyruneProps): string =>
  serialize(iconElement(props));
