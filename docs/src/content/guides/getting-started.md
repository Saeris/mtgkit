---
title: Getting started
description: Install mtgkit, load its stylesheets, serve the sprites and draw your first set and mana symbols.
section: Start
order: 1
---

mtgkit draws Magic: The Gathering set symbols and mana symbols as SVG. The glyphs come from Andrew Gioia's [Keyrune](https://github.com/andrewgioia/keyrune) and [Mana](https://github.com/andrewgioia/mana) fonts, converted to paths, so there is no icon font to load and every icon is a real `<svg>` element that sizes and colours like text.

## Pick your packages

There are two framework-neutral cores and one component package per framework:

| Package           | What it gives you                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `@mtgkit/keyrune` | Set symbols: icon data, a sprite sheet, standalone SVG files, a stylesheet and metadata.  |
| `@mtgkit/mana`    | Mana, cost, loyalty and card symbols, laid out the same way.                              |
| `@mtgkit/react`   | `Keyrune` and `Mana` components for React 18 and later, React Server Components included. |
| `@mtgkit/vue`     | The same components for Vue 3.4 and later, with a plugin.                                 |
| `@mtgkit/svelte`  | The same components for Svelte 5.                                                         |
| `@mtgkit/astro`   | The same components for Astro, plus an integration that serves the sprites.               |
| `@mtgkit/beleren` | Beleren, the typeface of card names, as self-hosted web fonts.                            |

Four more packages are for decklists kept as records on the AT Protocol, and stand apart from the icons: [`@mtgkit/lexicons`](/guides/lexicons/), [`@mtgkit/arena`](/guides/arena/), [`@mtgkit/formats`](/guides/formats/) and [`@mtgkit/decklist-tile`](/guides/decklist-tile/). A fifth, [`@mtgkit/scrykit`](/guides/scrykit/), is tools for Scryfall's API and data: a client for its API that keeps to its rate limits, and the dataset, a private index of Scryfall's card data for an app that looks up many cards at once. They are early, and each has its own guide.

The component packages depend on both cores, but you import the cores' stylesheets and sprites yourself, so install them alongside:

```sh
npm install @mtgkit/react @mtgkit/keyrune @mtgkit/mana
```

Swap `@mtgkit/react` for `@mtgkit/vue`, `@mtgkit/svelte` or `@mtgkit/astro`. Without a framework, the cores alone render markup with `renderToString`.

## Load the stylesheets

Import each core's stylesheet once, in your entry file or root layout. Every icon relies on it for sizes, rarity colours, cost circles and the other modifiers:

```js
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
```

Both stylesheets put their rules in one cascade layer, `mtgkit`, so any unlayered rule of yours overrides them, and their colours read theme tokens you can set on any ancestor. If your site uses layers, or an unlayered reset, read [Cascade layer](/guides/keyrune/#cascade-layer) first; the tokens are listed under [Keyrune](/guides/keyrune/#theme-tokens) and [Mana](/guides/mana/#theme-tokens).

## Serve the sprites

An icon given a code, such as `set="leg"`, is a `<use>` of a sprite sheet at `/keyrune.svg` or `/mana.svg`. Browsers only load `<use>` references from your own origin, so copy the sprites into the folder your site serves as its root:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

The Astro integration does this for you. [Serving the sprites](/guides/serving-the-sprites/) covers hashed URLs, base paths and the other options. If you only need a handful of icons known when you write the code, inline icons need no sprite at all; see [Rendering modes](/guides/rendering-modes/).

## Draw an icon

```tsx
import { Keyrune, Mana } from "@mtgkit/react";

export const CardLine = () => (
  <p>
    Mana Drain <Mana symbol="u" cost />
    <Mana symbol="u" cost /> from{" "}
    <Keyrune set="leg" rarity="uncommon" title="Legends" />
  </p>
);
```

Icons are `1em` tall (`1.3em` for a cost) and paint in `currentColor` unless a rarity or cost colours them, so they follow the surrounding text. Find any code in the [icon browser](/icons/), which also copies a ready-made snippet for each framework.

## Next

- The page for your framework: [React](/guides/react/), [Vue](/guides/vue/), [Svelte](/guides/svelte/) or [Astro](/guides/astro/).
- [Accessibility](/guides/accessibility/): when to give an icon a `title`.
- [Migrating from `@saeris/*`](/guides/migrating/) if you used the v1 packages.
