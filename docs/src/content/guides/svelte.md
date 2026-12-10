---
title: Svelte
description: Keyrune and Mana components for Svelte 5, with setSprites for the sprite URLs and notes for SvelteKit.
section: Packages
order: 5
---

`@mtgkit/svelte` gives you `Keyrune` and `Mana` components for Svelte 5. They were tested on Svelte 5.60: server rendering, client updates and hydration (in happy-dom), types (svelte-check against the built package) and bundles. Earlier Svelte 5 releases and a full SvelteKit app have not been tried; the SvelteKit setup below follows SvelteKit's conventions and is expected to work.

```sh
npm install @mtgkit/svelte @mtgkit/keyrune @mtgkit/mana
```

List the cores as dependencies of your own: you import their stylesheets and sprites yourself.

## Set up

Load the stylesheets once. In SvelteKit, the root layout is the place:

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import "@mtgkit/keyrune/css";
  import "@mtgkit/mana/css";

  let { children } = $props();
</script>

{@render children()}
```

Serve the sprites at `/keyrune.svg` and `/mana.svg` by copying them into SvelteKit's `static` folder:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg static/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg static/mana.svg
```

## Use

```svelte
<script lang="ts">
  import { Keyrune, Mana } from "@mtgkit/svelte";

  let { card }: { card: { set: string; cost: string[] } } = $props();
</script>

<Keyrune set={card.set} rarity="rare" title="Legends" />

{#each card.cost as symbol}
  <Mana {symbol} cost shadow />
{/each}
<Mana symbol="loyalty-up" loyalty={3} />
```

Both components accept `class`, `style` and any other `<svg>` attribute or event handler. `class` takes anything Svelte's `class` attribute does (a string, an array, an object) and is appended after the classes the props produce: `class={{ "ms-duo": duo }}`.

Inline mode takes icon data instead of a code and needs no sprite:

```svelte
<script lang="ts">
  import { Keyrune } from "@mtgkit/svelte";
  import { ssLeg } from "@mtgkit/keyrune/icons";
</script>

<Keyrune icon={ssLeg} rarity="mythic" />
```

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested. Sprite mode is unaffected: its gradients live in the sprite.

If a page can hide an inline gradient icon (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), render `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>`, which then is the first copy on the page.

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import { KeyruneDefs, ManaDefs } from "@mtgkit/svelte";

  let { children } = $props();
</script>

<KeyruneDefs />
<ManaDefs />
{@render children()}
```

## Sprite URLs

Let Vite emit the sprites under hashed names (and your base path) and hand the URLs to `setSprites` in the root layout:

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import "@mtgkit/keyrune/css";
  import "@mtgkit/mana/css";
  import keyrune from "@mtgkit/keyrune/sprite.svg?url";
  import mana from "@mtgkit/mana/sprite.svg?url";
  import { setSprites } from "@mtgkit/svelte";

  let { children } = $props();

  setSprites({ keyrune, mana });
</script>

{@render children()}
```

`setSprites` uses Svelte's context, so call it while a component initialises; it applies to that component's children. A nested call replaces the families it names and keeps the others. `getSprites()` returns the URLs in effect. The URL resolves in this order: the icon's `sprite` prop, the nearest `setSprites`, then the default.

Nothing is kept at module level, so concurrent server requests never see each other's URLs, and hydration adopts the server's markup without re-creating nodes (tested in happy-dom against markup from a Vite SSR server).

`bind:this` on a component gives the component, not its element; to get the `<svg>` element, bind `ref` instead: `<Keyrune set="leg" bind:ref={svg} />`. It is `undefined` until the component mounts, and on the server.

The [package README](https://github.com/Saeris/mtgkit/tree/main/packages/svelte#readme) has the complete reference.
