# @mtgkit/astro

Astro components for Magic: The Gathering icons, rendered as SVG on the server: `Keyrune` for set symbols from [Keyrune](https://github.com/andrewgioia/keyrune) and `Mana` for mana and card symbols from [Mana](https://github.com/andrewgioia/mana). They ship no JavaScript to the browser, and an optional integration serves the sprite sheets for you. Built on the framework-neutral cores [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana), and renders exactly the markup they do.

```sh
npm install @mtgkit/astro @mtgkit/keyrune @mtgkit/mana
```

`@mtgkit/astro` depends on both cores, but you import their stylesheets and icon data yourself, so list them as dependencies of your own (strict package managers such as pnpm only let you import direct dependencies).

> [!NOTE]
>
> The peer range is `astro >=5`. Tested on Astro 7.4 only: the package's own tests, and the packed package in a separate Astro 7.4 site (`astro build` and `astro dev`). Astro 5 and 6, and Astro 8 and later, have not been tried.

The guide at [mtgkit.dev/guides/astro](https://mtgkit.dev/guides/astro/) covers the same ground with live examples, and [mtgkit.dev/icons](https://mtgkit.dev/icons/) lists every code. The docs site itself is built with this package.

## Quick start

Add the integration, which serves the sprite sheets at `/keyrune.svg` and `/mana.svg`:

```ts
// astro.config.ts
import { defineConfig } from "astro/config";
import mtgkit from "@mtgkit/astro/integration";

export default defineConfig({
  integrations: [mtgkit()]
});
```

Load the stylesheets once, in the frontmatter of your layout (Astro bundles CSS imported there into every page that uses the layout):

```astro
---
// src/layouts/Layout.astro
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
---
```

Then use the components anywhere:

```astro
---
import { Keyrune, Mana } from "@mtgkit/astro";
---

<p>
  Mana Drain <Mana symbol="u" cost /><Mana symbol="u" cost /> from <Keyrune set="leg" rarity="uncommon" title="Legends" />
</p>
```

The set symbol renders as (whitespace added):

```html
<svg
  viewBox="0 0 896 1024"
  height="1em"
  role="img"
  aria-label="Legends"
  class="ss ss-leg ss-uncommon"
>
  <title>Legends</title>
  <use href="/keyrune.svg#ss-leg"></use>
</svg>
```

That is the markup `renderToString` from the core produces for the same props, attribute order aside.

## Two ways to render

Each component renders a code string from the sprite sheet, or icon data you import in place.

### Sprite

Pass a code (`set`, `symbol`) and the icon is a `<use>` of the sprite sheet. Nothing about the icon is in the page but a reference, and the browser caches the one sprite file, so this suits icons whose codes come from data, such as a list of cards:

```astro
{cards.map((card) => <Keyrune set={card.set} rarity={card.rarity} title={card.setName} />)}
```

Codes are case-insensitive (`LEG` works). An unknown set code draws Keyrune's default symbol and an unknown mana symbol draws nothing; neither throws.

### Inline

Pass an icon's data from the cores' `icons` entries (`ssLeg`, `ss10e`; `msW`, `ms1_2`, `msAbilityFlying`) and its paths are written into the page. No sprite to serve and no extra request; you pay for each icon once per use in the HTML. This suits a handful of fixed icons, such as a logo or a heading:

```astro
---
import { Keyrune, Mana } from "@mtgkit/astro";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { msW } from "@mtgkit/mana/icons";
---

<Keyrune icon={ssLeg} rarity="mythic" gradient />
<Mana icon={msW} cost />
```

`set`/`symbol` and `icon` exclude each other; TypeScript rejects both together. Everything else works the same in both modes.

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested.

It matters only for inline icons with a gradient (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), and only when an earlier copy can be hidden. Sprite mode is unaffected: its gradients live in the sprite.

The fix is to render `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>` (the cores' stylesheets take it out of the layout), which then is the first copy on the page; that includes the icons your islands render. Render only the family you use.

```astro
---
// src/layouts/Layout.astro
import { KeyruneDefs, ManaDefs } from "@mtgkit/astro";
---

<html lang="en">
  <body>
    <KeyruneDefs />
    <ManaDefs />
    <slot />
  </body>
</html>
```

## The integration

```ts
import mtgkit from "@mtgkit/astro/integration";

mtgkit(); // or mtgkit({ sprites: { keyrune: "/icons/keyrune.svg", mana: "/icons/mana.svg" } })
```

It is optional, and does three things:

- **In `astro dev`**, it serves the cores' sprite sheets at their URLs.
- **In `astro build`**, it writes them into the build output at the same paths, next to your pages.
- It points every sprite-mode component without a `sprite` prop at those URLs.

A file already in your `public` folder at a sprite's path (a customised sprite you served before adding the integration, say) is left alone: Astro serves and copies it as usual, the integration does neither for that family, and the log says so once per run.

| Option            | Type     | Default                    | Effect                    |
| ----------------- | -------- | -------------------------- | ------------------------- |
| `sprites.keyrune` | `string` | `keyrune.svg` under `base` | The Keyrune sprite's URL. |
| `sprites.mana`    | `string` | `mana.svg` under `base`    | The Mana sprite's URL.    |

The defaults follow your site's [`base`](https://docs.astro.build/en/reference/configuration-reference/#base): with `base: "/docs"` they are `/docs/keyrune.svg` and `/docs/mana.svg`. A URL you give is used as written (include the `base` yourself), and the integration serves it when it is a path inside the site, that is, when it starts with `base`. Any other URL, such as one on a CDN, is yours to serve; `<use>` only loads same-origin files, so a sprite on another origin will not render in sprite mode.

A sprite URL resolves in this order: the component's `sprite` prop, then the integration's `sprites`, then the core's default, `/keyrune.svg` or `/mana.svg`.

### Without the integration

The components work without it; sprite mode then needs the sprites served at `/keyrune.svg` and `/mana.svg` (or wherever your `sprite` props point). Copy them into `public`:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

If you add the integration later, it leaves these files to you.

or let Vite emit them and pass the URL:

```astro
---
import { Keyrune } from "@mtgkit/astro";
import keyruneSprite from "@mtgkit/keyrune/sprite.svg?url";
---

<Keyrune set="leg" sprite={keyruneSprite} />
```

Inline mode needs no sprite at all.

## Props

Both components take any `<svg>` attribute as well (`id`, `style`, `data-*`, `aria-*`, event attributes), and put it on the root `<svg>`. `class` and `class:list` are combined as Astro combines them on any element and added after the classes the component computes, so `class:list={["card-set", { owned }]}` works as usual. The core sees them too: `class:list={["ms-duo", { "ms-grad": graded }]}` gives an inline Mana icon its gradient, as `class` would. An attribute you pass replaces the one the component would set (`height`, say), except `class`, which is merged.

### `Keyrune`

| Prop       | Type                                                                          | Effect                                                                                             |
| ---------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `set`      | `SetCode` or any string                                                       | Sprite mode: the set's code. Autocompletes the known codes.                                        |
| `icon`     | `IconData` from `@mtgkit/keyrune/icons`                                       | Inline mode. Use instead of `set`.                                                                 |
| `sprite`   | `string`                                                                      | Sprite URL for this icon (sprite mode only).                                                       |
| `rarity`   | `common`, `uncommon`, `rare`, `mythic`, `timeshifted`, or `c`/`u`/`r`/`m`/`t` | Rarity colour.                                                                                     |
| `gradient` | `boolean`                                                                     | The rarity's gradient (common's without a rarity).                                                 |
| `foil`     | `boolean`                                                                     | The foil gradient; implies `gradient` and wins over `rarity`.                                      |
| `size`     | `2x`–`6x`                                                                     | Multiplies the font size.                                                                          |
| `fixed`    | `boolean`                                                                     | Fixed width (`ss-fw`), centred.                                                                    |
| `title`    | `string`                                                                      | Accessible name: `role="img"`, `aria-label` and a `<title>`. Without it the icon is `aria-hidden`. |

Keyrune's duo and border styles are classes, as upstream has them: `<Keyrune set="dmu" class="ss-duo ss-border" />`.

### `Mana`

| Prop      | Type                                 | Effect                                                                                                                     |
| --------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `symbol`  | `SymbolCode` or any string           | Sprite mode: the symbol's code (`w`, `2`, `wu`, `tap`, `loyalty-up`). Autocompletes the known codes.                       |
| `icon`    | `IconData` from `@mtgkit/mana/icons` | Inline mode. Use instead of `symbol`.                                                                                      |
| `sprite`  | `string`                             | Sprite URL for this icon (sprite mode only).                                                                               |
| `cost`    | `boolean`                            | The symbol as a mana cost: in a circle coloured by the symbol, split costs in two halves.                                  |
| `shadow`  | `boolean`                            | The cost's drop shadow; implies `cost`.                                                                                    |
| `half`    | `boolean`                            | The right half only, for half mana.                                                                                        |
| `loyalty` | `number`, `0`–`20`                   | The number on `loyalty-up`, `loyalty-down`, `loyalty-zero` (only 0) and `loyalty-start`. Other symbols only get the class. |
| `size`    | `2x`–`6x`                            | Multiplies the font size.                                                                                                  |
| `fixed`   | `boolean`                            | Fixed width (`ms-fw`), centred. With `cost`, a 1em pill.                                                                   |
| `title`   | `string`                             | Accessible name: `role="img"`, `aria-label` and a `<title>`. Without it the icon is `aria-hidden`.                         |

Mana's other upstream modifiers are classes too: `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-loyalty-outline`, `ms-ci ms-ci-wu`.

### `KeyruneDefs` and `ManaDefs`

The shared gradients of each family (see [Gradients in hidden content](#gradients-in-hidden-content)). No props of their own: any `<svg>` attribute goes on the root `<svg>`, with `class` and `class:list` appended to the core's class (`ss-defs`, `ms-defs`), which keeps it out of the layout.

### Colours

Icons take the text colour, so `color` and the rarity classes colour them. Every layer also reads a custom property you can set from CSS or `style`, which inherits into the sprite's `<use>`: `--ss-fill`, `--ss-stroke`, `--ss-border`, `--ss-outline`, `--ss-inner`, `--ss-highlight` for Keyrune, `--ms-fill`, `--ms-cost`, `--ms-split-top`, `--ms-split-bottom`, `--ms-shadow`, `--ms-number`, `--ms-inner` and the rest for Mana. The cores' READMEs list them all: [Keyrune](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#custom-properties), [Mana](https://github.com/Saeris/mtgkit/tree/main/packages/mana#custom-properties).

```astro
<Keyrune set="40k" class="ss-duo" style="--ss-inner: gold" />
```

## Accessibility

An icon without `title` is decorative: `aria-hidden="true"`, ignored by screen readers, which suits an icon next to text that already says what it is. Give it a `title` when the icon carries meaning on its own, such as a set symbol in a table cell: the `<svg>` gets `role="img"`, an `aria-label` and a `<title>` (which is also the tooltip). Write the title for people, not the code: `title="Legends"`, `title="one white mana"`.

## TypeScript

The components' props are exported as `KeyruneProps` and `ManaProps`: each core's props plus `HTMLAttributes<"svg">` from `astro/types`. `DefsProps` (`HTMLAttributes<"svg">`) types `KeyruneDefs` and `ManaDefs`. `set` and `symbol` autocomplete the known codes but accept any string, since codes often come from data. `astro check` reports a wrong prop, a misspelt rarity, `loyalty` given as a string, or a code and an icon together.

```ts
import type { KeyruneProps } from "@mtgkit/astro";

const props: KeyruneProps = { set: "leg", rarity: "rare", class: "card-set" };
```

The package ships its `.astro` and TypeScript source with no build step, as Astro component packages do; Astro compiles it with your site.

## In islands

Astro components render once, on the server. If an icon has to change in the browser (a set filter, a deck builder), render it inside your island with the component for that framework instead: [`@mtgkit/react`](https://github.com/Saeris/mtgkit/tree/main/packages/react), [`@mtgkit/vue`](https://github.com/Saeris/mtgkit/tree/main/packages/vue) or [`@mtgkit/svelte`](https://github.com/Saeris/mtgkit/tree/main/packages/svelte). They render the same markup from the same props and load the same sprite files, which the integration serves.

The integration configures only the Astro components. The island components default to `/keyrune.svg` and `/mana.svg` whatever your site's `base`, so if you set `base` or move the sprites, give each island the URLs the integration serves. With `base: "/docs"`:

```tsx
// React: wrap the island's icons
<SpriteProvider
  sprites={{ keyrune: "/docs/keyrune.svg", mana: "/docs/mana.svg" }}
>
  …
</SpriteProvider>
```

```ts
// Vue: in the island's setup
provideSprites({ keyrune: "/docs/keyrune.svg", mana: "/docs/mana.svg" });
```

```ts
// Svelte: in the island's <script>
setSprites({ keyrune: "/docs/keyrune.svg", mana: "/docs/mana.svg" });
```

## Licence

The components are MIT (see [`LICENSE.md`](./LICENSE.md)) and contain no artwork. The icons they draw come from the cores, which generate them from Andrew Gioia's Keyrune (icons GPL-3.0, font SIL OFL 1.1) and Mana (font SIL OFL 1.1, stylesheets MIT); see the licence sections of [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#licence) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana#licence). mtgkit is unofficial fan content, not affiliated with or endorsed by Wizards of the Coast; set symbols and mana, tap and card type symbols are Wizards of the Coast's trademarks and copyright.
