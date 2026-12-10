# @mtgkit/vue

Vue 3 components for Magic: The Gathering icons, rendered as SVG: `Keyrune` for set symbols from [Keyrune](https://github.com/andrewgioia/keyrune) and `Mana` for mana and card symbols from [Mana](https://github.com/andrewgioia/mana). They render on the server with `@vue/server-renderer`, tree-shake, and are typed for templates and TSX. Built on the framework-neutral cores [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana), and renders exactly the markup they do. Replaces `@saeris/vue-keyrune` and `@saeris/vue-mana`.

```sh
npm install @mtgkit/vue @mtgkit/keyrune @mtgkit/mana
```

`@mtgkit/vue` depends on both cores, but you import their stylesheets, icon data and sprite sheets yourself, so list them as dependencies of your own (strict package managers such as pnpm only let you import direct dependencies).

> [!NOTE]
>
> The peer range is `vue ^3.4`. Tested on Vue 3.5: server rendering, template and TSX types, bundles, and mounting, updating and hydrating in happy-dom (a simulated DOM). Vue 3.4, a real browser and Nuxt have not been tried.

The guide at [mtgkit.dev/guides/vue](https://mtgkit.dev/guides/vue/) covers the same ground with live examples, and [mtgkit.dev/icons](https://mtgkit.dev/icons/) lists every code.

## Quick start

Load the stylesheets once, in your entry file; the components rely on them for sizes, colours, costs and every other modifier:

```ts
// main.ts
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
```

Serve the sprite sheets at `/keyrune.svg` and `/mana.svg` (see [Serving the sprites](#serving-the-sprites)), or use inline icons, which need no sprite at all.

### Plugin

Registers `Keyrune` and `Mana` globally and, optionally, tells them where the sprites are:

```ts
// main.ts
import { createApp } from "vue";
import { mtgkit } from "@mtgkit/vue";
import App from "./App.vue";

createApp(App)
  .use(mtgkit, { sprites: { keyrune: "/keyrune.svg", mana: "/mana.svg" } })
  .mount("#app");
```

```vue
<template>
  <Keyrune set="leg" rarity="mythic" gradient fixed size="2x" />
  <Mana symbol="g" shadow fixed size="2x" />
</template>
```

As in v1, a component is also a plugin that registers just itself: `app.use(Keyrune)`, `app.use(Mana)`.

For Vue's language tools (Volar, `vue-tsc`) to type-check globally registered components in templates, add the package's global types once, for example in `env.d.ts`:

```ts
/// <reference types="@mtgkit/vue/global" />
```

(or `"types": ["@mtgkit/vue/global"]` in `tsconfig.json`, which also stops TypeScript from including every `@types` package on its own). Without them, a bare `<Keyrune>` in a template is reported as an unknown component under `strictTemplates`; that is deliberate, so that a project that imports the components where it uses them, and never registers them, gets the error from the type checker rather than "Failed to resolve component" at run time.

### `<script setup>`

```vue
<script setup lang="ts">
import { Keyrune, Mana } from "@mtgkit/vue";

defineProps<{ set: string; cost: string[] }>();
</script>

<template>
  <Keyrune :set="set" rarity="rare" />
  <Mana v-for="symbol in cost" :key="symbol" :symbol="symbol" cost />
</template>
```

### Local registration

```vue
<script lang="ts">
import { defineComponent } from "vue";
import { Keyrune, Mana } from "@mtgkit/vue";

export default defineComponent({
  components: { Keyrune, Mana }
});
</script>

<template>
  <Keyrune set="leg" />
  <Mana symbol="w" cost />
</template>
```

### TSX

Set up as Vue recommends (`"jsx": "preserve"` and `"jsxImportSource": "vue"` in `tsconfig.json`, and `@vitejs/plugin-vue-jsx` in Vite); v1's JSX carries over unchanged:

```tsx
import { defineComponent } from "vue";
import { Keyrune, Mana } from "@mtgkit/vue";

export default defineComponent(() => () => (
  <p>
    <Keyrune set="leg" rarity="mythic" gradient fixed size="2x" />
    <Mana symbol="g" shadow fixed size="2x" />
  </p>
));
```

## Two ways to render

Each component takes either a code or an icon's data, never both.

### Sprite

A code string (`set="leg"`, `symbol="g"`) renders a `<use>` of the sprite sheet. No icon data ships in your JavaScript, so this suits codes that arrive at run time, such as a card's set and cost from an API. Codes are case-insensitive (`LEG`, `{W}` written as `W`), and any string is accepted: an unknown set draws Keyrune's default symbol, an unknown mana symbol draws nothing.

```vue
<Keyrune :set="card.set" :rarity="card.rarity" />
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

Icon data imported from `@mtgkit/keyrune/icons` or `@mtgkit/mana/icons` renders the paths in place. Nothing to serve and no extra request; only the icons you import are bundled. Use it for icons you know at build time.

```vue
<script setup lang="ts">
import { Keyrune, Mana } from "@mtgkit/vue";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { msG } from "@mtgkit/mana/icons";
</script>

<template>
  <Keyrune :icon="ssLeg" rarity="uncommon" gradient />
  <Mana :icon="msG" cost />
</template>
```

Export names are the code with the family prefix in camel case: `ssLeg`, `ss10e`, `msW`, `ms1_2`, `msAbilityFlying`.

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested.

It matters only for inline icons with a gradient (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), and only when an earlier copy can be hidden. Sprite mode is unaffected: its gradients live in the sprite.

The fix is to render `KeyruneDefs` and `ManaDefs` once in your root component, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>` (the cores' stylesheets take it out of the layout), which then is the first copy on the page. Render only the family you use: each bundles its own core and nothing else.

```vue
<!-- App.vue -->
<script setup lang="ts">
import { KeyruneDefs, ManaDefs } from "@mtgkit/vue";
</script>

<template>
  <KeyruneDefs />
  <ManaDefs />
  <RouterView />
</template>
```

Import them where you render them: `app.use(mtgkit)` registers only `Keyrune` and `Mana`.

## Serving the sprites

Sprite mode points at `/keyrune.svg` and `/mana.svg` unless told otherwise. `<use>` only loads same-origin files, so serve them from your own origin. Either copy them into your public folder:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

or let Vite emit them with a hashed name and pass the URLs to the plugin:

```ts
import keyrune from "@mtgkit/keyrune/sprite.svg?url";
import mana from "@mtgkit/mana/sprite.svg?url";

app.use(mtgkit, { sprites: { keyrune, mana } });
```

The URL resolves, first match wins:

1. the `sprite` prop on the icon,
2. the nearest `provideSprites` above it, then the plugin's `sprites`,
3. the core's default, `/keyrune.svg` or `/mana.svg`.

`provideSprites` sets the URLs for one subtree; call it in a component's `setup`. A family it leaves out, or passes as `undefined`, keeps the URL from above. The URLs are read when the icons render, so a `reactive()` object (or getters over props) can change them later:

```vue
<script setup lang="ts">
import { provideSprites } from "@mtgkit/vue";

provideSprites({ mana: "/themes/classic/mana.svg" });
</script>
```

The plugin and `provideSprites` provide the URLs under the exported injection key `spritesKey` (an `InjectionKey<Sprites>`), if you want to `inject` them yourself.

### Nuxt

Register the plugin and the stylesheets in Nuxt's own files; the sprites go in `public/`, or come through `?url` as above (Nuxt builds with Vite). This setup is written from Nuxt's documentation and has not been run in a Nuxt app.

```ts
// plugins/mtgkit.ts
import { mtgkit } from "@mtgkit/vue";

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.use(mtgkit);
});
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  css: ["@mtgkit/keyrune/css", "@mtgkit/mana/css"]
});
```

## Props

Both components accept `class`, `style` and any other `<svg>` attribute or listener, which go on the root `<svg>`. `class` in any of Vue's forms (string, array, object) is appended after the classes the props produce.

### `Keyrune`

| Prop       | Type                                                                          | Effect                                                                                        |
| ---------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `set`      | `SetCode` or any string                                                       | Sprite mode: the set code. Required unless `icon` is given.                                   |
| `icon`     | `IconData` from `@mtgkit/keyrune/icons`                                       | Inline mode. Use instead of `set`.                                                            |
| `sprite`   | `string`                                                                      | Sprite URL for this icon (sprite mode only). See [Serving the sprites](#serving-the-sprites). |
| `rarity`   | `common`, `uncommon`, `rare`, `mythic`, `timeshifted`, or `c`/`u`/`r`/`m`/`t` | Rarity colour.                                                                                |
| `gradient` | `boolean`                                                                     | The rarity's gradient (common's without a rarity).                                            |
| `foil`     | `boolean`                                                                     | The foil gradient; implies `gradient` and wins over `rarity`.                                 |
| `size`     | `2x`, `3x`, `4x`, `5x`, `6x`                                                  | Multiplies the font size.                                                                     |
| `fixed`    | `boolean`                                                                     | Fixed width (`ss-fw`), centred.                                                               |
| `title`    | `string`                                                                      | Accessible name. See [Accessibility](#accessibility).                                         |

Duo and border styles are upstream's classes: `<Keyrune set="40k" class="ss-duo ss-border" />`. Their extra layers show in both modes.

### `Mana`

| Prop      | Type                                 | Effect                                                                                                  |
| --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `symbol`  | `SymbolCode` or any string           | Sprite mode: the symbol code. Required unless `icon` is given.                                          |
| `icon`    | `IconData` from `@mtgkit/mana/icons` | Inline mode. Use instead of `symbol`.                                                                   |
| `sprite`  | `string`                             | Sprite URL for this icon (sprite mode only).                                                            |
| `cost`    | `boolean`                            | Draws the symbol as a mana cost, in its coloured circle; hybrid costs split in two.                     |
| `shadow`  | `boolean`                            | Adds the cost's drop shadow; implies `cost`.                                                            |
| `half`    | `boolean`                            | Only the right half, for Unhinged's half costs.                                                         |
| `loyalty` | `number`                             | The number on a loyalty symbol (`loyalty-up`, `-down`, `-zero`, `-start`), a whole number from 0 to 20. |
| `size`    | `2x`, `3x`, `4x`, `5x`, `6x`         | Multiplies the font size.                                                                               |
| `fixed`   | `boolean`                            | Fixed width (`ms-fw`), centred; a fixed cost becomes a pill.                                            |
| `title`   | `string`                             | Accessible name. See [Accessibility](#accessibility).                                                   |

Bind `loyalty` as a number, `:loyalty="3"`; Vue warns about the string in `loyalty="3"` in development, and the core ignores it. Other upstream modifiers are classes: `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-loyalty-outline`, `ms-ci ms-ci-wu`.

Booleans work as bare attributes (`<Mana symbol="g" shadow />`), as they did in v1.

### `KeyruneDefs` and `ManaDefs`

The shared gradients of each family (see [Gradients in hidden content](#gradients-in-hidden-content)). No props of their own: any `<svg>` attribute goes on the root `<svg>`, with `class` appended to the core's class (`ss-defs`, `ms-defs`), which keeps it out of the layout.

### Colours

Icons take the text colour, so `color` and the rarity classes colour them. Every layer also reads a custom property you can set from CSS or `style`, which inherits into the sprite's `<use>`: `--ss-fill`, `--ss-stroke`, `--ss-border`, `--ss-outline`, `--ss-inner`, `--ss-highlight` for Keyrune, `--ms-fill`, `--ms-cost`, `--ms-split-top`, `--ms-split-bottom`, `--ms-shadow`, `--ms-number`, `--ms-inner` and the rest for Mana. The cores' READMEs list them all.

```vue
<Keyrune set="40k" class="ss-duo" :style="{ '--ss-inner': 'gold' }" />
```

## Accessibility

Without `title` an icon is decorative: `aria-hidden="true"`, ignored by screen readers. That is right beside text that already says the same thing ("Legends", "{G}").

With `title` the icon is an image with that name: `role="img"`, `aria-label` and a `<title>` child, which browsers also show as a tooltip.

```vue
<Mana symbol="g" cost title="Green mana" />
```

Give an icon a name with `title` rather than an `aria-label` attribute, which would sit beside `aria-hidden="true"`.

## Server rendering

The components use only `h()` and `provide`/`inject`, with no browser API, no lifecycle hooks and nothing random, so the same props always give the same markup, and that markup equals the cores' `renderToString` for the same props (the package's tests compare the two across every prop, in both modes). The package's tests also mount, update and hydrate the components in happy-dom (a simulated DOM, not a browser): hydration adopts the server's nodes without warnings.

Create the app with `createSSRApp` per request as usual; `app.use(mtgkit, …)` configures that app only.

## TypeScript

The package ships its types. `KeyruneProps` and `ManaProps` are unions: sprite mode (`set` or `symbol`, optional `sprite`) or inline mode (`icon`), so passing neither or both is an error. `set` and `symbol` offer every known code in autocompletion and accept any string, since codes often come from card data. `Sprites` (`{ readonly keyrune?: string | undefined; readonly mana?: string | undefined }`) and `MtgkitOptions` (`{ sprites?: Sprites | undefined }`) type the configuration, and `DefsProps` the attributes of `KeyruneDefs` and `ManaDefs`.

Globally registered components (`app.use(mtgkit)`) are typed in templates through `@mtgkit/vue/global`, which augments Vue's `GlobalComponents`; see [Plugin](#plugin). Importing `@mtgkit/vue` alone does not augment it.

With `strictTemplates`, Vue's language tools read `data-*` attributes on components as props; add `"vueCompilerOptions": { "dataAttributes": ["data-*"] }` to your `tsconfig.json` to allow them. `aria-*`, `id`, `style` and listeners are typed already.

## Migrating from `@saeris/vue-keyrune` and `@saeris/vue-mana`

One package replaces both. Every v1 prop works as before: `set`, `rarity` (full names and single letters), `size`, `gradient`, `foil` and `fixed` on `Keyrune`; `symbol`, `size`, `cost`, `shadow`, `half`, `fixed` and `loyalty` on `Mana`. Breaking changes:

- **Vue 3 only** (3.4 or later). Vue 2 is not supported. `Vue.use(Keyrune)` becomes `app.use(Keyrune)`, or `app.use(mtgkit)` for both.
- **SVG instead of the icon font.** The components render an `<svg>`, not an `<i class="ss …">`. Styles that target `i.ss` or `i.ms` need updating; `color`, `font-size` and the `ss-`/`ms-` classes work as before.
- **No `keyrune` or `mana-font` peer dependency.** Uninstall them, replace `import "keyrune"` and `import "mana-font"` with `import "@mtgkit/keyrune/css"` and `import "@mtgkit/mana/css"`, and serve the sprites (or use inline icons): see [Serving the sprites](#serving-the-sprites).
- **No UMD or unpkg build.** The package is ESM only; the `<script src="https://unpkg.com/@saeris/vue-keyrune">` global is gone. Use a bundler.
- **Decorative by default.** Icons are `aria-hidden` unless you pass the new `title`.
- **`loyalty` is a number**, as v1 declared it: bind it (`:loyalty="3"`). Numbers outside 0–20 are ignored.

New: inline icons (`icon`), `title`, the `sprite` prop, `provideSprites`, `KeyruneDefs` and `ManaDefs`, TypeScript types.

## Licence

The components are MIT (see [`LICENSE.md`](./LICENSE.md)) and contain no artwork. The icons they draw come from the cores, which generate them from Andrew Gioia's Keyrune (icons GPL-3.0, font SIL OFL 1.1) and Mana (font SIL OFL 1.1, stylesheets MIT); see the licence sections of [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#licence) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana#licence). mtgkit is unofficial fan content, not affiliated with or endorsed by Wizards of the Coast; set symbols and mana, tap and card type symbols are Wizards of the Coast's trademarks and copyright.
