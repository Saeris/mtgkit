---
title: "@mtgkit/mana"
description: The framework-neutral mana symbol core. Costs, split costs, shadows, loyalty numbers, classes and custom properties.
section: Packages
order: 2
---

Mana, cost, loyalty and card symbols from Andrew Gioia's [Mana](https://github.com/andrewgioia/mana) as SVG, laid out like [`@mtgkit/keyrune`](/guides/keyrune/): tree-shakeable icon data, a sprite sheet, standalone SVG files, a stylesheet and metadata, with no runtime dependencies.

```sh
npm install @mtgkit/mana
```

## Exports

| Export                       | Contents                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/mana`               | Metadata and helpers, no path data: `symbols`, `categories`, `sizes`, `resolveSymbol`, `gradients`, `iconElement`, `renderToString`, `serialize`, `sharedDefs`, `upstreamVersion`. |
| `@mtgkit/mana/icons`         | One named export per symbol (`msW`, `ms1_2`, `msAbilityFlying`), for inline mode.                                                                                                  |
| `@mtgkit/mana/sprite.svg`    | The sprite sheet, with a `<symbol>` and a `<view>` per icon, and the gradients.                                                                                                    |
| `@mtgkit/mana/svg/*.svg`     | One standalone SVG per symbol.                                                                                                                                                     |
| `@mtgkit/mana/css`           | The stylesheet every mode relies on: sizes, cost colours, split colours, shadow, half, loyalty and more.                                                                           |
| `@mtgkit/mana/icons.css`     | Class-per-symbol rules for the CSS image mode.                                                                                                                                     |
| `@mtgkit/mana/metadata.json` | The metadata as JSON.                                                                                                                                                              |

Codes are Mana's class names without the `ms-` prefix. 560 codes map to 484 drawings. An unknown code draws nothing, as the font does (with `cost`, an empty circle).

## Costs

`cost` draws a symbol as a mana cost: in a circle coloured by the symbol, hybrid costs split in two halves. `shadow` adds the drop shadow and implies `cost`.

```js
import { renderToString } from "@mtgkit/mana";

renderToString({ symbol: "wu", cost: true });
renderToString({ symbol: "2", shadow: true });
```

In card-text notation a cost such as `{2/W}` is the code `2w`, and `{W/U}` is `wu`; `resolveSymbol` accepts either form, so `resolveSymbol("{2/W}")` finds the `2w` entry. The [icon browser](/icons/mana/) shows each symbol's notation and finds symbols by it.

## Props

| Prop      | Type                                 | Effect                                                                                   |
| --------- | ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `symbol`  | a symbol code                        | Sprite mode. Case-insensitive.                                                           |
| `icon`    | `IconData` from `@mtgkit/mana/icons` | Inline mode. Use instead of `symbol`.                                                    |
| `sprite`  | `string`                             | Sprite URL for this icon. Default `/mana.svg`.                                           |
| `cost`    | `boolean`                            | The symbol as a mana cost.                                                               |
| `shadow`  | `boolean`                            | The cost's drop shadow; implies `cost`.                                                  |
| `half`    | `boolean`                            | The right half only, for half mana.                                                      |
| `loyalty` | a number from 0 to 20                | The number on `loyalty-up`, `loyalty-down`, `loyalty-zero` (only 0) and `loyalty-start`. |
| `size`    | `2x` to `6x`                         | Multiplies the font size.                                                                |
| `fixed`   | `boolean`                            | Fixed width, centred. With `cost`, a 1em pill.                                           |
| `title`   | `string`                             | Accessible name. Without it the icon is `aria-hidden`.                                   |
| `class`   | `string`                             | Extra classes, appended.                                                                 |

Mana's other modifiers are classes, as the font has them: `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-loyalty-outline`, and colour indicators such as `ms-ci ms-ci-wu`.

## Cascade layer

The stylesheets (`@mtgkit/mana/css` and `icons.css`) put every rule in one cascade layer, `mtgkit`, shared with `@mtgkit/keyrune`. A rule of yours that is not in a layer beats them however unspecific it is and wherever it loads, so a plain `.ms-cost.ms-untap { --ms-cost: #333; }` recolours the untap circle in every rendering mode.

The same goes for resets. An unlayered `svg { display: block; }` turns icons into block boxes, and `* { margin: 0; }` removes the margin that places a half symbol; put resets in a layer of their own, or keep them off icons with `svg:not(.ms)`.

If your CSS uses layers too, as Tailwind 4 does, `mtgkit` lands wherever it is first declared, which depends on import order. Declare the order yourself, before any import:

```css
@layer theme, base, mtgkit, components, utilities;
```

From CSS, `@import "@mtgkit/mana/css" layer(vendor);` nests the rules in `vendor.mtgkit` instead.

## Theme tokens

The cost colours read custom properties that the stylesheet never sets, falling back to Mana's colours. Set them on `:root`, on any ancestor, or on an icon, and all three rendering modes follow. Mana gives split costs a lighter palette than single costs, so the halves have tokens of their own.

| Token                         | Colours                                                                    | Default                                               |
| ----------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------- |
| `--ms-cost-w` … `--ms-cost-g` | The cost circle of each colour and its Phyrexian symbol (`ms-w`, `ms-wp`). | `#f0f2c0`, `#b5cde3`, `#aca29a`, `#db8664`, `#93b483` |
| `--ms-mana-w` … `--ms-mana-g` | The coloured half of a split cost (`ms-wu`, `ms-2w`, `ms-wup`).            | `#fdfbce`, `#bcdaf7`, `#a7999e`, `#f19b79`, `#9fcba6` |
| `--ms-mana-c`                 | The generic or colourless half (`ms-2w`, `ms-cw`).                         | `#d0c6bb`                                             |
| `--ms-cost`                   | Every other cost circle: generic, colourless, `ms-x`, snow and the rest.   | `#beb9b2`                                             |

```css
.dark {
  --ms-cost-w: #d9d6a0;
  --ms-cost: #8f8a84;
}
```

`--ms-cost` set on an ancestor themes only the costs without a colour of their own: a coloured cost sets `--ms-cost` on itself from its token. Untap's circle, the shadow, loyalty and colour indicators have no tokens; override their rules.

This was checked in Chromium, Firefox and Playwright's WebKit build on Windows, not in Safari itself.

## Custom properties

| Property            | Paints                                                                       | Default               |
| ------------------- | ---------------------------------------------------------------------------- | --------------------- |
| `--ms-fill`         | The symbol. `ms-mechanic` sets a gradient here.                              | `currentColor`        |
| `--ms-inner`        | The inner layer of duo symbols, with `ms-duo`.                               | `none`                |
| `--ms-overlay`      | The level symbol's arrow.                                                    | `rgba(0, 0, 0, 0.25)` |
| `--ms-cost`         | The cost circle. The stylesheet sets it per coloured symbol, from its token. | `#beb9b2`             |
| `--ms-split-top`    | The top left half of a split cost.                                           | `#d0c6bb`             |
| `--ms-split-bottom` | The bottom right half of a split cost.                                       | `#bcdaf7`             |
| `--ms-shadow`       | The cost's shadow.                                                           | `#111`                |
| `--ms-number`       | Loyalty numbers.                                                             | `#fff`                |

```css
.my-costs .ms-cost.ms-w {
  --ms-cost: ivory;
}
```

## Credits

The glyphs are Andrew Gioia's [Mana](https://github.com/andrewgioia/mana); the package ships Mana's licence and every generated file carries a notice. Mana, tap and card type symbols are copyright Wizards of the Coast. Loyalty numbers are drawn with Mana's own numerals, so no extra font is needed. The [package README](https://github.com/Saeris/mtgkit/tree/main/packages/mana#readme) has the complete reference.
