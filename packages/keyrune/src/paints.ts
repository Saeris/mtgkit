/**
 * How each layer role is painted. The generator writes these attributes into the sprite and the per-icon files, and inline rendering puts them on each `<path>`, so every mode paints the same way.
 *
 * Every paint reads `env(--ss-x, var(--ss-x, fallback))`: a linked parameter on an `<img>` or CSS image sets `env()`, an inherited custom property sets `var()` in the sprite (`<use>`) and inline modes, and with neither the fallback applies. The fallbacks draw the plain symbol in `currentColor` and hide every optional layer, which is what an icon shows with no stylesheet and inside an image.
 *
 * The roles mirror upstream's pseudo-elements: the symbol (`::before`), its optional border (`-webkit-text-stroke` on `::before`, or a border glyph on `::after` / `::marker`) and the inner layer of duo symbols (`::after`). `.ss-duo` and `.ss-border` in `keyrune.css` switch the optional layers on by setting the custom properties below.
 */
// Plain string building here, because this module ships at runtime and the pipeline is build-time only.
const param = (name: `--ss-${string}`, fallback: string): string =>
  `env(${name}, var(${name}, ${fallback}))`;

const fill = param("--ss-fill", "currentColor");
const stroke = param("--ss-stroke", "none");

export const paints = {
  /** The symbol, in the rarity colour, outlined by `--ss-stroke` when `.ss-border` is on. */
  symbol: { fill, stroke },
  /** The symbol of a set with a dedicated border glyph, which is never stroked. */
  "symbol-flat": { fill },
  /** A symbol glyph `.ss-border` swaps out (`--ss-unbordered: none`). */
  "symbol-unbordered": { fill: param("--ss-unbordered", fill) },
  /** The symbol glyph `.ss-border` swaps in. */
  "symbol-bordered": { fill: param("--ss-bordered", "none") },
  /** A symbol glyph `.ss-duo` swaps out. */
  "symbol-unduo": {
    fill: param("--ss-unduo", fill),
    stroke: param("--ss-unduo", stroke)
  },
  "symbol-unduo-flat": { fill: param("--ss-unduo", fill) },
  /** The symbol glyph `.ss-duo` swaps in. */
  "symbol-duo": {
    fill: param("--ss-duo", "none"),
    stroke: param("--ss-duo-stroke", "none")
  },
  "symbol-duo-flat": { fill: param("--ss-duo", "none") },
  /** A dedicated border glyph drawn over the symbol (upstream's `::after`): white, black from uncommon up. */
  border: { fill: param("--ss-border", "none") },
  /** A dedicated border glyph drawn under the symbol (upstream's `::marker`): always black. */
  outline: { fill: param("--ss-outline", "none") },
  /** The inner layer of a duo symbol: black, white for common. */
  inner: { fill: param("--ss-inner", "none") },
  /** The inner layer of a duo symbol that upstream always draws white. */
  highlight: { fill: param("--ss-highlight", "none") }
} as const satisfies Record<string, Readonly<Record<string, string>>>;

export type LayerRole = keyof typeof paints;
