// Replays how upstream's stylesheet lays out one `<i class="ms …">` element and its `::before` / `::after` glyphs, so the SVG can put each glyph where the font puts it. Lengths are in ems of the element's own font size (upstream sizes the element with `font-size`, and so does mana.css for the `<svg>`).
import {
  cascade,
  codepoint,
  em,
  type Pseudo,
  type readRules
} from "./upstream";

type Rules = ReturnType<typeof readRules>;

/** One glyph as drawn: its em box's top left corner and its size, in element ems. */
export interface Placed {
  pseudo: Pseudo;
  codepoint: string;
  x: number;
  y: number;
  size: number;
  /** Whether the glyph is positioned absolutely (an overlay), rather than flowing after the one before it. */
  absolute: boolean;
  /** `color` set on the pseudo-element itself, if any. */
  color: string | undefined;
  /** `-webkit-text-stroke` set on the pseudo-element, if any. */
  stroke: string | undefined;
}

export interface Layout {
  /** The element's box. */
  width: number;
  height: number;
  glyphs: Placed[];
}

const scaleOf = (transform: string | undefined): number => {
  if (!transform || transform === "none") {
    return 1;
  }
  // `scale(1.2)` or `scale( 1.2, 1.2 )`, optionally followed by small `rem` nudges that do not scale with the icon (at most half a pixel); those are dropped.
  const match =
    /^scale\(\s*(?<scale>[\d.]+)(?:\s*,\s*\k<scale>)?\s*\)(?:\s*translate[XY]\(-?[\d.]+rem\))*$/.exec(
      transform
    );
  if (!match) {
    throw new Error(`Unsupported transform "${transform}"`);
  }
  return Number(match.groups!.scale);
};

/**
 * Layout properties `layout` does not read, with every value they may have on the element or its glyphs: none, today. A value here would move or resize a glyph unseen, so `layout` fails on one instead (an upstream release that starts using `right`, say, must be modelled first). The vendor-prefixed transforms upstream writes beside `transform` must say the same as it.
 */
const unread = [
  "right",
  "bottom",
  "inset",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "padding",
  "padding-top",
  "padding-right",
  "translate",
  "scale",
  "rotate",
  "letter-spacing",
  "vertical-align"
] as const;

/**
 * Lays out the element with `classes`. `advance` gives a glyph's advance width in ems, `ascent` is the font's ascent in ems (where the baseline sits in a glyph's em box).
 *
 * Inline glyphs share one line: each sits on the line's baseline, which half-leading puts `(line-height - 1) / 2 + ascent` below the top, and the line is aligned by `text-align`. Absolutely positioned glyphs sit at their `top` / `left`, or where they would have flowed, and are centred in their own line height. `transform: scale()` scales about the centre of the glyph's box, as CSS does.
 */
export const layout = (
  rules: Rules,
  classes: ReadonlySet<string>,
  advance: (codepoint: string) => number,
  ascent: number
): Layout => {
  const get = (
    pseudo: Pseudo | undefined,
    property: string
  ): string | undefined => cascade(rules, classes, pseudo, property);
  const length = (
    pseudo: Pseudo | undefined,
    property: string
  ): number | undefined => {
    const value = get(pseudo, property);
    const parsed = em(value);
    if (
      value !== undefined &&
      parsed === undefined &&
      !/^(?:auto|inherit|100%)$/.test(value)
    ) {
      throw new Error(
        `.${[...classes].join(".")}${pseudo ? `::${pseudo}` : ""}: unsupported ${property} "${value}"`
      );
    }
    return parsed;
  };
  for (const pseudo of [undefined, "before", "after"] as const) {
    for (const property of unread) {
      const value = get(pseudo, property);
      // `.ms` sets `vertical-align: middle` on the element itself, which places the whole icon in its line, as mana.css does too.
      if (
        value !== undefined &&
        !(pseudo === undefined && property === "vertical-align")
      ) {
        throw new Error(
          `.${[...classes].join(".")}${pseudo ? `::${pseudo}` : ""}: ${property} "${value}" is not modelled`
        );
      }
    }
    for (const prefixed of ["-webkit-transform", "-moz-transform"]) {
      const value = get(pseudo, prefixed);
      if (value !== undefined && value !== get(pseudo, "transform")) {
        throw new Error(
          `.${[...classes].join(".")}${pseudo ? `::${pseudo}` : ""}: ${prefixed} "${value}" differs from transform`
        );
      }
    }
  }
  const lineHeight = length(undefined, "line-height") ?? 1;
  const baseline = (lineHeight - 1) / 2 + ascent;
  const glyphs: Placed[] = [];
  // Glyphs placed in the line (inline ones, and absolute ones at their static position) move with `text-align`.
  const inLine = new Set<Placed>();
  let pen = 0;
  for (const pseudo of ["before", "after"] as const) {
    const cp = codepoint(get(pseudo, "content"));
    if (!cp) continue;
    const size = length(pseudo, "font-size") ?? 1;
    const ownLineHeight = length(pseudo, "line-height");
    const line =
      ownLineHeight === undefined ? lineHeight : ownLineHeight * size;
    const absolute = get(pseudo, "position") === "absolute";
    const width = advance(cp) * size;
    const margin = (length(pseudo, "margin-left") ?? 0) * size;
    const paddingLeft = (length(pseudo, "padding-left") ?? 0) * size;
    const paddingBottom = (length(pseudo, "padding-bottom") ?? 0) * size;
    let x: number;
    let y: number;
    if (absolute) {
      const left = length(pseudo, "left");
      const top = length(pseudo, "top");
      x = (left === undefined ? pen : left * size) + margin;
      y = (top === undefined ? 0 : top * size) + (line - size) / 2;
    } else {
      x = pen + margin + paddingLeft;
      y = baseline - ascent * size + (length(pseudo, "top") ?? 0) * size;
      pen = x + width;
    }
    const transform = get(pseudo, "transform");
    if (transform && !absolute && get(pseudo, "display") !== "inline-block") {
      throw new Error(
        `.${[...classes].join(".")}::${pseudo}: a transform on an inline box has no effect`
      );
    }
    const scale = scaleOf(transform);
    // The transformed box: the glyph's line box plus padding (inline-block), or the glyph's own line box (absolute).
    const boxLeft = x - paddingLeft;
    const boxTop = y - (line - size) / 2;
    const cx = boxLeft + (paddingLeft + width) / 2;
    const cy = boxTop + (line + paddingBottom) / 2;
    const placed: Placed = {
      pseudo,
      codepoint: cp,
      x: cx + (x - cx) * scale,
      y: cy + (y - cy) * scale,
      size: size * scale,
      absolute,
      color: get(pseudo, "color"),
      stroke: get(pseudo, "-webkit-text-stroke")
    };
    glyphs.push(placed);
    if (!absolute || length(pseudo, "left") === undefined) inLine.add(placed);
  }
  const content = pen;
  const width = length(undefined, "width") ?? content;
  if (get(undefined, "text-align") === "center") {
    const shift = (width - content) / 2;
    for (const glyph of inLine) glyph.x += shift;
  }
  return { width, height: length(undefined, "height") ?? lineHeight, glyphs };
};
