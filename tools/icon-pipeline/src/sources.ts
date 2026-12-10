import { readFileSync } from "node:fs";
import { optimizePaths, pathBounds } from "./path";
import type { Glyph } from "./types";

const attribute = (element: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(element)?.[1];

type Bounds = readonly [number, number, number, number];

const union = (paths: readonly string[]): Bounds =>
  paths
    .map(pathBounds)
    .reduce((a, b) => [
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.max(a[2], b[2]),
      Math.max(a[3], b[3])
    ]);

/** Optimisation must not move a drawing's edges by more than 0.2% of the em: SVGO has dropped whole subpaths before (a full circle turned into an empty arc). Bounds that are not finite numbers fail too, since every comparison with NaN is false and would pass anything. */
export const assertBounds = (
  source: string,
  expected: Bounds,
  paths: readonly string[],
  em: number
): void => {
  const actual = union(paths);
  if (![...expected, ...actual].every(Number.isFinite)) {
    throw new Error(
      `${source}: cannot measure the drawing's bounds (${expected.join(" ")} before optimisation, ${actual.join(" ")} after)`
    );
  }
  if (
    expected.some(
      (value, index) => Math.abs(value - actual[index]!) > em * 0.002
    )
  ) {
    throw new Error(
      `${source}: optimisation moved the drawing's bounds from ${expected.join(" ")} to ${actual.join(" ")}`
    );
  }
};

/** Reads one IcoMoon SVG export (`<svg viewBox="0 0 W H"><path fill="#444" d="…"/></svg>`), keeping `precision` decimal places. */
export const readSvgFile = (file: string, precision = 2): Glyph => {
  const svg = readFileSync(file, "utf8");
  const viewBox = attribute(/<svg\b[^>]*>/.exec(svg)?.[0] ?? "", "viewBox")
    ?.split(/[\s,]+/)
    .map(Number);
  if (viewBox?.length !== 4 || viewBox[0] !== 0 || viewBox[1] !== 0) {
    throw new Error(
      `${file}: expected a viewBox at the origin, found ${String(viewBox)}`
    );
  }
  const paths = optimizePaths(svg, file, precision);
  assertBounds(
    file,
    union(
      [...svg.matchAll(/<path\b[^>]*\sd="(?<d>[^"]*)"/g)].map(
        ({ groups }) => groups!.d!
      )
    ),
    paths,
    viewBox[3]!
  );
  return { source: file, width: viewBox[2]!, height: viewBox[3]!, paths };
};

/** A glyph of an SVG font, with every name IcoMoon gave it (`glyph-name="nms, nem"`). */
export interface FontGlyph {
  names: readonly string[];
  glyph: Glyph;
}

/**
 * Reads an SVG font (as IcoMoon writes them alongside the binary fonts) into glyphs keyed by lower-case hex code point (`e600`). Each glyph is flipped into SVG coordinates with the em `emHeight` tall and its top at 0, and rounded to `precision` decimal places. The defaults match IcoMoon's SVG exports (a 32-unit em); `{ emHeight: 1024, precision: 0 }` keeps the integer grid the binary fonts use, in about two thirds of the bytes.
 */
export const readSvgFont = (
  file: string,
  {
    emHeight = 32,
    precision = 2
  }: { emHeight?: number; precision?: number } = {}
): Map<string, FontGlyph> => {
  const font = readFileSync(file, "utf8");
  const fontElement = /<font\b[^>]*>/.exec(font)?.[0] ?? "";
  const face = /<font-face\b[^>]*>/.exec(font)?.[0] ?? "";
  const unitsPerEm = Number(attribute(face, "units-per-em"));
  const ascent = Number(attribute(face, "ascent"));
  const defaultAdvance = Number(
    attribute(fontElement, "horiz-adv-x") ?? unitsPerEm
  );
  if (!unitsPerEm || Number.isNaN(ascent)) {
    throw new Error(`${file}: missing font-face metrics`);
  }
  const scale = emHeight / unitsPerEm;
  const glyphs = new Map<string, FontGlyph>();
  for (const [element] of font.matchAll(/<glyph\b[^>]*>/g)) {
    const names = attribute(element, "glyph-name");
    const unicode = attribute(element, "unicode");
    const d = attribute(element, "d");
    // The space glyph and other unnamed glyphs carry no icon.
    if (!names || !unicode || !d) continue;
    // `Array.from` splits by code point, so a character outside the Basic Multilingual Plane counts as one.
    const characters = Array.from(
      unicode.replaceAll(/&#x(?<hex>[0-9a-f]+);/gi, (_, hex: string) =>
        String.fromCodePoint(Number.parseInt(hex, 16))
      )
    );
    // Several characters are a ligature (IcoMoon's typed `{w}`), another way to reach a glyph the font also maps to a code point.
    if (characters.length !== 1) continue;
    const codepoint = characters[0]!.codePointAt(0)!.toString(16);
    const source = `${file}#${codepoint}`;
    const transform = `matrix(${scale} 0 0 ${-scale} 0 ${ascent * scale})`;
    const paths = optimizePaths(
      `<svg xmlns="http://www.w3.org/2000/svg"><path transform="${transform}" d="${d}"/></svg>`,
      source,
      precision
    );
    const [x0, y0, x1, y1] = pathBounds(d);
    assertBounds(
      source,
      [x0 * scale, (ascent - y1) * scale, x1 * scale, (ascent - y0) * scale],
      paths,
      emHeight
    );
    const width =
      Number(attribute(element, "horiz-adv-x") ?? defaultAdvance) * scale;
    glyphs.set(codepoint, {
      names: names.split(/\s*,\s*/),
      glyph: { source, width, height: emHeight, paths }
    });
  }
  return glyphs;
};
