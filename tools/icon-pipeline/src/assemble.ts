import type { Glyph, Icon } from "./types";

export interface IconSpec {
  code: string;
  name: string;
  aliases?: readonly string[];
  /** The glyph whose advance box is the icon's box (the one upstream lays out). */
  base: Glyph;
  /** Bottom to top. Every glyph shares the base's coordinate system: layers stack at the origin, as upstream's pseudo-elements do. */
  layers: ReadonlyArray<{ role: string; glyph: Glyph }>;
}

/**
 * Assembles glyphs into one icon. The viewBox is the base glyph's advance box, so an icon is exactly as wide and as tall as upstream lays the glyph out. A drawing that overhangs its advance box (a few glyphs do, by up to 2% of the em) shows in inline and sprite mode, where the stylesheet makes the `<svg>` overflow visible, and is clipped in images.
 */
export const assembleIcon = ({
  code,
  name,
  aliases = [],
  base,
  layers
}: IconSpec): Icon => {
  if (layers.length === 0) {
    throw new Error(`${code}: an icon needs at least one layer`);
  }
  return {
    code,
    name,
    aliases,
    viewBox: [
      0,
      0,
      Math.round(base.width * 100) / 100,
      Math.round(base.height * 100) / 100
    ],
    layers: layers.map(({ role, glyph }) => {
      if (glyph.height !== base.height) {
        throw new Error(
          `${code}: layer ${glyph.source} is ${glyph.height} tall, the base is ${base.height}`
        );
      }
      // Concatenating path data is only safe when each part starts with an absolute moveto.
      for (const path of glyph.paths) {
        if (!path.startsWith("M")) {
          throw new Error(`${glyph.source}: path data does not start with "M"`);
        }
      }
      return { role, d: glyph.paths.join("") };
    })
  };
};
