// Writes the README header artwork, docs/public/logo-light.svg and logo-dark.svg: the Legends set symbol from the Keyrune core beside the wordmark, set in Beleren Bold and converted to outlines so the files need no font. Run `vp run logo` after changing the wordmark or the font.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathBounds } from "@mtgkit/icon-pipeline";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { create } from "fontkit";

/** The project name as the artwork spells it. */
const wordmark = "MTGKit";

/** Ink per colour scheme: the original header's slate blue reads on GitHub's white page, its off-white on the dark one. */
const schemes = { light: "#284558", dark: "#e8ebef" };

const root = join(import.meta.dirname, "..");
const font = create(
  readFileSync(join(root, "packages/beleren/fonts/Beleren2016-Bold.ttf"))
);
if ("fonts" in font) {
  throw new Error("Expected a single font, not a collection");
}

// Everything is drawn in the font's units (1000 to the em) with the baseline at y = 0; the viewBox frames it.
const symbolHeight = 1.25 * font.capHeight;
const gap = 0.25 * font.unitsPerEm;
const padding = 0.08 * font.unitsPerEm;
/** Pixels per font unit at the files' intrinsic size: a 64px em. */
const pixelsPerUnit = 0.064;

// The symbol, scaled to a little over the cap height and centred on it, as in the original banner. `pathBounds` is the pipeline's exact measure, curves included, so any set symbol can stand in for Legends.
const [symbol] = ssLeg.layers;
const [minX, minY, maxX, maxY] = pathBounds(symbol!.d);
const scale = symbolHeight / (maxY - minY);
const symbolTop = -font.capHeight / 2 - symbolHeight / 2;
const round = (value: number): number => Math.round(value * 1000) / 1000;
const symbolTransform = `translate(${round(-minX * scale)} ${round(symbolTop - minY * scale)}) scale(${round(scale)})`;
const symbolRight = (maxX - minX) * scale;

// The wordmark, shaped with the font's kerning, flipped from the font's y-up to SVG's y-down.
const run = font.layout(wordmark);
let pen = Math.round(symbolRight + gap - (run.glyphs[0]?.bbox.minX ?? 0));
let [textTop, textBottom, textRight] = [0, 0, 0];
const outlines = run.glyphs.map((glyph, i) => {
  const position = run.positions[i]!;
  const x = pen + position.xOffset;
  pen += position.xAdvance;
  textTop = Math.min(textTop, -glyph.bbox.maxY);
  textBottom = Math.max(textBottom, -glyph.bbox.minY);
  textRight = Math.max(textRight, x + glyph.bbox.maxX);
  return glyph.path.scale(1, -1).translate(x, -position.yOffset).toSVG();
});

const top = Math.min(symbolTop, textTop) - padding;
const width = Math.round(textRight + 2 * padding);
const height = Math.round(
  Math.max(textBottom, symbolTop + symbolHeight) + padding - top
);
const viewBox = `${-padding} ${Math.round(top)} ${width} ${height}`;

for (const [name, ink] of Object.entries(schemes)) {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${Math.round(width * pixelsPerUnit)}" height="${Math.round(height * pixelsPerUnit)}" fill="${ink}" role="img" aria-label="${wordmark}">`,
    `  <title>${wordmark}</title>`,
    `  <path transform="${symbolTransform}" d="${symbol!.d}"/>`,
    `  <path d="${outlines.join("")}"/>`,
    "</svg>",
    ""
  ].join("\n");
  writeFileSync(join(root, `docs/public/logo-${name}.svg`), svg);
}
