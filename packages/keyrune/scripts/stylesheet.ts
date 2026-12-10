// keyrune.css: upstream's classes (sizes, fixed width, rarities, gradients, foil, duo, border) re-expressed for SVG. Sprite and inline icons are `<svg class="ss …">` and take their colours through inherited custom properties read by the paints in paints.ts; CSS image icons are any other element (`<i class="ss ss-leg">`) masked by icons.css.
import type { Gradient, Rarities, rarityNames } from "./upstream";

export interface ColourException {
  code: string;
  rarity: (typeof rarityNames)[number] | "foil" | undefined;
  property: "inner" | "highlight" | "border" | "outline" | "stroke";
  colour: string;
}

const rarityClasses = [
  "common",
  "uncommon",
  "rare",
  "mythic",
  "timeshifted",
  "foil"
].map((name) => `.ss-${name}`);

const cssGradient = ({ angle, stops }: Gradient): string =>
  `linear-gradient(${angle}deg, ${stops.map(([offset, color]) => `${color} ${Math.round(offset * 100)}%`).join(", ")})`;

/** The cascade layer every rule of the package's stylesheets sits in, so that any unlayered rule of the page wins over them. Mana's stylesheets use the same one. */
const layer = "mtgkit";

/** A shipped stylesheet: the licence notice, then its rules, unchanged in order, in one `@layer` block. */
export const layered = (notice: string, rules: string): string =>
  `/* ${notice} */\n\n@layer ${layer} {\n${rules.trim().replaceAll(/^(?=.)/gm, "  ")}\n}\n`;

/** A rarity's colour, read through its theme token with upstream's colour as the fallback: the package never declares the token. */
const rarityColour = (name: string, colour: string): string =>
  `var(--ss-rarity-${name}, ${colour})`;

/** The custom properties the paints read, each of which `link-parameters` forwards to an image. */
const parameters = [
  "fill",
  "stroke",
  "border",
  "outline",
  "inner",
  "highlight",
  "unbordered",
  "bordered",
  "unduo",
  "duo",
  "duo-stroke"
];

