# Discord emoji

Mana-cost emoji for the MTGKit Discord application, so that a deck's link preview can show a card's cost as symbols in its text. They are uploaded by hand as the application's own emoji. Upkeep reads `emoji.json` where it is, to write the costs in a deck's Discord embed (`apps/upkeep/src/discord-embed.ts`), so a change to a name or an id reaches its next deploy.

| File                | What it is                                                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `webp/*.webp`       | One emoji per symbol a mana cost can show: 128 × 128, lossless WebP, the cost's circle and shadow from `@mtgkit/mana`. Each file's name is the emoji's name.                                  |
| `emoji.json`        | Each symbol in Scryfall's notation (`{W/U}`) to its emoji's `name` (`mana_wu`) and `id`, empty until the emoji is uploaded. A cost's text is `<:mana_wu:{id}>`.                               |
| `contact-sheet.png` | Every emoji at 48 and 22 px (the size Discord shows in a line of text) on the light, dark and Onyx chat backgrounds (`#ffffff`, `#313338`, `#070709`, approximate), for review. Not uploaded. |

Names are `mana_` and the symbol as Scryfall writes it, in lower case without braces or slashes (`{2/W}` is `mana_2w`, `{G/U/P}` is `mana_gup`, `{HW}` is `mana_hw`), with a word for a symbol that is not a letter or a digit (`{½}` is `mana_half`, `{∞}` is `mana_infinity`). `{H}` is generic Phyrexian mana, drawn as the coloured Phyrexian costs are.

The files are generated: run `vp run discord-emoji` from the repository root (`scripts/images/discord-emoji.tsx`). It keeps the ids already in `emoji.json`.

## Uploading

1. In the [Developer Portal](https://discord.com/developers/applications), open the application, then Emojis, and upload the files in `webp/`. An emoji's name must be its file's name without `.webp`.
2. Copy each emoji's id into `emoji.json`, beside its name.

## Legibility

At 22 px `{1000000}` cannot be read and `{100}` barely can: both are wide pills shrunk into a square. Show those as text. The shadow is dark, so it hardly shows on the dark themes.

## Left out

- `{C/P}` (colourless mana or two life, which Scryfall marks `funny`, as it does symbols of Un- and playtest cards): Mana has no drawing for it.
- `{L}` and `{D}`, which Scryfall lists in the costs of playtest cards, and Scryfall's `{P}`, the pawprint of modal spells, which is not a cost.
