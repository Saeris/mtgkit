---
title: "@mtgkit/keyrune"
description: The framework-neutral set symbol core. Exports, props, classes and the custom properties that colour every layer.
section: Packages
order: 1
---

Set symbols from Andrew Gioia's [Keyrune](https://github.com/andrewgioia/keyrune) as SVG: tree-shakeable icon data, a sprite sheet, standalone SVG files, a stylesheet and metadata. It has no runtime dependencies. The React, Vue, Svelte and Astro packages build their `Keyrune` component on it, and you can use it on its own wherever you can write HTML.

```sh
npm install @mtgkit/keyrune
```

## Exports

| Export                          | Contents                                                                                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/keyrune`               | Metadata and helpers, no path data: `sets`, `categories`, `rarities`, `sizes`, `resolveSet`, `resolveRarity`, `rarityColors`, `gradients`, `iconElement`, `renderToString`, `serialize`, `sharedDefs`, `upstreamVersion`. |
| `@mtgkit/keyrune/icons`         | One named export per icon (`ssLeg`, `ss10e`), for inline mode. Bundlers keep only the ones you import.                                                                                                                    |
| `@mtgkit/keyrune/sprite.svg`    | The sprite sheet: a `<symbol>` per icon for `<use>`, a `<view>` per icon for `<img>` and CSS images, and the rarity gradients.                                                                                            |
| `@mtgkit/keyrune/svg/*.svg`     | One standalone SVG per icon, for design tools and `<img>`. Conflux is `svg/con_.svg`, because Windows reserves `con`.                                                                                                     |
| `@mtgkit/keyrune/css`           | The stylesheet every mode relies on.                                                                                                                                                                                      |
| `@mtgkit/keyrune/icons.css`     | Class-per-icon rules for the CSS image mode.                                                                                                                                                                              |
| `@mtgkit/keyrune/metadata.json` | The metadata as JSON.                                                                                                                                                                                                     |

Codes are Keyrune's class names without the `ss-` prefix. 429 codes map to 392 drawings: codes that Keyrune draws with the same glyph share one icon. An unknown code draws Keyrune's default glyph, as the font does.

## Rendering without a framework

`renderToString(props)` returns the markup the framework components render, and `iconElement(props)` returns the same as a plain `{ tag, attributes, children }` tree for renderers of your own.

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

[Rendering modes](/guides/rendering-modes/) compares sprite, inline and CSS image mode.

## Props

| Prop       | Type                                                                              | Effect                                                        |
| ---------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `set`      | a set code                                                                        | Sprite mode. Case-insensitive.                                |
| `icon`     | `IconData` from `@mtgkit/keyrune/icons`                                           | Inline mode. Use instead of `set`.                            |
| `sprite`   | `string`                                                                          | Sprite URL for this icon. Default `/keyrune.svg`.             |
| `rarity`   | `common`, `uncommon`, `rare`, `mythic`, `timeshifted`, or `c`, `u`, `r`, `m`, `t` | Rarity colour.                                                |
| `gradient` | `boolean`                                                                         | The rarity's gradient.                                        |
| `foil`     | `boolean`                                                                         | The foil gradient; implies `gradient` and wins over `rarity`. |
| `size`     | `2x` to `6x`                                                                      | Multiplies the font size.                                     |
| `fixed`    | `boolean`                                                                         | Fixed width, centred.                                         |
| `title`    | `string`                                                                          | Accessible name. Without it the icon is `aria-hidden`.        |
| `class`    | `string`                                                                          | Extra classes, appended.                                      |

Duo and border styles are classes, as Keyrune has them: add `ss-duo` or `ss-border`.

## Cascade layer

The stylesheets (`@mtgkit/keyrune/css` and `icons.css`) put every rule in one cascade layer, `mtgkit`, shared with `@mtgkit/mana`. A rule of yours that is not in a layer beats them however unspecific it is and wherever it loads, so a plain `.ss-rare { color: crimson; }` overrides the rarity colour in every rendering mode.

The same goes for resets. An unlayered `svg { display: block; }` turns icons into block boxes; put resets in a layer of their own, or keep them off icons with `svg:not(.ss)`.

If your CSS uses layers too, as Tailwind 4 does, `mtgkit` lands wherever it is first declared, which depends on import order. Declare the order yourself, before any import:

```css
@layer theme, base, mtgkit, components, utilities;
```

From CSS, `@import "@mtgkit/keyrune/css" layer(vendor);` nests the rules in `vendor.mtgkit` instead.

## Theme tokens

The rarity colours read custom properties that the stylesheet never sets, falling back to Keyrune's colours. Set them on `:root`, on any ancestor, or on an icon, and all three rendering modes follow.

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

Gradients keep Keyrune's stops. To use your own in inline mode, point `--ss-fill` at it with a rule on the icon: `.ss-grad.ss-rare { --ss-fill: url(#my-gradient); }`. In sprite mode, Chromium and Firefox look that id up in the sprite file, not the page, and draw nothing, so use inline mode for this. In CSS image mode the gradient is the icon's `background`.

This was checked in Chromium, Firefox and Playwright's WebKit build on Windows, not in Safari itself.

## Custom properties

Every paint reads a custom property, so you can recolour icons from CSS. They inherit from the `<svg>`, or any ancestor, into the icon.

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
```

## Credits

The set symbol glyphs are Andrew Gioia's [Keyrune](https://github.com/andrewgioia/keyrune); the package ships Keyrune's licence and every generated file carries a notice. Set symbols are trademarks of Wizards of the Coast. The [package README](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#readme) has the complete reference.
