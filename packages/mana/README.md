# @mtgkit/mana

Magic: The Gathering mana, cost, loyalty and card symbols from [Mana](https://github.com/andrewgioia/mana) as SVG: tree-shakeable icon data, a sprite sheet, per-icon SVG files, a stylesheet and metadata. No font, no runtime dependencies. This is the framework-neutral core; [`@mtgkit/react`](https://github.com/Saeris/mtgkit/tree/main/packages/react), [`@mtgkit/vue`](https://github.com/Saeris/mtgkit/tree/main/packages/vue), [`@mtgkit/svelte`](https://github.com/Saeris/mtgkit/tree/main/packages/svelte) and [`@mtgkit/astro`](https://github.com/Saeris/mtgkit/tree/main/packages/astro) build their `Mana` component on it. The guide is at [mtgkit.dev/guides/mana](https://mtgkit.dev/guides/mana/), and [mtgkit.dev/icons/mana](https://mtgkit.dev/icons/mana/) lists every symbol.

```sh
npm install @mtgkit/mana
```

The generated assets come from Mana 1.18.0 (`upstreamVersion` tells you which release you have) and are regenerated from the pinned upstream package, never edited by hand.

## Exports

| Export                       | Contents                                                                                                                                                                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/mana`               | Metadata and helpers, no glyph path data: `symbols`, `SymbolCode`, `categories`, `sizes`, `resolveSymbol`, `gradients`, `paints`, `iconElement`, `renderToString`, `serialize`, `sharedDefs`, `propNames`, `defaultSprite`, `loyaltyRange`, `upstreamVersion`, and types.               |
| `@mtgkit/mana/icons`         | One named export per icon (`msW`, `ms2`, `ms1_2`, `msAbilityFlying`) holding its `IconData`. Aliases are re-exports (`msEnergy` is `msE`). Import only what you use; bundlers drop the rest.                                                                                            |
| `@mtgkit/mana/sprite.svg`    | The sprite sheet: a `<symbol id="ms-{code}">` per icon for `<use>`, plus a `<view id="ms-{code}-view">` per icon for `<img>` and CSS images, and the gradients.                                                                                                                         |
| `@mtgkit/mana/svg/*.svg`     | One standalone SVG per icon (`svg/w.svg`), 32px tall, for design tools and `<img>`. Each layer carries its default paint as a plain attribute, and a `<style>` adds the custom properties for browsers, so renderers without `env()` or `var()` (librsvg, for one) draw the plain icon. |
| `@mtgkit/mana/css`           | The stylesheet every mode relies on: box and sizing, `ms-2x`–`ms-6x`, `ms-fw`, cost colours, split colours, shadow, half, loyalty, duo, gradients, colour indicators and double-faced card frames.                                                                                      |
| `@mtgkit/mana/icons.css`     | Class-per-symbol rules for the CSS image mode (`<i class="ms ms-w ms-cost">`). Needs `css` too.                                                                                                                                                                                         |
| `@mtgkit/mana/metadata.json` | The metadata as JSON: `upstreamVersion`, categories, aliases, and every symbol with its name, category, icon, viewBox and layer roles.                                                                                                                                                  |

Codes are upstream's class names without the `ms-` prefix. 560 codes map to 484 drawings: codes upstream draws and styles identically (`energy` and `e`, `watermark-azorius` and `guild-azorius`) share one icon, and `resolveSymbol(code).icon` names it. Codes that share a glyph but not their styling (`wp`, `p` and `h` in a cost) keep icons of their own, so every alias renders exactly like its canonical code. An unknown code draws nothing, as the font does (with `cost`, an empty circle; with `half`, upstream's empty half box).

`resolveSymbol` and the `symbol` prop also read card notation, in any case, so a cost from card data can go in as it is: `{W}`, `{W/U}`, `{2/W}`, `{C/W}`, `{W/P}`, `{G/W/P}`, `{S}`, `{X}`, `{10}`, `{T}` (`tap`), `{Q}` (`untap`), `{E}`, `{∞}`, `{½}` (`1-2`), `{CHAOS}`, `{PW}`, `{A}` (`acorn`), `{TK}`, and the slashed forms without braces (`W/U`). One symbol per call: split a cost such as `{2}{W}{U}` into its symbols first. Half mana (`{HW}`, `{HR}`) is the `half` prop on its colour, not a symbol of its own. A number is read as its digits, and `undefined` (`card?.cost` before the card loads) is an unknown code.

## Three ways to render

Load the stylesheet once, whichever mode you use:

```js
import "@mtgkit/mana/css";
```

### Sprite

A `<use>` of the sprite. Nothing about the glyph ships in JavaScript, so it suits codes that arrive at runtime, such as a card's mana cost.

```js
import { renderToString } from "@mtgkit/mana";

renderToString({ symbol: "r", cost: true });
```

```html
<svg
  class="ms ms-r ms-cost"
  viewBox="0 0 1331.2 1331.2"
  height="1.3em"
  aria-hidden="true"
>
  <path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M665.6 0A6…"></path>
  <use
    href="/mana.svg#ms-r"
    x="153.6"
    y="179.2"
    width="1024"
    height="1024"
  ></use>
</svg>
```

The `<svg>` is upstream's box for the symbol on a 1024-unit em: the glyph's advance box, or the 1.3em cost circle, the half box or the fixed width. The cost circle, a split cost's two halves, the shadow and a loyalty number are drawn as paths in the `<svg>`, so they work in sprite and inline mode alike.

### Inline

The icon's paths in place, from data imported from `./icons`. No extra request and no sprite to serve; only the icons you import are bundled.

```js
import { renderToString } from "@mtgkit/mana";
import { msWu } from "@mtgkit/mana/icons";

renderToString({ icon: msWu, cost: true });
```

```html
<svg
  class="ms ms-wu ms-cost"
  viewBox="0 0 1331.2 1331.2"
  height="1.3em"
  aria-hidden="true"
>
  <path
    fill="env(--ms-split-bottom, var(--ms-split-bottom, #bcdaf7))"
    d="M665.6 0A6…"
  ></path>
  <path
    fill="env(--ms-split-top, var(--ms-split-top, #d0c6bb))"
    d="M194.95 11…"
  ></path>
  <g transform="matrix(0.55 0 0 0.55 157.7 195.58)">
    <path
      fill="env(--ms-fill, var(--ms-fill, currentColor))"
      d="M1021 609q…"
    ></path>
  </g>
  <g transform="matrix(0.55 0 0 0.55 0 691.2)">
    <path
      fill="env(--ms-unduo, var(--ms-unduo, env(--ms-fill, var(--ms-fill, currentColor))))"
      d="M1764 952q…"
    ></path>
  </g>
</svg>
```

### CSS image

No JavaScript at all: the drop-in replacement for upstream's font classes.

```js
import "@mtgkit/mana/css";
import "@mtgkit/mana/icons.css";
```

```html
<i class="ms ms-w ms-cost ms-shadow"></i>
```

The element is upstream's box, so the cost circle (its colour, split halves and shadow) and the half cut are plain CSS. Its `::before` (and `::after` for a cost upstream lays out glyph by glyph, such as a split or snow cost) draws the glyph as a mask over the text colour, pointed at the symbol's view in the sprite (`url(sprite.svg#ms-w-view)`, relative to `icons.css`, so keep the two together or let your bundler rewrite the URL). Loyalty numbers are text in MPlantin if the page provides it, otherwise a serif. Each mask has one paint, so duo layers, the snow cost's halo and `ms-loyalty-outline` show as plain silhouettes in this mode; use the sprite or inline mode for those.

### Props

`renderToString(props)` returns the canonical markup and `iconElement(props)` the same as a plain `{ tag, attributes, children }` tree; framework components render exactly that. `serialize(element)` turns such a tree into markup, and `propNames` lists every prop key `iconElement` reads, so a wrapper can pass the rest through to the `<svg>`.

| Prop      | Type                                     | Effect                                                                                                                                            |
| --------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `symbol`  | `SymbolCode`, any string, or `undefined` | Sprite mode. Case-insensitive, and card notation (`{W/U}`) works.                                                                                 |
| `icon`    | `IconData`                               | Inline mode. Use instead of `symbol`.                                                                                                             |
| `sprite`  | `string`                                 | Sprite URL for this icon. Default `/mana.svg`.                                                                                                    |
| `cost`    | `boolean`                                | The symbol as a mana cost: in a circle coloured by the symbol, split costs in two halves.                                                         |
| `shadow`  | `boolean`                                | The cost's drop shadow; implies `cost`.                                                                                                           |
| `half`    | `boolean`                                | The right half only, for half mana.                                                                                                               |
| `loyalty` | `0`–`20`                                 | The number on `loyalty-up`, `loyalty-down`, `loyalty-zero` (only 0) and `loyalty-start`. Other symbols only get the class.                        |
| `size`    | `2x`–`6x`                                | Multiplies the font size.                                                                                                                         |
| `fixed`   | `boolean`                                | Fixed width (`ms-fw`), centred. With `cost`, upstream's 1em pill.                                                                                 |
| `title`   | `string`                                 | Accessible name: `role="img"`, `aria-label` and a `<title>`. Without it, or with `""`, the icon is `aria-hidden`; a number is used as its digits. |
| `class`   | `string`                                 | Extra classes, appended.                                                                                                                          |

Duo, gradient, mechanic, double-faced card and colour indicator styles are classes, as upstream has them: add `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-loyalty-outline` or `ms-ci ms-ci-wu` through `class` (or on the `<i>`). With `ms-duo`, a split cost loses its second glyph in every mode, as upstream's `.ms-duo::after` empties it.

### Gradients in hidden content

An inline icon with `ms-mechanic` or `ms-grad` carries its gradient under a shared id (`ms-grad-mechanic`), and `url(#ms-grad-mechanic)` paints with the first element in the page that has that id. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint every later icon using it with nothing, and Chromium does the same for a collapsed `<details>`. Render `sharedDefs()` once, before any icon and never hidden: it holds both gradients in a zero-size `<svg class="ms-defs">`, and the icons' own copies then resolve to it. `serialize(sharedDefs())` gives its markup. Sprite mode is unaffected: its gradients live in the sprite.

## Classes

`ms` (every icon), `ms-{code}`, `ms-2x` … `ms-6x`, `ms-fw`, `ms-cost`, `ms-shadow`, `ms-half`, `ms-loyalty-0` … `ms-loyalty-20`, `ms-loyalty-outline`, `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-ci` with `ms-ci-{colours}` (`ms-ci-wu`, `ms-ci-esper`, …). They mean what they mean upstream.

## Cascade layer

Both stylesheets, `css` and `icons.css`, put every rule in one cascade layer, `mtgkit`, the same one `@mtgkit/keyrune` uses. Any rule of yours that is not in a layer beats them, however unspecific and wherever it loads, so overriding the package takes a plain rule in every rendering mode:

```css
.ms-cost.ms-untap {
  --ms-cost: #333;
}
svg {
  vertical-align: baseline;
}
```

That includes resets: an unlayered `svg { display: block; }` makes icons block boxes, and `* { margin: 0; }` removes the margin that places a half symbol (`ms-half`). Put your reset in a layer of its own, or keep it off icons (`svg:not(.ms)`).

If your own CSS is layered too, as Tailwind 4's is (`theme, base, components, utilities`), `mtgkit` takes its place in the order from wherever it is first declared, so it depends on import order. Name it in your order statement, before any import:

```css
@layer theme, base, mtgkit, components, utilities;
```

Importing from CSS, you can also nest it in a layer of your own: `@import "@mtgkit/mana/css" layer(vendor);` puts the rules in `vendor.mtgkit`, which `vendor`'s own rules beat.

## Theme tokens

The cost colours are read through custom properties that the stylesheet never sets, with upstream's colours as the fallbacks. Set them on `:root`, on any ancestor (a dark theme's scope, one card) or on the icon, and sprite, inline and CSS image icons all follow; with none set, the colours are upstream's. Upstream gives split costs a lighter palette of their own, so they have their own tokens.

| Token         | Colours                                                                             | Default   |
| ------------- | ----------------------------------------------------------------------------------- | --------- |
| `--ms-cost-w` | The cost circle of `ms-w` and `ms-wp`.                                              | `#f0f2c0` |
| `--ms-cost-u` | The cost circle of `ms-u` and `ms-up`.                                              | `#b5cde3` |
| `--ms-cost-b` | The cost circle of `ms-b` and `ms-bp`.                                              | `#aca29a` |
| `--ms-cost-r` | The cost circle of `ms-r` and `ms-rp`.                                              | `#db8664` |
| `--ms-cost-g` | The cost circle of `ms-g` and `ms-gp`.                                              | `#93b483` |
| `--ms-mana-w` | The white half of a split cost (`ms-wu`, `ms-2w`, `ms-cw`, `ms-wup`, …).            | `#fdfbce` |
| `--ms-mana-u` | The blue half of a split cost.                                                      | `#bcdaf7` |
| `--ms-mana-b` | The black half of a split cost.                                                     | `#a7999e` |
| `--ms-mana-r` | The red half of a split cost.                                                       | `#f19b79` |
| `--ms-mana-g` | The green half of a split cost.                                                     | `#9fcba6` |
| `--ms-mana-c` | The generic or colourless half (`ms-2w`, `ms-cw`).                                  | `#d0c6bb` |
| `--ms-cost`   | Every other cost circle: generic, colourless, `ms-x`, snow and the rest, see below. | `#beb9b2` |

```css
.dark {
  --ms-cost-w: #d9d6a0;
  --ms-cost: #8f8a84;
}
```

`--ms-cost` is also the paint the circle reads (see [custom properties](#custom-properties)). Set on an ancestor, it themes the costs that have no colour of their own; a coloured cost sets `--ms-cost` on itself from its token, so it keeps its colour. Untap's black circle, the shadow, loyalty and colour indicator colours have no tokens: override their rules, or set the per-layer custom properties.

The layer and the tokens were checked in Chromium, Firefox and Playwright's WebKit build on Windows (not Safari itself).

## Custom properties

Every paint in the sprite, the SVG files and inline icons reads a custom property, so icons can be coloured from CSS. In the sprite and inline modes they inherit from the `<svg>` (or any ancestor) into the icon; `currentColor` does too.

| Property            | Paints                                                                                            | Default               |
| ------------------- | ------------------------------------------------------------------------------------------------- | --------------------- |
| `--ms-fill`         | The symbol. `ms-mechanic` sets a gradient here.                                                   | `currentColor`        |
| `--ms-inner`        | The inner layer of duo symbols, with `ms-duo` (black, or the school colours with `ms-duo-color`). | `none`                |
| `--ms-overlay`      | The level symbol's arrow.                                                                         | `rgba(0, 0, 0, 0.25)` |
| `--ms-cost`         | The cost circle. `mana.css` sets it per coloured symbol, from its [theme token](#theme-tokens).   | `#beb9b2`             |
| `--ms-split-top`    | The top left half of a split cost.                                                                | `#d0c6bb`             |
| `--ms-split-bottom` | The bottom right half of a split cost.                                                            | `#bcdaf7`             |
| `--ms-shadow`       | The cost's shadow.                                                                                | `#111`                |
| `--ms-number`       | Loyalty numbers.                                                                                  | `#fff`                |

```css
.my-costs .ms-cost.ms-w {
  --ms-cost: ivory;
}
```

`ms-duo` works by switching `--ms-unduo` and `--ms-duo`; treat those as internal. In the CSS image mode, `--ms-w` holds the symbol's aspect ratio and `--ms-image` its sprite view.

## Serving the sprite

Sprite-mode icons point at `/mana.svg` unless you pass `sprite`. `<use>` only loads same-origin files, so serve the sprite from your own origin, either by copying it:

```sh
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

or by letting your bundler emit it and passing its URL (Vite shown):

```js
import spriteUrl from "@mtgkit/mana/sprite.svg?url";

renderToString({ symbol: "w", sprite: spriteUrl });
```

The sprite also works as an image: `<img src="/mana.svg#ms-w-view" alt="White mana">` shows one icon.

## Licence

The glyphs are Andrew Gioia's [Mana](https://github.com/andrewgioia/mana): its font is SIL OFL 1.1 and its stylesheets MIT. `src/generated/MANA-LICENSE.md` ships with the package and every generated file carries a notice. Mana, tap and card type symbols are copyright Wizards of the Coast. Loyalty numbers are drawn with Mana's own numerals; the MPlantin font upstream ships is not included or needed.

The package's own code (the helpers and `renderToString`) is MIT; [`LICENSE.md`](./LICENSE.md) says which terms cover which files. mtgkit is unofficial fan content, not affiliated with or endorsed by Wizards of the Coast.
