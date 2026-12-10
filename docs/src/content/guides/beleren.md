---
title: "@mtgkit/beleren"
description: Beleren, the typeface of Magic card names, as self-hosted web fonts laid out like a Fontsource package.
section: Packages
order: 7
---

Beleren is the typeface of Magic: The Gathering's card names. `@mtgkit/beleren` packages it as web fonts you host yourself, laid out the way [Fontsource](https://fontsource.org) lays out its packages. The headings on this site are set in it.

```sh
npm install @mtgkit/beleren
```

This is an unofficial package. The fonts are copyright of Wizards of the Coast, were extracted from Magic: The Gathering's official website, and are published for non-commercial use with no support. Only the package's CSS, metadata and build scripts are MIT licensed; read the [package licence](https://github.com/Saeris/mtgkit/tree/main/packages/beleren#licence) before you use the fonts.

## Use

Import the stylesheet once, in your app's entry point or layout. The default import loads Beleren Bold:

```js
import "@mtgkit/beleren";
```

Then name the family in your CSS:

```css
h1 {
  font-family: "Beleren", serif;
}
```

Beleren Small Caps is its own family, with an upright and an italic style. Load the faces you use:

```js
import "@mtgkit/beleren/small-caps";
import "@mtgkit/beleren/small-caps-700-italic.css";
```

```css
.type-line {
  font-family: "Beleren Small Caps", serif;
}
```

Every face is weight 700, the only weight the fonts come in. Each `@font-face` uses `font-display: swap` and a `unicode-range` of exactly the characters the font draws.

Without a bundler, copy a stylesheet and the `files` folder beside it into your site and link the stylesheet, or link it from a CDN that mirrors npm.

## With Astro's font API

Astro can load the files directly, preload them and generate a metric-matched fallback so the text does not shift when the font arrives. This site does it like this:

```ts
// astro.config.ts
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Beleren",
      cssVariable: "--font-beleren",
      fallbacks: ["Georgia", "serif"],
      options: {
        variants: [
          {
            weight: 700,
            style: "normal",
            src: [
              "@mtgkit/beleren/files/beleren-latin-700-normal.woff2",
              "@mtgkit/beleren/files/beleren-latin-700-normal.woff"
            ]
          }
        ]
      }
    }
  ]
});
```

Then add `<Font cssVariable="--font-beleren" preload />` (from `astro:assets`) to your layout's `<head>` and use `var(--font-beleren)` in your CSS.

## Migrating from `@saeris/typeface-beleren-bold`

The fonts are the same (version 1.200). The old package loaded all three faces under three family names from one stylesheet; now each family has its own name and you import the faces you use:

| Old family                     | New family and style                       | Import                                      |
| ------------------------------ | ------------------------------------------ | ------------------------------------------- |
| `Beleren Bold`                 | `Beleren`                                  | `@mtgkit/beleren`                           |
| `Beleren SmallCaps Bold`       | `Beleren Small Caps`                       | `@mtgkit/beleren/small-caps`                |
| `Beleren SmallCaps BoldItalic` | `Beleren Small Caps`, `font-style: italic` | `@mtgkit/beleren/small-caps-700-italic.css` |

The TTF and SVG font formats are gone; WOFF2 and WOFF cover every browser in use.
