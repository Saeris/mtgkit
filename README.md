<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Saeris/mtgkit/main/docs/public/logo-dark.svg">
    <img alt="MTGKit" src="https://raw.githubusercontent.com/Saeris/mtgkit/main/docs/public/logo-light.svg">
  </picture>
</p>

<div align="center">

[![CI status][ci_badge]][ci]
[![Code licence: MIT][license_badge]][license]

Magic: The Gathering set, mana and card symbols as SVG, for React, Vue, Svelte, Astro and plain HTML.

</div>

---

mtgkit turns Andrew Gioia's [Keyrune][keyrune] (set symbols) and [Mana][mana] (mana, cost, loyalty and card symbols) icon fonts into SVG: icon data you import one icon at a time, a sprite sheet, one SVG file per icon, a stylesheet and metadata, with `Keyrune` and `Mana` components for React, Vue, Svelte and Astro that all render the same markup. There is no icon font to load, every icon is a real `<svg>` that sizes and colours like text, and the upstream class names (`ss-leg`, `ms-cost`) still work. The repository also holds the Beleren typeface as a self-hosted font package, the docs site and a Figma plugin.

mtgkit is unofficial fan content. It is not affiliated with, endorsed, sponsored or approved by Wizards of the Coast. Magic: The Gathering, its set symbols and its mana, tap and card type symbols are trademarks and copyright of Wizards of the Coast LLC.

---

## 📦 Packages

### Icons

The framework-neutral cores. Each holds one upstream icon family and versions independently of the other.

| Package                          | Version                                  | What it is                                                                                                            |
| -------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| [`@mtgkit/keyrune`][pkg_keyrune] | [![npm][npm_keyrune_badge]][npm_keyrune] | Set symbols from Keyrune 3.19.0: icon data, sprite sheet, per-icon SVG files, stylesheet, metadata, `renderToString`. |
| [`@mtgkit/mana`][pkg_mana]       | [![npm][npm_mana_badge]][npm_mana]       | Mana, cost, loyalty and card symbols from Mana 1.18.0, laid out the same way.                                         |

### Components

One package per framework, each exporting `Keyrune` and `Mana`. They depend on both cores; in React, Vue and Svelte a bundle that uses only one of the two components carries nothing of the other family (the packages' tests check this).

| Package                        | Version                                | What it is                                                                                                                                |
| ------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`@mtgkit/react`][pkg_react]   | [![npm][npm_react_badge]][npm_react]   | React components, with a `SpriteProvider` and a React Server Components entry. Replaces `@saeris/react-keyrune` and `@saeris/react-mana`. |
| [`@mtgkit/vue`][pkg_vue]       | [![npm][npm_vue_badge]][npm_vue]       | Vue 3 components and an `app.use()` plugin. Replaces `@saeris/vue-keyrune` and `@saeris/vue-mana`.                                        |
| [`@mtgkit/svelte`][pkg_svelte] | [![npm][npm_svelte_badge]][npm_svelte] | Svelte 5 components, with `setSprites` for the sprite URLs.                                                                               |
| [`@mtgkit/astro`][pkg_astro]   | [![npm][npm_astro_badge]][npm_astro]   | Astro components and an integration that serves the sprite sheets.                                                                        |

### Font

| Package                          | Version                                  | What it is                                                                                                                                |
| -------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`@mtgkit/beleren`][pkg_beleren] | [![npm][npm_beleren_badge]][npm_beleren] | Beleren Bold and Beleren Small Caps Bold as WOFF2 and WOFF, laid out like a Fontsource package. Replaces `@saeris/typeface-beleren-bold`. |

### Decks

For decklists kept as records on the [AT Protocol](https://atproto.com). These are early: the deck record's lexicon is under a test namespace while it is tried in [Upkeep](./apps/upkeep), the app built on them.

| Package                                      | Version                                              | What it is                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`@mtgkit/lexicons`][pkg_lexicons]           | [![npm][npm_lexicons_badge]][npm_lexicons]           | The deck record's lexicon, as Valibot schemas and as Lexicon documents.                                              |
| [`@mtgkit/arena`][pkg_arena]                 | [![npm][npm_arena_badge]][npm_arena]                 | MTG Arena's decklist text: read, linted and written, and translated to and from deck records.                        |
| [`@mtgkit/formats`][pkg_formats]             | [![npm][npm_formats_badge]][npm_formats]             | Which formats a decklist is legal in, and why not, from Scryfall's legalities and each format's deck-building rules. |
| [`@mtgkit/decklist-tile`][pkg_decklist-tile] | [![npm][npm_decklist-tile_badge]][npm_decklist-tile] | Decks on a PDS, the card data they need from Scryfall, what a view of a deck shows, and a Web Tile that shares one.  |
| [`@mtgkit/scrykit`][pkg_scrykit]             | [![npm][npm_scrykit_badge]][npm_scrykit]             | Tools for Scryfall's API and data, in layers. So far the dataset: a private index of its card data, kept in R2.      |

