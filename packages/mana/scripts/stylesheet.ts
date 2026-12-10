// mana.css and icons.css: upstream's classes re-expressed for SVG. Sprite and inline icons are `<svg class="ms …">`: `iconElement` draws the cost circle, halves, shadow and loyalty number itself, and the stylesheet only sets sizes and colours, through the custom properties the paints in paints.ts read. CSS image icons are any other element (`<i class="ms ms-w ms-cost">`): the element is upstream's box (circle, shadow, half) and `::before` / `::after` draw the glyphs as masks of the sprite's views, set by icons.css.
import { viewId } from "@mtgkit/icon-pipeline";
import { cascade, em, type Block, type readRules } from "./upstream";

type Rules = ReturnType<typeof readRules>;

interface Part {
  icon?: string;
  x: number;
  y: number;
  scale: number;
  attributes?: Readonly<Record<string, string>>;
}

export interface StyledSymbol {
  code: string;
  icon: string;
  viewBox: string;
  width?: number;
  cost?: {
    width: number;
    height: number;
    split?: boolean;
    halfWidth?: number;
    parts: readonly Part[];
  };
  loyalty?: { text: readonly string[] };
}

export interface Boxes {
  cost: {
    width: number;
    height: number;
    y: number;
    radii: readonly number[];
    shadow: ReadonlyArray<{ x: number; y: number }>;
  };
  half: {
    width: number;
    radii: readonly number[];
    shift: number;
    costShift: number;
  };
  fixed: { width: number };
}

/** The cascade layer every rule of the package's stylesheets sits in, so that any unlayered rule of the page wins over them. Keyrune's stylesheets use the same one. */
const layer = "mtgkit";

/** A shipped stylesheet: the licence notice, then its rules, unchanged in order, in one `@layer` block. */
const layered = (notice: string, rules: string): string =>
  `/* ${notice} */\n\n@layer ${layer} {\n${rules.trim().replaceAll(/^(?=.)/gm, "  ")}\n}\n`;

/** Magic's five colours, whose cost circles read a theme token each (`--ms-cost-w`, …), and colourless, which completes upstream's split cost palette (`--ms-mana-c`). */
const colours = ["w", "u", "b", "r", "g"] as const;

/** Font units (1024 to the em) as a CSS length. */
const ems = (units: number): string =>
  `${Math.round((units / 1024) * 1e4) / 1e4}em`;

const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];

/** The classes of an element showing `code` with upstream's modifiers (`cost`, `half`). */
const on = (code: string, ...modifiers: string[]): string[] => [
  "ms",
  `ms-${code}`,
  ...modifiers.map((name) => `ms-${name}`)
];

/** The colour of a `box-shadow` value. */
const shadowColour = (value: string): string | undefined =>
  /#[0-9a-f]+/i.exec(value)?.[0];

const radii = (values: readonly number[]): string => values.map(ems).join(" ");

/** The pseudo-element a CSS image icon writes a loyalty number in. */
const numberClass = (code: string): string => `.ms-${code}:not(svg)::after`;

/** Declarations merged per selector, then rules grouped by their declarations: `.a, .b { … }`. */
const grouped = (
  entries: ReadonlyArray<readonly [selector: string, body: string]>
): string => {
  const bodies = new Map<string, string[]>();
  for (const [selector, body] of entries) {
    bodies.set(selector, [...(bodies.get(selector) ?? []), body]);
  }
  const selectors = new Map<string, string[]>();
  for (const [selector, body] of bodies) {
    const key = body.join(" ");
    selectors.set(key, [...(selectors.get(key) ?? []), selector]);
  }
  return [...selectors]
    .map(([body, list]) => `${list.join(", ")} { ${body} }`)
    .join("\n");
};

