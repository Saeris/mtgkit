# Community listing

The text and images for the plugin's [Figma Community page](https://www.figma.com/community/plugin/1712809112734233566). Figma keeps these in the listing, not in the manifest, so this folder is the only copy outside Figma: update it when the listing changes.

## Images

| File                      | Listing field    | Size        |
| ------------------------- | ---------------- | ----------- |
| `icon-128.png`            | Icon             | 128 × 128   |
| `cover.png`               | Thumbnail        | 1920 × 1080 |
| `slide-1-search.png`      | Carousel, first  | 1920 × 1080 |
| `slide-2-set-symbols.png` | Carousel, second | 1920 × 1080 |
| `slide-3-mana.png`        | Carousel, third  | 1920 × 1080 |

`icon-512.png` is a larger copy of the icon, for anywhere else it is needed.

The images are generated: run `vp run figma-listing` from the repository root after changing their copy or icons (`scripts/images/figma-listing.tsx`). The plugin window in them comes from `ui/`, which the script reads but does not make: those screenshots are inputs, the real UI rendered in a browser against a stub of Figma's theme colours, not screenshots taken inside Figma. Replace them with screenshots from Figma when there are some, keeping their names and their 996 × 1620 size (the window at 2× density), or update the script to match.

## Name

mtgkit Icons

## Tagline

Every Magic: The Gathering set symbol and mana symbol, as editable vectors.

## Description

Search 989 Magic: The Gathering icons and place them on the canvas as vectors: 429 set symbols and 560 mana, cost and card symbols.

**Find a symbol**

- Search by set name, set code or category, or type a cost the way cards write it: {W/U}, {2/B}, {T}.
- Filter to set symbols or mana symbols, and by category.
- The icons you used last stay at the top.

**Style it before you place it**

- Set symbols: rarity colours (common, uncommon, rare, mythic), the rarity gradient, foil, and the two-colour style of sets that have one.
- Mana symbols: the cost circle in each colour, with or without its shadow, including hybrid and Phyrexian costs.
- Any size, and any colour for plain symbols.

**Place it**

- Click an icon, or press Enter, to insert it next to your selection or at the centre of the view. Or drag it onto the canvas.
- Each icon arrives as a frame holding one named vector per layer, with real fills and gradients you can edit. Nothing is flattened to an image.

Works in Figma Design, FigJam and Slides, in the light and dark themes. Every icon ships inside the plugin, so it needs no network access and nothing about your file leaves Figma.

**Credits**

The symbols are drawn by Andrew Gioia's open source Keyrune and Mana projects. The plugin is part of mtgkit, which also publishes the same icons for React, Vue, Svelte and Astro: https://mtgkit.dev

mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast. Magic: The Gathering, its set symbols and its mana, tap and card type symbols are trademarks and copyright of Wizards of the Coast LLC.

Source code and issues: https://github.com/Saeris/mtgkit

## Category

Design tools

## Tags

icons, magic the gathering, mtg, mana symbols, set symbols, keyrune, card game, tcg, trading cards, game design, vector, svg

## Support contact

https://github.com/Saeris/mtgkit/issues

## Data security form (optional)

The plugin collects no data, stores only its own settings (window size, options, recently used icons) in Figma's client storage on the user's machine, and makes no network requests: `networkAccess.allowedDomains` is `["none"]`, which the listing shows as "No access to network".
