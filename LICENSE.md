# Licence

This repository holds code written for mtgkit and material that comes from elsewhere under other terms. The MIT License at the end of this file covers the first and not the second.

## What the MIT License covers

The source code, build scripts, tests, configuration and documentation written for this repository: the components in `packages/react`, `packages/vue`, `packages/svelte` and `packages/astro`; the hand-written code, scripts and stylesheet generators of `packages/keyrune`, `packages/mana` and `packages/beleren`; the deck packages `packages/lexicons`, `packages/arena`, `packages/formats`, `packages/decklist-tile` and `packages/scrykit`; the deck app in `apps/upkeep`; `tools/icon-pipeline`; the docs site in `docs`; and the Figma plugin in `plugins/figma`. Each published package carries its own copy of the licence that applies to it.

## What it does not cover

**Set symbol artwork.** The set symbol glyphs in `@mtgkit/keyrune` (its sprite sheet, per-icon SVG files and icon data) are generated from [Keyrune](https://github.com/andrewgioia/keyrune) by Andrew Gioia. Keyrune licenses its icons under the GNU General Public License 3.0 and its font files under the SIL Open Font License 1.1. Its licence statement ships with the package as `src/generated/KEYRUNE-LICENSE.md`, and every generated file carries a notice.

**Mana and card symbol artwork.** The glyphs in `@mtgkit/mana` are generated from [Mana](https://github.com/andrewgioia/mana) by Andrew Gioia: the outlines from its font, licensed under the SIL Open Font License 1.1, and the layout and colours from its stylesheets, licensed under the MIT License. Its licence statement ships with the package as `src/generated/MANA-LICENSE.md`, and every generated file carries a notice.

**The Beleren typeface.** The font files in `@mtgkit/beleren` are copyright Wizards of the Coast and are not licensed by this repository at all. See [`packages/beleren/LICENSE.md`](./packages/beleren/LICENSE.md).

The components in `@mtgkit/react`, `@mtgkit/vue`, `@mtgkit/svelte` and `@mtgkit/astro` contain no artwork; they draw the icons of the two packages above, whose terms apply to that artwork wherever it is rendered. The docs site and the Figma plugin bundle the artwork of both and are subject to the same terms, as are the deck app and the tiles `@mtgkit/decklist-tile` builds, which carry Mana's.

**Card data.** The deck packages and the deck app hold no card data and no card pictures: those are fetched from [Scryfall](https://scryfall.com) when a deck is shown, or read from the private index `@mtgkit/scrykit`'s dataset layer builds from Scryfall's bulk files, which is not part of this repository, and remain Scryfall's and Wizards of the Coast's.

## Trademarks and fan content

mtgkit is unofficial fan content. It is not affiliated with, endorsed, sponsored or approved by Wizards of the Coast. Magic: The Gathering, its set symbols, its mana, tap and card type symbols, and Beleren are trademarks or copyright of Wizards of the Coast LLC, a subsidiary of Hasbro, Inc. Keyrune's and Mana's glyphs are drawings of those symbols; the symbols themselves remain Wizards of the Coast's.

## The MIT License (MIT)

Copyright (c) 2018 Drake Costa drake@saeris.io

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
