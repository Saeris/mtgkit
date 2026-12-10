# @mtgkit/beleren

Beleren, the typeface of Magic: The Gathering's card names, as web fonts you host yourself. The package is laid out the way [Fontsource](https://fontsource.org) lays out its packages, so you use it the way you use any `@fontsource/*` font. It replaces `@saeris/typeface-beleren-bold`. The guide is at [mtgkit.dev/guides/beleren](https://mtgkit.dev/guides/beleren/); the [mtgkit](https://github.com/Saeris/mtgkit) repository also has the set and mana symbol packages.

This is an unofficial package. The fonts belong to Wizards of the Coast and are published here for non-commercial use; read [the licence](#licence) before you use them.

```sh
npm install @mtgkit/beleren
```

## Usage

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

Beleren Small Caps is its own family, as the fonts name it, with an upright and an italic style. Load the faces you use:

```js
import "@mtgkit/beleren/small-caps"; // Beleren Small Caps Bold
import "@mtgkit/beleren/small-caps-700-italic.css"; // Beleren Small Caps Bold Italic
```

```css
.type-line {
  font-family: "Beleren Small Caps", serif;
}
.flavor {
  font-family: "Beleren Small Caps", serif;
  font-style: italic;
}
```

Every face is weight 700, the only weight the fonts come in. A browser uses it for any `font-weight` you set on the family.

### CSS `@import`

With a bundler or PostCSS setup that resolves packages:

```css
@import "@mtgkit/beleren";
@import "@mtgkit/beleren/small-caps.css";
```

### Plain HTML

Copy a stylesheet and the `files` folder beside it into your site, keeping the relative path, and link the stylesheet:

```html
<link rel="stylesheet" href="/fonts/beleren/index.css" />
```

Or link it from a CDN that mirrors npm, such as jsDelivr (`https://cdn.jsdelivr.net/npm/@mtgkit/beleren/index.css`).

### Astro

Import the stylesheet in a layout's frontmatter and Astro bundles the CSS and font files with your site:

```astro
---
import "@mtgkit/beleren";
---
```

## Files

| Family               | Style  | Weight | Stylesheets                            | Font files                                                 |
| -------------------- | ------ | ------ | -------------------------------------- | ---------------------------------------------------------- |
| `Beleren`            | normal | 700    | `index.css`, `700.css`                 | `files/beleren-latin-700-normal.woff2`, `.woff`            |
| `Beleren Small Caps` | normal | 700    | `small-caps.css`, `small-caps-700.css` | `files/beleren-small-caps-latin-700-normal.woff2`, `.woff` |
| `Beleren Small Caps` | italic | 700    | `small-caps-700-italic.css`            | `files/beleren-small-caps-latin-700-italic.woff2`, `.woff` |

Each `@font-face` uses `font-display: swap`, lists WOFF2 before WOFF, and has a `unicode-range` of exactly the characters the font draws (Latin-1, some Latin Extended, typographic punctuation, a few symbols and private-use glyphs), so a page that needs none of them downloads nothing. Each face is one file: the fonts are small, so they are not split by subset, and nothing is removed from them. Their single subset is called `latin`, as Fontsource calls a Latin font's.

`metadata.json` and `unicode.json` carry Fontsource's fields, keyed by family id (`beleren`, `beleren-small-caps`) because this package holds two families. `index.d.css.ts` lets TypeScript resolve `import "@mtgkit/beleren"`.

Where it differs from a Fontsource package, and why:

- **Two families in one package.** Fontsource would publish small caps separately (compare `@fontsource/playfair-display-sc`). Here the second family's stylesheets carry a `small-caps` prefix instead.
- **Family names.** The fonts call themselves `Beleren2016` and `Beleren2016 Small Caps`, after their 2016 redesign. The CSS families drop the year.
- **No subset-only stylesheets** (`latin.css`, `latin-700.css`): with one subset they would repeat the stylesheets above.
- **No `scss/`.** Fontsource has deprecated the mixins it ships there.

## Migrating from `@saeris/typeface-beleren-bold`

The fonts are the same (version 1.200). The old package loaded all three faces from one stylesheet under three family names; now each family has its own name and you import the faces you use:

| Old family                     | New family and style                       | Import                                      |
| ------------------------------ | ------------------------------------------ | ------------------------------------------- |
| `Beleren Bold`                 | `Beleren`                                  | `@mtgkit/beleren`                           |
| `Beleren SmallCaps Bold`       | `Beleren Small Caps`                       | `@mtgkit/beleren/small-caps`                |
| `Beleren SmallCaps BoldItalic` | `Beleren Small Caps`, `font-style: italic` | `@mtgkit/beleren/small-caps-700-italic.css` |

The TTF and SVG font formats are gone; WOFF2 and WOFF cover every browser in use.

## Development

The TTF files in `fonts/` are the sources, taken unchanged from `@saeris/typeface-beleren-bold` 1.0.1. `vp run generate` (in this folder) converts them and writes the stylesheets, `files/`, `metadata.json` and `unicode.json`, reading each family name, weight, style and covered character from the fonts' own tables. The output is committed, and `vp test` fails while it is out of date.

## Licence

All fonts are copyright of [Wizards of the Coast](https://magic.wizards.com) (Copyright (c) 2014-2016 Wizards of the Coast, a Hasbro Subsidiary. Beleren is a trademark of Wizards of the Coast). They were extracted from Magic: The Gathering's official website, which is owned by Wizards of the Coast. This is not an official or authorised library. It is published for non-commercial use and comes with no support.

Only the CSS, metadata and build scripts are released under the MIT license; it does not cover the fonts. See [LICENSE.md](./LICENSE.md).
