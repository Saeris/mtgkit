# @mtgkit/keyrune

Magic: The Gathering set symbols from [Keyrune](https://github.com/andrewgioia/keyrune) as SVG: tree-shakeable icon data, a sprite sheet, per-icon SVG files, a stylesheet and metadata. No font, no runtime dependencies. This is the framework-neutral core; [`@mtgkit/react`](https://github.com/Saeris/mtgkit/tree/main/packages/react), [`@mtgkit/vue`](https://github.com/Saeris/mtgkit/tree/main/packages/vue), [`@mtgkit/svelte`](https://github.com/Saeris/mtgkit/tree/main/packages/svelte) and [`@mtgkit/astro`](https://github.com/Saeris/mtgkit/tree/main/packages/astro) build their `Keyrune` component on it. The guide is at [mtgkit.dev/guides/keyrune](https://mtgkit.dev/guides/keyrune/), and [mtgkit.dev/icons/keyrune](https://mtgkit.dev/icons/keyrune/) lists every set.

```sh
npm install @mtgkit/keyrune
```

The generated assets come from Keyrune 3.19.0 (`upstreamVersion` tells you which release you have) and are regenerated from the pinned upstream package, never edited by hand.

## Exports

| Export                          | Contents                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/keyrune`               | Metadata and helpers, no path data: `sets`, `SetCode`, `categories`, `rarities`, `sizes`, `resolveSet`, `resolveRarity`, `rarityColors`, `gradients`, `paints`, `iconElement`, `renderToString`, `serialize`, `sharedDefs`, `propNames`, `defaultSprite`, `upstreamVersion`, and types.                                                                                    |
| `@mtgkit/keyrune/icons`         | One named export per icon (`ssLeg`, `ss10e`, `ssStaJpn`) holding its `IconData`. Aliases are re-exports (`ssXdnd` is `ssAfr`). Import only what you use; bundlers drop the rest.                                                                                                                                                                                           |
| `@mtgkit/keyrune/sprite.svg`    | The sprite sheet: a `<symbol id="ss-{code}">` per icon for `<use>`, plus a `<view id="ss-{code}-view">` per icon for `<img>` and CSS images, and the rarity gradients.                                                                                                                                                                                                     |
| `@mtgkit/keyrune/svg/*.svg`     | One standalone SVG per icon (`svg/leg.svg`), 32px tall, for design tools and `<img>`. Each layer carries its default paint as a plain attribute, and a `<style>` adds the custom properties for browsers, so renderers without `env()` or `var()` (librsvg, for one) draw the plain icon. Conflux is `svg/con_.svg`, as upstream names it, because Windows reserves `con`. |
| `@mtgkit/keyrune/css`           | The stylesheet every mode relies on: box and sizing, `ss-2x`–`ss-6x`, `ss-fw`, rarity colours, gradients, foil, duo and border.                                                                                                                                                                                                                                            |
| `@mtgkit/keyrune/icons.css`     | Class-per-icon rules for the CSS image mode (`<i class="ss ss-leg">`). Needs `css` too.                                                                                                                                                                                                                                                                                    |
| `@mtgkit/keyrune/metadata.json` | The metadata as JSON: `upstreamVersion`, categories, rarities with colours and gradients, and every set with its name, category, icon, viewBox and layer roles.                                                                                                                                                                                                            |

Codes are upstream's class names without the `ss-` prefix. 429 codes map to 392 drawings: codes that upstream draws with the same glyph (`xdnd` and `afr`, `sld` and `pmei`) share one icon, and `resolveSet(code).icon` names it. An unknown code draws upstream's default glyph (`pmtg1`), as the font does.

Each entry of `sets` (and what `resolveSet(code)` returns) has the code's `name`, `category`, `released`, `icon`, `viewBox` and `layers`. Where Keyrune's code is a set on Scryfall, the name and release date are Scryfall's (`xln` is "Ixalan", `v09` "From the Vault: Exiled"); elsewhere the name is upstream's. `released` is a `YYYY-MM-DD` string, so dates sort as strings; a second code for a set (`xdnd` for `afr`) has that set's date, and symbols that are not a dated set (the Magic symbol, the guild symbols, Alchemy's yearly symbols) have none.

## Three ways to render

Load the stylesheet once, whichever mode you use:

```js
import "@mtgkit/keyrune/css";
```

### Sprite

A `<use>` of the sprite. Nothing about the icon ships in JavaScript, so it suits codes that arrive at runtime, such as a card's set.

```js
import { renderToString } from "@mtgkit/keyrune";

renderToString({ set: "leg", rarity: "rare" });
```

```html
<svg
  class="ss ss-leg ss-rare"
  viewBox="0 0 896 1024"
  height="1em"
  aria-hidden="true"
>
  <use href="/keyrune.svg#ss-leg"></use>
</svg>
```

### Inline

The icon's paths in place, from data imported from `./icons`. No extra request and no sprite to serve; only the icons you import are bundled.

```js
import { renderToString } from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";

renderToString({ icon: ssLeg, rarity: "uncommon", gradient: true });
```

```html
<svg
  class="ss ss-leg ss-uncommon ss-grad"
  viewBox="0 0 896 1024"
  height="1em"
  aria-hidden="true"
>
  <defs>
    <linearGradient id="ss-grad-uncommon" x1="0" y1="0.5" x2="1" y2="0.5">
      <stop offset="0" stop-color="#5a6572"></stop>
      <stop offset="0.5" stop-color="#9e9e9e"></stop>
      <stop offset="1" stop-color="#5a6572"></stop>
    </linearGradient>
  </defs>
  <path
    fill="env(--ss-fill, var(--ss-fill, currentColor))"
    stroke="env(--ss-stroke, var(--ss-stroke, none))"
    d="M760 321H652…"
  ></path>
</svg>
```

### CSS image

No JavaScript at all: the drop-in replacement for upstream's font classes.

```js
import "@mtgkit/keyrune/css";
import "@mtgkit/keyrune/icons.css";
```

```html
<i class="ss ss-leg ss-rare"></i>
```

Each icon class points `mask-image` at its view in the sprite (`url(sprite.svg#ss-leg-view)`, relative to `icons.css`, so keep the two together or let your bundler rewrite the URL). The mask is filled with one paint: the text colour, or the rarity's gradient with `ss-grad`. Duo and border icons therefore show as their base silhouette in this mode; use the sprite or inline mode for their extra layers.

### Props

`renderToString(props)` returns the canonical markup and `iconElement(props)` the same as a plain `{ tag, attributes, children }` tree; framework components render exactly that. `serialize(element)` turns such a tree into markup, and `propNames` lists every prop key `iconElement` reads, so a wrapper can pass the rest through to the `<svg>`.

| Prop       | Type                                                                                      | Effect                                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set`      | `SetCode`, any string, or `undefined`                                                     | Sprite mode. Case-insensitive; a missing or unknown code draws the default glyph.                                                                 |
| `icon`     | `IconData`                                                                                | Inline mode. Use instead of `set`.                                                                                                                |
| `sprite`   | `string`                                                                                  | Sprite URL for this icon. Default `/keyrune.svg`.                                                                                                 |
| `rarity`   | `common`, `uncommon`, `rare`, `mythic`, `timeshifted`, `c`/`u`/`r`/`m`/`t`, or any string | Rarity colour. Case-insensitive (`"M"`, `"Mythic"`); anything else, `special` and `bonus` included, is no rarity.                                 |
| `gradient` | `boolean`                                                                                 | The rarity's gradient (common's without a rarity).                                                                                                |
| `foil`     | `boolean`                                                                                 | The foil gradient; implies `gradient` and wins over `rarity`.                                                                                     |
| `size`     | `2x`–`6x`                                                                                 | Multiplies the font size.                                                                                                                         |
| `fixed`    | `boolean`                                                                                 | Fixed width (`ss-fw`), centred.                                                                                                                   |
| `title`    | `string`                                                                                  | Accessible name: `role="img"`, `aria-label` and a `<title>`. Without it, or with `""`, the icon is `aria-hidden`; a number is used as its digits. |
| `class`    | `string`                                                                                  | Extra classes, appended.                                                                                                                          |

Duo and border styles are classes, as upstream has them: add `ss-duo` or `ss-border` through `class` (or on the `<i>`).

Card data can go in as it is: `resolveSet(card?.set)` and `<Keyrune set={card?.set} rarity={card?.rarity} />` take Scryfall's lower-case codes and rarities, upper case, or `undefined` while the card loads.

The icon is `1em` tall from its `height` attribute and as wide as its viewBox makes it. The stylesheet sets no `height` or `width` on the `<svg>` that has one, so your own CSS sizes it as it would any `<svg>`.

### Gradients in hidden content

An inline icon with `gradient` or `foil` carries its gradient under a shared id (`ss-grad-rare`), and `url(#ss-grad-rare)` paints with the first element in the page that has that id. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint every later icon using it with nothing, and Chromium does the same for a collapsed `<details>`. Render `sharedDefs()` once, before any icon and never hidden: it holds every gradient in a zero-size `<svg class="ss-defs">`, and the icons' own copies then resolve to it. `serialize(sharedDefs())` gives its markup. Sprite mode is unaffected: its gradients live in the sprite.

## Classes

`ss` (every icon), `ss-{code}`, `ss-2x` … `ss-6x`, `ss-fw`, `ss-common`, `ss-uncommon`, `ss-rare`, `ss-mythic`, `ss-timeshifted`, `ss-foil`, `ss-grad`, `ss-duo`, `ss-border`. They mean what they mean upstream.

## Cascade layer

Both stylesheets, `css` and `icons.css`, put every rule in one cascade layer, `mtgkit`, the same one `@mtgkit/mana` uses. Any rule of yours that is not in a layer beats them, however unspecific and wherever it loads, so overriding the package takes a plain rule in every rendering mode:

```css
.ss-rare {
  color: crimson;
}
svg {
  vertical-align: baseline;
}
```

That includes resets: an unlayered `svg { display: block; }` or `i { display: block; }` now makes icons block boxes. Put your reset in a layer of its own, or keep it off icons (`svg:not(.ss)`).

If your own CSS is layered too, as Tailwind 4's is (`theme, base, components, utilities`), `mtgkit` takes its place in the order from wherever it is first declared, so it depends on import order. Name it in your order statement, before any import:

```css
@layer theme, base, mtgkit, components, utilities;
```

Importing from CSS, you can also nest it in a layer of your own: `@import "@mtgkit/keyrune/css" layer(vendor);` puts the rules in `vendor.mtgkit`, which `vendor`'s own rules beat.

## Theme tokens

Each rarity colour is read through a custom property that the stylesheet never sets, with upstream's colour as the fallback. Set one on `:root`, on any ancestor (a dark theme's scope, one card) or on the icon, and sprite, inline and CSS image icons all follow; with none set, the colours are upstream's.

| Token                     | Colours                      | Default   |
| ------------------------- | ---------------------------- | --------- |
| `--ss-rarity-common`      | `ss-common`                  | `#1a1718` |
| `--ss-rarity-uncommon`    | `ss-uncommon`                | `#707883` |
| `--ss-rarity-rare`        | `ss-rare`                    | `#a58e4a` |
| `--ss-rarity-mythic`      | `ss-mythic`                  | `#bf4427` |
| `--ss-rarity-timeshifted` | `ss-timeshifted`             | `#652978` |
| `--ss-rarity-foil`        | `ss-foil`, without `ss-grad` | `#a6dced` |

```css
@media (prefers-color-scheme: dark) {
  :root {
    --ss-rarity-common: #d8d4ce;
  }
}
```

The rarity gradients (`ss-grad`, `ss-foil`) keep upstream's stops. In inline mode, replace one by pointing `--ss-fill` at a paint server of your own with a rule on the icon, since the stylesheet sets `--ss-fill` on the icon itself: `.ss-grad.ss-rare { --ss-fill: url(#my-gradient); }`. In sprite mode, Chromium and Firefox look that id up in the sprite file rather than the page and draw nothing (WebKit used the page's gradient), so use inline mode for a gradient of your own. In CSS image mode the gradient is the icon's `background`: `.ss.ss-grad.ss-rare:not(svg) { background: … }`.

Duo and border colours have no tokens: override their rules, or set the per-layer [custom properties](#custom-properties) below.

The layer, the tokens and the gradient behaviour were checked in Chromium, Firefox and Playwright's WebKit build on Windows (not Safari itself).

## Custom properties

Every paint in the sprite, the SVG files and inline icons reads a custom property, so icons can be coloured from CSS. In the sprite and inline modes they inherit from the `<svg>` (or any ancestor) into the icon; `currentColor` does too.

| Property         | Paints                                                                  | Default        |
| ---------------- | ----------------------------------------------------------------------- | -------------- |
| `--ss-fill`      | The symbol. Rarity colours set `color`; `ss-grad` sets a gradient here. | `currentColor` |
| `--ss-stroke`    | The outline drawn around the symbol by `ss-border`.                     | `none`         |
| `--ss-border`    | The dedicated border layer of sets that have one, with `ss-border`.     | `none`         |
| `--ss-outline`   | The outline layer of sets that have one, with `ss-border`.              | `none`         |
| `--ss-inner`     | The inner layer of duo sets, with `ss-duo`.                             | `none`         |
| `--ss-highlight` | The white highlight layer of duo sets, with `ss-duo`.                   | `none`         |

```css
.my-icons .ss {
  --ss-fill: rebeccapurple;
}
.my-icons .ss-duo {
  --ss-inner: gold;
}
```

`ss-duo` and `ss-border` work by switching `--ss-unduo`, `--ss-duo`, `--ss-duo-stroke`, `--ss-unbordered` and `--ss-bordered`; treat those as internal. In the CSS image mode, `--ss-w` holds the icon's aspect ratio.

The paints are authored as `env(--ss-fill, var(--ss-fill, currentColor))` so that, in browsers with CSS linked parameters, the same custom properties colour an icon used as an `<img>` or CSS image, multiple layers included. The stylesheet has that branch behind `@supports (link-parameters: param(--ss-fill, red))`; no stable browser ships linked parameters yet, so it has not been tried, and everything renders through the fallbacks today.

## Serving the sprite

Sprite-mode icons point at `/keyrune.svg` unless you pass `sprite`. `<use>` only loads same-origin files, so serve the sprite from your own origin, either by copying it:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
```

or by letting your bundler emit it and passing its URL (Vite shown):

```js
import spriteUrl from "@mtgkit/keyrune/sprite.svg?url";

renderToString({ set: "leg", sprite: spriteUrl });
```

The sprite also works as an image: `<img src="/keyrune.svg#ss-leg-view" alt="Legends">` shows one icon.

## Licence

The set symbol glyphs are Andrew Gioia's [Keyrune](https://github.com/andrewgioia/keyrune), GPL-3.0 (icons and code) and SIL OFL 1.1 (fonts); `src/generated/KEYRUNE-LICENSE.md` ships with the package and every generated file carries a notice. Set names and release dates come from [Scryfall's set list](https://scryfall.com/sets). Set symbols are trademarks of Wizards of the Coast.

The package's own code (the helpers and `renderToString`) is MIT; [`LICENSE.md`](./LICENSE.md) says which terms cover which files. mtgkit is unofficial fan content, not affiliated with or endorsed by Wizards of the Coast.