export const stylesheet = ({
  notice,
  rules,
  blocks,
  symbols,
  boxes,
  gradients
}: {
  notice: string;
  rules: Rules;
  blocks: readonly Block[];
  symbols: readonly StyledSymbol[];
  boxes: Boxes;
  gradients: Record<"mechanic" | "multicolor", { id: string }>;
}): string => {
  const get = (
    classes: readonly string[],
    property: string,
    pseudo?: "before" | "after"
  ): string | undefined => cascade(rules, new Set(classes), pseudo, property);
  const required = (
    classes: readonly string[],
    property: string,
    pseudo?: "before" | "after"
  ): string => {
    const value = get(classes, property, pseudo);
    if (value === undefined) {
      throw new Error(
        `.${classes.join(".")}${pseudo ? `::${pseudo}` : ""}: no ${property}`
      );
    }
    return value;
  };
  const codes = symbols.map(({ code }) => code);

  // Upstream declares its split cost palette on `.ms`, where an ancestor could not set it. Here each use reads it with upstream's colour as the fallback, and nothing declares it.
  const palette = new Map(
    [...colours, "c"].map((colour) => {
      const name = `--ms-mana-${colour}`;
      return [name, required(["ms"], name)] as const;
    })
  );
  const withPalette = (value: string): string =>
    value.replaceAll(/var\((?<name>--[\w-]+)\)/g, (_, name: string) => {
      const fallback = palette.get(name);
      if (fallback === undefined) {
        throw new Error(`${value}: ${name} is not in upstream's palette`);
      }
      return `var(${name}, ${fallback})`;
    });
  const sizes = ["2x", "3x", "4x", "5x", "6x"].map(
    (size) =>
      `.ms-${size} { font-size: ${required([`ms-${size}`], "font-size")}; }`
  );

  // Cost colours: the circle (`background-color`), the glyphs (`color`), a split cost's halves and the shadow, where a symbol differs from plain `.ms-cost`.
  const costDefault = required(["ms-cost"], "background-color");
  const textDefault = required(["ms-cost"], "color");
  // A symbol whose circle upstream colours as one of the five colours' own (`ms-wp` as `ms-w`) reads that colour's theme token; any other (untap) keeps its colour.
  const colourCosts = new Map(
    colours.map(
      (colour) =>
        [required(on(colour, "cost"), "background-color"), colour] as const
    )
  );
  if (colourCosts.size !== colours.length) {
    throw new Error("Two colours share a cost colour upstream");
  }
  const costColours = grouped(
    codes.flatMap((code) => {
      const background = get(on(code, "cost"), "background-color");
      if (!background || background === costDefault) return [];
      const colour = colourCosts.get(background);
      const value = colour
        ? `var(--ms-cost-${colour}, ${background})`
        : background;
      return [[`.ms-cost.ms-${code}`, `--ms-cost: ${value};`] as const];
    })
  );
  const textColours = grouped(
    codes.flatMap((code) => {
      const colour = get(on(code, "cost"), "color");
      return colour === textDefault
        ? []
        : [[`.ms-cost.ms-${code}`, `color: ${colour};`] as const];
    })
  );
  const split = symbols.filter(({ cost }) => cost?.split);
  const splitColours = grouped(
    split.map(
      ({ code }) =>
        [
          `.ms-cost.ms-${code}`,
          `--ms-split-top: ${withPalette(required(on(code, "cost"), "--ms-split-top"))}; --ms-split-bottom: ${withPalette(required(on(code, "cost"), "--ms-split-bottom"))};`
        ] as const
    )
  );
  const shadowDefault = shadowColour(
    required(["ms-cost", "ms-shadow"], "box-shadow")
  );
  const shadowColours = grouped(
    codes.flatMap((code) => {
      const colour = shadowColour(
        required(on(code, "cost", "shadow"), "box-shadow")
      );
      return colour === shadowDefault
        ? []
        : [
            [
              `.ms-cost.ms-shadow.ms-${code}`,
              `--ms-shadow: ${colour};`
            ] as const
          ];
    })
  );
  const shadow = boxes.cost.shadow
    .map(
      ({ x, y }) => `${ems(x)} ${ems(y)} 0 var(--ms-shadow, ${shadowDefault})`
    )
    .join(", ");

  // Duo symbols: `.ms-duo-color` colours the symbol (`::before`) and the inner layer (`::after`) per symbol.
  const duoBefore = required(["ms-duo-color"], "color", "before");
  const duoAfter = required(["ms-duo"], "color", "after");
  const duoColours = grouped(
    codes.flatMap((code) => {
      const before = get(on(code, "duo", "duo-color"), "color", "before");
      const after = get(on(code, "duo", "duo-color"), "color", "after");
      return [
        ...(before === duoBefore
          ? []
          : [[`.ms-duo-color.ms-${code}`, `color: ${before};`] as const]),
        ...(after === duoAfter
          ? []
          : [[`.ms-duo-color.ms-${code}`, `--ms-inner: ${after};`] as const])
      ];
    })
  );

  // Loyalty symbols: their size and colour, and the number (CSS image mode only; iconElement draws it as a path).
  const loyal = symbols.filter(({ loyalty }) => loyalty);
  const loyaltySizes = grouped(
    loyal.map(
      ({ code }) =>
        [
          `.ms-${code}`,
          `font-size: ${required(on(code), "font-size")}; color: ${required(on(code), "color")};`
        ] as const
    )
  );
  const numberLines = grouped(
    loyal.map(
      ({ code }) =>
        [
          numberClass(code),
          `line-height: ${required([...on(code), "ms-loyalty-1"], "line-height", "after")};`
        ] as const
    )
  );
  const numbers = loyal.flatMap(({ code, loyalty }) =>
    loyalty!.text.flatMap((value, n) =>
      value
        ? [
            `.ms-${code}.ms-loyalty-${n}:not(svg)::after { content: "${value}"; }`
          ]
        : []
    )
  );
  const outlineStroke = /^(?<width>-?[\d.]+em)\s+(?<colour>#[0-9a-f]+)$/i.exec(
    required(["ms-loyalty-outline"], "-webkit-text-stroke", "before")
  )?.groups;
  if (!outlineStroke) {
    throw new Error("Unexpected .ms-loyalty-outline stroke");
  }

  // Colour indicators and double-faced card frames style upstream's box, which an `<svg>` has too: those rules are copied as they are.
  const copied = blocks
    .filter(({ selectors }) =>
      selectors.every(
        ({ classes, pseudo }) =>
          pseudo === undefined &&
          classes.length === 1 &&
          /^ms-(?:ci(?:-[a-z0-9]+)?|dfc)$/.test(classes[0]!)
      )
    )
    .map(({ selectors, declarations }) => {
      const kept = declarations.filter(
        ([property]) => property !== "line-height"
      );
      return `${selectors.map(({ classes }) => `.${classes.join(".")}`).join(", ")} { ${kept.map(([property, value]) => `${property}: ${value};`).join(" ")} }`;
    });

  const mechanic = required(["ms-mechanic"], "background");

  return layered(
    notice,
    `/* Every icon: an inline box, middle aligned like upstream's. */
.ms {
  display: inline-block;
  vertical-align: middle;
}

/* Sprite and inline icons draw themselves: iconElement sets the height, the viewBox the width (an unknown symbol is width="0"). Strokes (a halo, an outline) are painted under the fill. */
svg.ms:not([width]) {
  width: auto;
}
svg.ms {
  overflow: visible;
  paint-order: stroke;
}

/* sharedDefs(): the page's one copy of the gradients, out of the layout but not display: none, which would stop it painting in Chromium. */
svg.ms-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}

/* CSS image icons: icons.css sets the aspect ratio (--ms-w) and the image (--ms-image), drawn by ::before as a mask over the text colour. The element itself is upstream's box, so the cost circle, its shadow and the half cut are plain CSS. */
:where(.ms:not(svg)) {
  position: relative;
  width: calc(var(--ms-w, 0) * 1em);
  height: 1em;
}
:where(.ms:not(svg))::before,
:where(.ms:not(svg))::after {
  position: absolute;
  inset: 0;
  background-color: currentColor;
  mask-image: var(--ms-image, linear-gradient(transparent, transparent));
  mask-position: left center;
  mask-repeat: no-repeat;
  mask-size: contain;
}
:where(.ms:not(svg))::before {
  content: "";
}

/* Costs: the circle and its colour per symbol (--ms-cost, read from a colour's theme token --ms-cost-w, …), the glyph colour, and a split cost's halves (--ms-split-top, --ms-split-bottom, read from the palette tokens --ms-mana-w, …). This file sets none of the tokens. */
.ms-cost {
  font-size: ${required(["ms-cost"], "font-size")};
  color: ${textDefault};
}
.ms-cost:not(svg) {
  width: ${ems(boxes.cost.width)};
  height: ${ems(boxes.cost.height)};
  border-radius: ${radii(boxes.cost.radii)};
  background: var(--ms-cost, ${costDefault});
}
:where(.ms-cost:not(svg))::before {
  inset: auto;
  left: calc((100% - var(--ms-w, 0) * 1em) / 2);
  top: ${ems(boxes.cost.y)};
  width: calc(var(--ms-w, 0) * 1em);
  height: 1em;
}
${costColours}
${textColours}
${splitColours}
${split.map(({ code }) => `.ms-cost.ms-${code}:not(svg)`).join(", ")} {
  background: linear-gradient(135deg, var(--ms-split-top) 50%, var(--ms-split-bottom) 50%);
}

/* Shadow (with a cost). */
.ms-cost.ms-shadow:not(svg) { box-shadow: ${shadow}; }
${shadowColours}

/* Half: the right half of the box. iconElement cuts the drawing itself. */
.ms-half { margin-left: ${ems(boxes.half.width)}; }
.ms-half:not(svg) {
  width: ${ems(boxes.half.width)};
  overflow: hidden;
  border-radius: ${radii(boxes.half.radii)};
}
.ms-half:not(svg)::before, .ms-half:not(svg)::after { translate: ${ems(boxes.half.shift)} 0; }
.ms-half.ms-cost:not(svg)::before, .ms-half.ms-cost:not(svg)::after { translate: ${ems(boxes.half.costShift)} 0; }
:where(.ms-half.ms-cost:not(svg))::before { left: calc((${ems(boxes.cost.width)} - var(--ms-w, 0) * 1em) / 2); }
:where(.ms-half:not(.ms-cost, svg))::before { right: auto; width: calc(var(--ms-w, 0) * 1em); }

/* Loyalty: iconElement draws the number in sprite and inline mode (--ms-number colours it). CSS image icons write it as text, in MPlantin if the page provides it. */
${loyaltySizes}
.ms-loyalty-outline { --ms-fill: transparent; stroke: ${outlineStroke.colour}; stroke-width: ${Math.round(em(outlineStroke.width)! * 1024 * 100) / 100}; --ms-number: ${required(["ms-loyalty-outline"], "color", "after")}; }
.ms-loyalty-outline.ms-loyalty-start { font-size: ${required(["ms-loyalty-outline", "ms-loyalty-start"], "font-size")}; }
${loyal.map(({ code }) => numberClass(code)).join(",\n")} {
  inset: 0 auto auto 0;
  width: 100%;
  height: auto;
  mask: none;
  background: none;
  color: var(--ms-number, #fff);
  font-family: MPlantin, Garamond, Palatino, "Times New Roman", Times, serif;
  font-style: normal;
  font-weight: normal;
  font-size: ${required(["ms-loyalty-up", "ms-loyalty-1"], "font-size", "after")};
  text-align: center;
}
${numberLines}
${numbers.join("\n")}

/* Sizes, after the cost and loyalty sizes they replace, as upstream. */
${sizes.join("\n")}

/* Fixed width, which wins over a cost's width as upstream (a vertical pill) but not over a half. iconElement centres the drawing in a ${ems(boxes.fixed.width)} wide viewBox. */
.ms-fw:not(svg, .ms-half) { width: ${ems(boxes.fixed.width)}; }
.ms-fw:not(svg)::before { mask-position: center; }

/* Duo symbols: the symbol turns white and the inner layer shows, black unless \`ms-duo-color\` colours both. \`ms-grad\` paints a multicolour inner layer with a gradient: a paint server in the sprite, or in the inline icon's own <defs>. */
.ms-duo {
  color: ${required(["ms-duo"], "color")};
  --ms-unduo: none;
  --ms-duo: var(--ms-fill, currentColor);
  --ms-inner: ${duoAfter};
}
.ms-duo-color { color: ${duoBefore}; }
${duoColours}
.ms-duo-color.ms-multicolor.ms-grad { --ms-inner: url(#${gradients.multicolor.id}); }

/* Arena mechanic symbols in gold. */
.ms-mechanic { --ms-fill: url(#${gradients.mechanic.id}); }
.ms-mechanic:not(svg)::before { background: ${mechanic}; }

/* Colour indicators and double-faced card frames, as upstream. */
.ms-ci { color: ${required(["ms-ci"], "color", "before")}; }
${copied.join("\n")}
.ms-dfc:not(svg)::before { inset: ${required(["ms-dfc"], "padding")}; }
`
  );
};