> [!NOTE]
>
> Tested on React 19.3 and 18.3, Vue 3.5, Svelte 5.60 and Astro 7.4. The peer ranges are wider than that (React `>=18`, Vue `^3.4`, Svelte `^5`, Astro `>=5`); each package's README says what was and was not tried. Set symbols were compared with the Keyrune font in Chromium and Firefox, mana symbols with the Mana font in Chromium; Safari has not been tested.

## 🔧 Usage

Every framework follows the same three steps: install the component package with both cores, load the cores' stylesheets once, and serve the sprite sheets (or pass icon data instead, which needs no sprite).

### Sprite or inline

A code string (`set="leg"`, `symbol="u"`) renders a `<use>` of a sprite sheet: one cached file for every icon and no icon data in your JavaScript, which suits codes that come from card data. Icon data imported from the cores' `icons` entries (`ssLeg`, `msU`) renders the paths in place: nothing to serve, and the bundle keeps only the icons you import.

Sprite mode loads `/keyrune.svg` and `/mana.svg` from your own origin, because `<use>` only loads same-origin files. Copy them into your public folder, or point the components at a URL your bundler emits (each package's README shows how):

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

### React

```sh
npm install @mtgkit/react @mtgkit/keyrune @mtgkit/mana
```

```tsx
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
import { Keyrune, Mana } from "@mtgkit/react";

export const ManaDrain = () => (
  <p>
    Mana Drain <Mana symbol="u" cost />
    <Mana symbol="u" cost />{" "}
    <Keyrune set="leg" rarity="uncommon" title="Legends" />
  </p>
);
```

### Vue

```sh
npm install @mtgkit/vue @mtgkit/keyrune @mtgkit/mana
```

```ts
// main.ts
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
import { createApp } from "vue";
import { mtgkit } from "@mtgkit/vue";
import App from "./App.vue";

createApp(App).use(mtgkit).mount("#app");
```

```vue
<template>
  <p>
    Mana Drain <Mana symbol="u" cost /><Mana symbol="u" cost />
    <Keyrune set="leg" rarity="uncommon" title="Legends" />
  </p>
</template>
```

### Svelte

```sh
npm install @mtgkit/svelte @mtgkit/keyrune @mtgkit/mana
```

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import "@mtgkit/keyrune/css";
  import "@mtgkit/mana/css";

  let { children } = $props();
</script>

{@render children()}
```

```svelte
<script lang="ts">
  import { Keyrune, Mana } from "@mtgkit/svelte";
</script>

<p>
  Mana Drain <Mana symbol="u" cost /><Mana symbol="u" cost />
  <Keyrune set="leg" rarity="uncommon" title="Legends" />
</p>
```

### Astro

```sh
npm install @mtgkit/astro @mtgkit/keyrune @mtgkit/mana
```

The integration serves the sprite sheets in `astro dev` and writes them into the build, so there is nothing to copy:

```ts
// astro.config.ts
import { defineConfig } from "astro/config";
import mtgkit from "@mtgkit/astro/integration";

export default defineConfig({
  integrations: [mtgkit()]
});
```

```astro
---
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
import { Keyrune, Mana } from "@mtgkit/astro";
---

<p>
  Mana Drain <Mana symbol="u" cost /><Mana symbol="u" cost />
  <Keyrune set="leg" rarity="uncommon" title="Legends" />
</p>
```

### HTML and CSS

Without a framework, the cores' stylesheets draw icons from classes, as the upstream fonts do. `icons.css` points at the sprite beside it with a relative URL (`url(sprite.svg#ss-leg-view)`): a bundler that processes CSS `url()`s, as Vite does, emits the sprite for you; if you copy the stylesheet by hand, copy `sprite.svg` next to it.

```js
import "@mtgkit/keyrune/css";
import "@mtgkit/keyrune/icons.css";
import "@mtgkit/mana/css";
import "@mtgkit/mana/icons.css";
```

```html
<p>
  Mana Drain <i class="ms ms-u ms-cost"></i><i class="ms ms-u ms-cost"></i>
  <i class="ss ss-leg ss-uncommon"></i>
</p>
```

In this mode each icon has one paint, so multi-colour layers (duo and border set symbols, the snow cost's halo) show as one colour. From JavaScript, `renderToString` from either core returns the same `<svg>` markup the components render.

## 📖 Documentation

[mtgkit.dev][docs] has an icon browser for both families (search, every style option, copy the component code or the SVG, download SVG or PNG) and guides for each framework, the rendering modes, serving the sprites, accessibility and migrating from the `@saeris/*` packages. Each package's README is its reference.

The [Figma plugin][figma] places any icon as named, recolourable vectors in Figma Design, FigJam and Slides. It is not on the Figma Community yet.

## 🤝 Contributing

The project uses [Vite+][viteplus] (`vp`) on Yarn 4 workspaces and [Bumpy][bumpy] for versioning and release.

```sh
vp install        # install dependencies
vp run build      # build every workspace, in dependency order
vp check          # format, lint and type-check
vp test           # run every workspace's tests
yarn bumpy add    # create a bump file for your change
```

[`CONTRIBUTING.md`](./CONTRIBUTING.md) covers the repository's layout, the icon pipeline, syncing with upstream releases, tests and releases.

## 📣 Acknowledgements

- [Andrew Gioia][gioia] drew and maintains [Keyrune][keyrune] and [Mana][mana], whose glyphs, layouts and colours every icon here is generated from. Thank you to him and to both projects' contributors.
- [Scryfall](https://scryfall.com/sets) provides the set names and release dates in `@mtgkit/keyrune`'s metadata.
- [Fontsource](https://fontsource.org) is the layout `@mtgkit/beleren` follows, and [react-icons](https://react-icons.github.io/react-icons/) and [Phosphor Icons](https://phosphoricons.com) are the models for the docs site's icon browser.
- [Wizards of the Coast](https://magic.wizards.com) makes the game these symbols belong to.

## 🥂 License

The code in this repository is released under the [MIT license][license] © [Drake Costa][personal-website].

The icon artwork and the fonts are not covered by that licence. Set symbol glyphs come from Keyrune (GPL-3.0 for its icons, SIL OFL 1.1 for its font), mana symbol glyphs from Mana (SIL OFL 1.1 for its font, MIT for its stylesheets), and Beleren is Wizards of the Coast's typeface. [`LICENSE.md`][license] lists what each package ships and where its notices are.

[ci_badge]: https://github.com/Saeris/mtgkit/actions/workflows/ci.yml/badge.svg
[ci]: https://github.com/Saeris/mtgkit/actions/workflows/ci.yml
[license_badge]: https://img.shields.io/badge/code_licence-MIT-blue.svg
[license]: ./LICENSE.md
[docs]: https://mtgkit.dev
[figma]: ./plugins/figma
[pkg_keyrune]: ./packages/keyrune
[pkg_mana]: ./packages/mana
[pkg_react]: ./packages/react
[pkg_vue]: ./packages/vue
[pkg_svelte]: ./packages/svelte
[pkg_astro]: ./packages/astro
[pkg_beleren]: ./packages/beleren
[pkg_lexicons]: ./packages/lexicons
[pkg_arena]: ./packages/arena
[pkg_formats]: ./packages/formats
[pkg_decklist-tile]: ./packages/decklist-tile
[pkg_scrykit]: ./packages/scrykit
[npm_keyrune_badge]: https://img.shields.io/npm/v/@mtgkit/keyrune.svg?style=flat
[npm_keyrune]: https://www.npmjs.com/package/@mtgkit/keyrune
[npm_mana_badge]: https://img.shields.io/npm/v/@mtgkit/mana.svg?style=flat
[npm_mana]: https://www.npmjs.com/package/@mtgkit/mana
[npm_react_badge]: https://img.shields.io/npm/v/@mtgkit/react.svg?style=flat
[npm_react]: https://www.npmjs.com/package/@mtgkit/react
[npm_vue_badge]: https://img.shields.io/npm/v/@mtgkit/vue.svg?style=flat
[npm_vue]: https://www.npmjs.com/package/@mtgkit/vue
[npm_svelte_badge]: https://img.shields.io/npm/v/@mtgkit/svelte.svg?style=flat
[npm_svelte]: https://www.npmjs.com/package/@mtgkit/svelte
[npm_astro_badge]: https://img.shields.io/npm/v/@mtgkit/astro.svg?style=flat
[npm_astro]: https://www.npmjs.com/package/@mtgkit/astro
[npm_beleren_badge]: https://img.shields.io/npm/v/@mtgkit/beleren.svg?style=flat
[npm_beleren]: https://www.npmjs.com/package/@mtgkit/beleren
[npm_lexicons_badge]: https://img.shields.io/npm/v/@mtgkit/lexicons.svg?style=flat
[npm_lexicons]: https://www.npmjs.com/package/@mtgkit/lexicons
[npm_arena_badge]: https://img.shields.io/npm/v/@mtgkit/arena.svg?style=flat
[npm_arena]: https://www.npmjs.com/package/@mtgkit/arena
[npm_formats_badge]: https://img.shields.io/npm/v/@mtgkit/formats.svg?style=flat
[npm_formats]: https://www.npmjs.com/package/@mtgkit/formats
[npm_decklist-tile_badge]: https://img.shields.io/npm/v/@mtgkit/decklist-tile.svg?style=flat
[npm_decklist-tile]: https://www.npmjs.com/package/@mtgkit/decklist-tile
[npm_scrykit_badge]: https://img.shields.io/npm/v/@mtgkit/scrykit.svg?style=flat
[npm_scrykit]: https://www.npmjs.com/package/@mtgkit/scrykit
[keyrune]: https://github.com/andrewgioia/keyrune
[mana]: https://github.com/andrewgioia/mana
[gioia]: https://github.com/andrewgioia
[viteplus]: https://viteplus.dev/
[bumpy]: https://bumpy.varlock.dev/
[personal-website]: https://saeris.gg
