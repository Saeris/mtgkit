/** A drawing read from an upstream source, in the source's own coordinates: a `width` × `height` box whose origin is the top left. */
export interface Glyph {
  /** Where the glyph came from, for error messages (a file path or `font#e600`). */
  source: string;
  /** The advance box: the width the upstream font gives the glyph, and the em height (32 for IcoMoon exports). */
  width: number;
  height: number;
  /** One optimised path per source `<path>`, merged where SVGO can merge them. */
  paths: readonly string[];
}

/**
 * One painted layer of an icon. `role` names how it is painted: the family maps each role to the presentation attributes of its paths (see {@link Paint}), so the data carries no colours.
 */
export interface Layer {
  role: string;
  /** Path data in the icon's viewBox coordinates. */
  d: string;
}

/** An icon assembled from one or more glyphs, ready to emit. */
export interface Icon {
  /** The canonical code: the sprite symbol id, the per-icon file name and the class suffix. */
  code: string;
  name: string;
  /** Other codes drawn by this icon. */
  aliases: readonly string[];
  /** `[x, y, width, height]`. */
  viewBox: readonly [number, number, number, number];
  /** Bottom to top. */
  layers: readonly Layer[];
}

/** The presentation attributes a role puts on each of its paths, e.g. `{ fill: "env(--ss-fill, var(--ss-fill, currentColor))" }`. */
export type Paint = Readonly<Record<string, string>>;

/** What an icon family tells the emitters. */
export interface Family {
  /** The class and identifier prefix, e.g. `ss` (Keyrune) or `ms` (Mana). */
  prefix: string;
  /** The paint of every role used by the icons. Emitting an icon with a role missing here throws. */
  paints: Readonly<Record<string, Paint>>;
  /** Attributes for the root of every standalone image (sprite root, per-icon file), such as stroke geometry the paints rely on. */
  rootAttributes?: Readonly<Record<string, string>>;
  /** Paint servers (gradients) as SVG markup for the sprite's `<defs>`. Paints inside `<use>` resolve `url(#id)` against the sprite, so `--ss-fill: url(#id)` set on the page reaches them there. */
  defs?: string;
  /** A comment placed at the top of every emitted image and module: the upstream licence notice. */
  notice: string;
}