/**
 * Class-per-symbol rules for the CSS image mode: the aspect ratio (`--ms-w`) and the sprite view (`--ms-image`) of each symbol, and where a cost lays a symbol out differently from one glyph centred in the circle, the box and each glyph (`::before`, then `::after`). Rules skip `<svg>`, which carries the same classes but draws itself. Elements with no known symbol class draw nothing, as upstream's font does.
 */
export const iconsCss = ({
  notice,
  symbols,
  sprite
}: {
  notice: string;
  symbols: readonly StyledSymbol[];
  sprite: string;
}): string => {
  const byCode = new Map(symbols.map((symbol) => [symbol.code, symbol]));
  const widthOf = (code: string): number =>
    Number(byCode.get(code)!.viewBox.split(" ")[2]);
  const image = (icon: string): string =>
    `url(${sprite}#${viewId("ms", icon)})`;
  const plain = grouped(
    symbols.map(
      ({ code, icon, width }) =>
        [
          `.ms-${code}:not(svg)`,
          `--ms-w: ${Math.round(((width ?? widthOf(icon)) / 1024) * 1e6) / 1e6}; --ms-image: ${image(icon)};`
        ] as const
    )
  );
  const costs = symbols.flatMap(({ code, icon, cost }) => {
    if (!cost) return [];
    if (cost.parts.length > 2) {
      throw new Error(`${code}: a cost of more than two glyphs`);
    }
    const parts = cost.parts.map((part, index) => {
      const drawn = part.icon ?? icon;
      const declarations = [
        ...(index === 1 ? ['content: ""'] : []),
        `left: ${ems(part.x)}`,
        `top: ${ems(part.y)}`,
        `width: ${ems(widthOf(drawn) * part.scale)}`,
        `height: ${ems(1024 * part.scale)}`,
        `mask-image: ${image(drawn)}`,
        ...(part.attributes?.color
          ? [`background-color: ${part.attributes.color}`]
          : [])
      ];
      return `.ms-cost.ms-${code}:not(svg)::${index === 0 ? "before" : "after"} { ${declarations.join("; ")}; }`;
    });
    return [
      `.ms-cost.ms-${code}:not(.ms-half, svg) { width: ${ems(cost.width)}; height: ${ems(cost.height)}; }`,
      ...(cost.halfWidth === undefined
        ? []
        : [
            `.ms-cost.ms-half.ms-${code}:not(svg) { width: ${ems(cost.halfWidth)}; }`
          ]),
      ...parts
    ];
  });
  return layered(notice, `${plain}\n${unique(costs).join("\n")}`);
};
