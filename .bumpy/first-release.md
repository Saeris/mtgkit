---
"@mtgkit/keyrune": minor
"@mtgkit/mana": minor
"@mtgkit/react": minor
"@mtgkit/vue": minor
"@mtgkit/svelte": minor
"@mtgkit/astro": minor
"@mtgkit/beleren": minor
---

First release of mtgkit: Magic: The Gathering set symbols (from Keyrune 3.19.0) and mana and card symbols (from Mana 1.18.0) as SVG, components for React, Vue, Svelte and Astro, and the Beleren typeface as a self-hosted font package.

- **`@mtgkit/keyrune` and `@mtgkit/mana`** are the framework-neutral cores: tree-shakeable icon data, a sprite sheet, one SVG file per icon, a stylesheet, metadata, and `renderToString`, which returns the markup every component renders. Icons render three ways: sprite (`<use>` of one cached file), inline (the paths in place) and CSS image (`<i class="ss ss-leg">`, no JavaScript).
- **`@mtgkit/react`, `@mtgkit/vue`, `@mtgkit/svelte` and `@mtgkit/astro`** each export `Keyrune` and `Mana` components, with a way to configure the sprite URLs for that framework.
- **`@mtgkit/beleren`** ships Beleren Bold and Beleren Small Caps Bold (upright and italic) as WOFF2 and WOFF with Fontsource-style stylesheets.

These packages replace `@saeris/react-keyrune`, `@saeris/react-mana`, `@saeris/vue-keyrune`, `@saeris/vue-mana` and `@saeris/typeface-beleren-bold`. The components render an `<svg>` instead of the icon font's `<i>`, and no longer need `keyrune` or `mana-font` installed; each framework package's README has a migration section.
