/**
 * How each role is painted. The generator writes these attributes into the sprite and the per-icon files, and inline rendering puts them on each `<path>`, so every mode paints the same way.
 *
 * Every paint reads `env(--ms-x, var(--ms-x, fallback))`: a linked parameter on an `<img>` or CSS image sets `env()`, an inherited custom property sets `var()` in the sprite (`<use>`) and inline modes, and with neither the fallback applies.
 *
 * Layer roles mirror upstream's pseudo-elements: the symbol (`::before`), the duo layers `.ms-duo` switches on, and the overlay some symbols always draw (`::after`). The symbol sets no stroke, so a stroke set around it (the snow cost's halo, `ms-loyalty-outline`) reaches it through `<use>` too. The other roles paint what `iconElement` draws around a symbol: the cost circle, its split halves, its shadow and loyalty numbers.
 */
// Plain string building here, because this module ships at runtime and the pipeline is build-time only.
const param = (name: `--ms-${string}`, fallback: string): string =>
  `env(${name}, var(${name}, ${fallback}))`;

const fill = param("--ms-fill", "currentColor");

export const paints = {
  /** The symbol, in the text colour. */
  symbol: { fill },
  /** A symbol glyph `.ms-duo` swaps out (`--ms-unduo: none`). */
  "symbol-unduo": { fill: param("--ms-unduo", fill) },
  /** The symbol glyph `.ms-duo` swaps in. */
  "symbol-duo": { fill: param("--ms-duo", "none") },
  /** The inner layer of a duo symbol: black, coloured by `ms-duo-color`. */
  inner: { fill: param("--ms-inner", "none") },
  /** A second glyph drawn over the symbol at a quarter strength (the level symbol's arrow). */
  overlay: { fill: param("--ms-overlay", "rgba(0, 0, 0, 0.25)") },
  /** The cost circle; `ms-cost` with a colour class sets the colour. */
  cost: { fill: param("--ms-cost", "#beb9b2") },
  /** The top left half of a split (hybrid) cost. */
  "split-top": { fill: param("--ms-split-top", "#d0c6bb") },
  /** The bottom right half of a split (hybrid) cost. */
  "split-bottom": { fill: param("--ms-split-bottom", "#bcdaf7") },
  /** The drop shadow under a cost. */
  shadow: { fill: param("--ms-shadow", "#111") },
  /** A loyalty number. Unstroked, as \`ms-loyalty-outline\` strokes only the symbol. */
  number: { fill: param("--ms-number", "#fff"), stroke: "none" }
} as const satisfies Record<string, Readonly<Record<string, string>>>;

export type Role = keyof typeof paints;

/** The roles an icon's layers use. */
export type LayerRole =
  | "symbol"
  | "symbol-unduo"
  | "symbol-duo"
  | "inner"
  | "overlay";
