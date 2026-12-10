---
title: "Migrating from @saeris/*"
description: Move from @saeris/react-keyrune, react-mana, vue-keyrune, vue-mana and typeface-beleren-bold to the mtgkit packages.
section: Concepts
order: 4
---

mtgkit replaces five `@saeris/*` packages. Each framework's two packages become one, which draws both set symbols and mana symbols.

| Before                                        | After             |
| --------------------------------------------- | ----------------- |
| `@saeris/react-keyrune`, `@saeris/react-mana` | `@mtgkit/react`   |
| `@saeris/vue-keyrune`, `@saeris/vue-mana`     | `@mtgkit/vue`     |
| `@saeris/typeface-beleren-bold`               | `@mtgkit/beleren` |

Svelte and Astro had no v1 packages; [`@mtgkit/svelte`](/guides/svelte/) and [`@mtgkit/astro`](/guides/astro/) are new.

## What stays the same

Every v1 prop works as before: `set`, `rarity` (full names and single letters), `size`, `gradient`, `foil` and `fixed` on `Keyrune`; `symbol`, `size`, `cost`, `shadow`, `half`, `fixed` and `loyalty` on `Mana`. The `ss-` and `ms-` classes mean what they meant, and `color` and `font-size` still size and colour icons.

## Step by step

1. Install the new packages and remove the old ones, together with the fonts they depended on:

   ```sh
   npm uninstall @saeris/react-keyrune @saeris/react-mana keyrune mana-font
   npm install @mtgkit/react @mtgkit/keyrune @mtgkit/mana
   ```

2. Replace the fonts' stylesheets with the cores':

   ```js
   import "@mtgkit/keyrune/css";
   import "@mtgkit/mana/css";
   ```

3. Serve the sprites, or switch to inline icons. See [Serving the sprites](/guides/serving-the-sprites/).
4. Update imports: `import { Keyrune, Mana } from "@mtgkit/react"` (or `@mtgkit/vue`).
5. Work through the breaking changes below.

## Breaking changes

- **SVG instead of the icon font.** The components render an `<svg>`, not an `<i class="ss …">`. Styles that target `i.ss`, `i.ms` or their `::before` and `::after` need updating. If you need the `<i>` classes themselves, the [CSS image mode](/guides/rendering-modes/#css-image) keeps them working without a component.
- **The stylesheets are in a cascade layer, `mtgkit`.** Your unlayered CSS now beats them regardless of specificity, so overrides that needed extra specificity or `!important` against the fonts' stylesheets no longer do. An unlayered reset reaches icons too: `svg { display: block; }` makes them block boxes. See [Cascade layer](/guides/keyrune/#cascade-layer).
- **No `keyrune` or `mana-font` dependency, and no Sass.** The React v1 packages imported Keyrune's Sass, so your bundler needed a Sass loader; that is gone.
- **Decorative by default, and no automatic tooltip.** v1 gave every icon a title with the set's name. Now an icon has no name or tooltip unless you pass `title`, and is `aria-hidden` without one. See [Accessibility](/guides/accessibility/).
- **`loyalty` is a number** from 0 to 20 (`loyalty={3}`, `:loyalty="3"` in Vue); strings and other numbers are ignored. The number is drawn in the SVG, not with a font.
- **Unknown set codes draw Keyrune's default glyph**, as the font does, instead of an empty element. Unknown mana symbols draw nothing.
- **ESM only.** No CommonJS, and no UMD or unpkg build of the Vue packages; use a bundler.

### React

- **React 18 or later.** v1 targeted React 16.
- **`sets`, `rarities` and `sizes` are no longer exported** from the component package. Import them from `@mtgkit/keyrune`. `sets` is now an array of `{ code, name, category, … }` objects rather than an object mapping codes to names; `Object.fromEntries(sets.map(({ code, name }) => [code, name]))` gives the old shape.

### Vue

- **Vue 3 only** (3.4 or later). `Vue.use(Keyrune)` becomes `app.use(Keyrune)`, or `app.use(mtgkit)` for both components.
- Replace `import "keyrune"` and `import "mana-font"` with the cores' stylesheets.

### Beleren

The fonts are the same; the family names change. See [`@mtgkit/beleren`](/guides/beleren/#migrating-from-saeristypeface-beleren-bold).

## What is new

Inline icons (`icon`), `title`, the `sprite` prop and sprite configuration for each framework, TypeScript types, refs and React Server Components support in React, and the [icon browser](/icons/) on this site.