export const stylesheet = ({
  notice,
  rarities,
  gradients,
  exceptions
}: {
  notice: string;
  rarities: Rarities;
  gradients: Record<string, { id: string }>;
  exceptions: readonly ColourException[];
}): string => {
  const rarityRules = Object.entries(rarities).flatMap(
    ([name, { color, gradient }]) => {
      const grad = name === "common" ? ".ss-grad" : `.ss-grad.ss-${name}`;
      return [
        `.ss-${name} { color: ${rarityColour(name, color)}; }`,
        `${grad} { --ss-fill: url(#${gradients[name]!.id}); }`,
        `.ss${grad}:not(svg) { background: ${cssGradient(gradient)}; }`
      ];
    }
  );
  const exceptionRules = exceptions.map(
    ({ code, rarity, property, colour }) => {
      const mode =
        property === "inner" || property === "highlight"
          ? ".ss-duo"
          : ".ss-border";
      const scope = rarity
        ? `.ss-${rarity}`
        : `:not(${rarityClasses.join(", ")})`;
      return `${mode}.ss-${code}${scope} { --ss-${property}: ${colour}; }`;
    }
  );
  return layered(
    notice,
    `/* Every icon: an inline box, middle aligned like a glyph of upstream's font. */
.ss {
  display: inline-block;
  vertical-align: middle;
}

/* Sprite and inline icons draw themselves: iconElement sets height="1em" and the viewBox gives the width. Nothing here sets their height or width, because author CSS beats an SVG's attributes and would defeat a caller's own height or width. The stroke geometry is upstream's 0.1em -webkit-text-stroke on the 1024-unit em, painted under the fill. */
svg.ss:not([width]) {
  width: auto;
}
svg.ss {
  overflow: visible;
  stroke-width: 102.4px;
  stroke-linejoin: round;
  paint-order: stroke;
}

/* sharedDefs(): the page's one copy of the gradients, out of the layout but not display: none, which would stop it painting in Chromium. */
svg.ss-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}

/* CSS image icons: one em tall, like a glyph. icons.css sets the aspect ratio (--ss-w) and the image. Today the image is a mask over the text colour (or a gradient); the image itself is also the background, kept at zero size until linked parameters can colour it (see the end of this file). */
:where(.ss:not(svg)) {
  height: 1em;
  width: calc(var(--ss-w, 1) * 1em);
  background-color: currentColor;
  background-position: center;
  background-repeat: no-repeat;
  background-size: 0 0;
  mask-position: center;
  mask-repeat: no-repeat;
  mask-size: contain;
}

.ss-2x { font-size: 2em; }
.ss-3x { font-size: 3em; }
.ss-4x { font-size: 4em; }
.ss-5x { font-size: 5em; }
.ss-6x { font-size: 6em; }

/* Fixed width, unless the caller gave the <svg> a width of its own. */
.ss.ss-fw:not([width]) { width: calc(18em / 14); }

/* Duo symbols (upstream duo.less): the symbol turns white unless a rarity colours it, and the inner layer shows, black (white for common). Must precede the rarity colours. */
.ss-duo {
  color: #fff;
  --ss-unduo: none;
  --ss-duo: var(--ss-fill, currentColor);
  --ss-duo-stroke: var(--ss-stroke, none);
  --ss-inner: #000;
  --ss-highlight: #fff;
}
.ss-duo.ss-common { --ss-inner: #fff; }

/* Borders (upstream border.less): a black outline (white for common), or a dedicated border glyph, white over the symbol unless uncommon or above, black under it. */
.ss-border {
  --ss-stroke: #000;
  --ss-border: #fff;
  --ss-outline: #000;
  --ss-unbordered: none;
  --ss-bordered: var(--ss-fill, currentColor);
}
.ss-border.ss-common { --ss-stroke: #fff; }
.ss-border:is(.ss-uncommon, .ss-rare, .ss-mythic, .ss-timeshifted, .ss-foil) { --ss-border: #000; }

/* Rarities (upstream rarities.less), each colour read through a theme token (--ss-rarity-rare, …) that this file never sets. \`.ss-grad\` paints the symbol with the rarity's gradient: a paint server in the sprite, or in the inline icon's own <defs>. Foil comes last and wins over a rarity, as upstream. */
${rarityRules.join("\n")}
${exceptionRules.length > 0 ? `\n/* Per-set colours that differ from the defaults above, from upstream's stylesheet. */\n${exceptionRules.join("\n")}\n` : ""}
/* Linked parameters (only in Firefox Nightly and Safari Technology Preview behind flags as of 2026): a CSS image icon with a duo or border layer paints its image as the background and passes each layer's colour into it. Untested in a browser that supports it; inert elsewhere. Gradients keep the mask. */
@supports (link-parameters: param(--ss-fill, red)) {
  .ss-duo:not(svg) {
    --ss-color: #fff;
    --ss-duo: var(--ss-color);
  }
${Object.entries(rarities)
  .map(
    ([name, { color }]) =>
      `  .ss-${name}:not(svg) { --ss-color: ${rarityColour(name, color)}; }`
  )
  .join("\n")}
  .ss-border:not(svg) { --ss-bordered: var(--ss-color, CanvasText); }
  .ss:is(.ss-duo, .ss-border):not(svg, .ss-grad) {
    mask-image: none;
    background-color: transparent;
    background-size: contain;
    link-parameters: ${parameters
      .map((name) => {
        const fallback = ["fill", "unbordered", "unduo"].includes(name)
          ? "var(--ss-color, CanvasText)"
          : "none";
        return name === "fill"
          ? `param(--ss-fill, ${fallback})`
          : `param(--ss-${name}, var(--ss-${name}, ${fallback}))`;
      })
      .join(", ")};
  }
}
`
  );
};
