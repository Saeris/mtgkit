---
title: Vue
description: Keyrune and Mana components for Vue 3, with a plugin that registers them and sets the sprite URLs, and notes for Nuxt.
section: Packages
order: 4
---

`@mtgkit/vue` gives you `Keyrune` and `Mana` components for Vue 3.4 and later. They were tested on Vue 3.5: server rendering, template and TSX types, bundles, and mounting, updating and hydrating in happy-dom (a simulated DOM). Vue 3.4, a real browser and Nuxt have not been tried.

```sh
npm install @mtgkit/vue @mtgkit/keyrune @mtgkit/mana
```

List the cores as dependencies of your own: you import their stylesheets and sprites yourself.

## Set up

Load the stylesheets once, in your entry file, and register the plugin, which makes `Keyrune` and `Mana` global components and can tell them where the sprites are:

```ts
// main.ts
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
import { createApp } from "vue";
import { mtgkit } from "@mtgkit/vue";
import App from "./App.vue";

createApp(App).use(mtgkit).mount("#app");
```

As in v1, each component is also a plugin that registers only itself: `app.use(Keyrune)`. Or skip the plugin and import the components where you use them.

Serve the sprites at `/keyrune.svg` and `/mana.svg` by copying them into `public/`:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

## Use

```vue
<script setup lang="ts">
import { Keyrune, Mana } from "@mtgkit/vue";

defineProps<{ set: string; cost: string[] }>();
</script>

<template>
  <Keyrune :set="set" rarity="rare" />
  <Mana v-for="symbol in cost" :key="symbol" :symbol="symbol" cost />
  <Mana symbol="loyalty-up" :loyalty="3" />
</template>
```

`loyalty` is a number, so bind it. Both components accept `class` in any of Vue's forms, `style` and any other `<svg>` attribute or listener; `class` is appended after the classes the props produce, so `class="ss-duo ss-border"` works.

Inline mode takes icon data instead of a code and needs no sprite:

```vue
<script setup lang="ts">
import { Keyrune } from "@mtgkit/vue";
import { ssLeg } from "@mtgkit/keyrune/icons";
</script>

<template>
  <Keyrune :icon="ssLeg" rarity="mythic" />
</template>
```

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested. Sprite mode is unaffected: its gradients live in the sprite.

If a page can hide an inline gradient icon (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), render `KeyruneDefs` and `ManaDefs` once in your root component, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>`, which then is the first copy on the page.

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

## Sprite URLs

Let Vite emit the sprites under hashed names and pass the URLs to the plugin:

```ts
import keyrune from "@mtgkit/keyrune/sprite.svg?url";
import mana from "@mtgkit/mana/sprite.svg?url";

app.use(mtgkit, { sprites: { keyrune, mana } });
```

`provideSprites(sprites)`, called in a component's `setup`, sets the URLs for that subtree; families it leaves out keep the URL from above. The URLs are read when the icons render, so a `reactive()` object (or getters over props) can change them later. The URL resolves in this order: the icon's `sprite` prop, the nearest `provideSprites`, the plugin's `sprites`, then the default.

## Nuxt

Register the plugin and the stylesheets in Nuxt's own files. The sprites go in `public/`, or come through `?url` as above (Nuxt builds with Vite). This setup is written from Nuxt's documentation and has not been run in a Nuxt app, so treat it as a starting point.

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

The components render the same markup from the same props on the server and the client; the package's tests server-render them and hydrate the result in happy-dom without warnings, so Nuxt's server rendering should need nothing extra. The [package README](https://github.com/Saeris/mtgkit/tree/main/packages/vue#readme) has the complete reference, TSX and strict template typing included.
