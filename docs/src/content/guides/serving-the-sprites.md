---
title: Serving the sprites
description: Put keyrune.svg and mana.svg where sprite-mode icons can load them, with fixed URLs, hashed URLs or a base path.
section: Concepts
order: 2
---

Sprite-mode icons point at `/keyrune.svg` and `/mana.svg` unless told otherwise. Browsers only load `<use>` references from the page's own origin, so the sprites have to be served by your site, not by a CDN on another host. Inline icons need no sprite at all.

## Copy them into your public folder

The simplest way, and the only one that needs no configuration:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

Use `static/` in SvelteKit. Re-copy after upgrading the packages, or run the copy in a `postinstall` or build script so the sprites always match the installed version.

## Let the bundler emit them

With Vite, importing a sprite with `?url` emits it under a hashed name and gives you its URL. Then tell the components where it is, once for the whole app:

| Package          | Where the URLs go                                               |
| ---------------- | --------------------------------------------------------------- |
| `@mtgkit/react`  | `<SpriteProvider sprites={{ keyrune, mana }}>`                  |
| `@mtgkit/vue`    | `app.use(mtgkit, { sprites: { keyrune, mana } })`               |
| `@mtgkit/svelte` | `setSprites({ keyrune, mana })` in the root layout              |
| `@mtgkit/astro`  | `mtgkit({ sprites: { … } })`, or let the integration serve them |
| a core           | the `sprite` prop of `renderToString`                           |

```ts
import keyrune from "@mtgkit/keyrune/sprite.svg?url";
import mana from "@mtgkit/mana/sprite.svg?url";
```

Hashed names can be cached forever, since a new version gets a new name.

Everywhere, the URL resolves in the same order: the icon's own `sprite` prop first, then the nearest configuration above it, then the default.

## Astro

The `@mtgkit/astro` integration serves the sprites in `astro dev` and writes them into the build, at `keyrune.svg` and `mana.svg` under your `base`. See [Astro](/guides/astro/).

## Caching

The sprites are about 470 KB (Keyrune) and 660 KB (Mana) uncompressed and compress well. A page downloads each one once, the first time it draws an icon of that family, and every icon after that comes from the cached file. If the URL is fixed (`/keyrune.svg`), give it a cache lifetime that suits how often you upgrade; with hashed URLs, cache them as immutable.

## The sprite as an image

Each icon also has a `<view>` in the sprite, so the sprite works as an image for a single icon:

```html
<img src="/keyrune.svg#ss-leg-view" alt="Legends" />
```

An image cannot be styled from the page, so it shows the icon's default paints. The standalone files in `@mtgkit/keyrune/svg/` and `@mtgkit/mana/svg/` are another option for images and design tools.
