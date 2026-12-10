---
title: Astro
description: Keyrune and Mana components for Astro, and an integration that serves the sprite sheets in dev and writes them into the build.
section: Packages
order: 6
---

`@mtgkit/astro` gives you `Keyrune` and `Mana` Astro components and an optional integration that serves the sprites. It was tested on Astro 7.4 only (the package's own tests, and the packed package in a separate site, built and in dev); Astro 5, 6 and 8 have not been tried. This site is built with it.

```sh
npm install @mtgkit/astro @mtgkit/keyrune @mtgkit/mana
```

## Set up

Add the integration. It serves the sprite sheets at `/keyrune.svg` and `/mana.svg` in `astro dev`, writes them into the build output in `astro build`, and points every sprite-mode component at them:

```ts
// astro.config.ts
import { defineConfig } from "astro/config";
import mtgkit from "@mtgkit/astro/integration";

export default defineConfig({
  integrations: [mtgkit()]
});
```

Load the stylesheets once, in the frontmatter of your layout:

```astro
---
// src/layouts/Layout.astro
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
---
```

## Use

```astro
---
import { Keyrune, Mana } from "@mtgkit/astro";
---

<p>
  Mana Drain <Mana symbol="u" cost /><Mana symbol="u" cost /> from
  <Keyrune set="leg" rarity="uncommon" title="Legends" />
</p>
```

Inline mode takes icon data instead of a code and needs no sprite:

```astro
---
import { Keyrune, Mana } from "@mtgkit/astro";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { msW } from "@mtgkit/mana/icons";
---

<Keyrune icon={ssLeg} rarity="mythic" />
<Mana icon={msW} cost />
```

Both components take any `<svg>` attribute as well, and put it on the root `<svg>`. `class` and `class:list` are added after the classes the component computes, so `class:list={["card-set", { owned }]}` works as on any element. `loyalty` is a number: `<Mana symbol="loyalty-up" loyalty={3} />`.

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested. Sprite mode is unaffected: its gradients live in the sprite.

If a page can hide an inline gradient icon (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), render `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>`, which then is the first copy on the page.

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

That includes the icons your islands render.

## Sprite URLs

| Option            | Default                    | Effect                    |
| ----------------- | -------------------------- | ------------------------- |
| `sprites.keyrune` | `keyrune.svg` under `base` | The Keyrune sprite's URL. |
| `sprites.mana`    | `mana.svg` under `base`    | The Mana sprite's URL.    |

```ts
mtgkit({ sprites: { keyrune: "/icons/keyrune.svg", mana: "/icons/mana.svg" } });
```

The defaults follow your site's `base`: with `base: "/docs"` they are `/docs/keyrune.svg` and `/docs/mana.svg`. A URL you give is used as written, and the integration serves it when it is a path inside the site. A URL on another origin is yours to serve, and will not render in sprite mode, because `<use>` only loads same-origin files.

The components work without the integration too: copy the sprites into `public/`, or import one with `?url` and pass it as the `sprite` prop. A file already in `public/` at a sprite's path (a customised sprite, say) is left alone by the integration: Astro serves and copies it as usual, and the log says so once per run.

## In islands

Astro components render once, on the server. If an icon has to change in the browser, render it inside your island with that framework's package instead: [React](/guides/react/), [Vue](/guides/vue/) or [Svelte](/guides/svelte/). They render the same markup from the same props and load the same sprite files, so the integration still serves those; its `sprites` option only reaches the Astro components, so give the island components moved URLs through their own configuration.

`astro check` reports a wrong prop, a misspelt rarity, `loyalty` given as a string, or a code and an icon together. The [package README](https://github.com/Saeris/mtgkit/tree/main/packages/astro#readme) has the complete reference.
