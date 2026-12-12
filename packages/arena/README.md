# @mtgkit/arena

MTG Arena's decklist text: read, checked and written, with [Valibot](https://valibot.dev) schemas for each part, and translated to and from `dev.mtgkit.test.deck` records.

```sh
npm install @mtgkit/arena valibot
```

> [!WARNING]
>
> **Early.** The deck record's lexicon is under a test namespace (see [`@mtgkit/lexicons`](https://github.com/Saeris/mtgkit/tree/main/packages/lexicons)), and the record half of this package changes with it. Expect breaking changes before 1.0.

The guide at [mtgkit.dev/guides/arena](https://mtgkit.dev/guides/arena/) covers the same ground.

```ts
import { decklist, lint, parseArena, readArena } from "@mtgkit/arena";
import * as v from "valibot";

lint("Deck\n4x Opt (XLN)\nfour Islands");
// [
//   { line: 2, severity: "warning", code: "set-without-number", message: "Line 2 has a set code with no collector number after it, …" },
//   { line: 2, severity: "warning", code: "quantity-x", message: "Line 2 writes its quantity with an \"x\", …" },
//   { line: 3, severity: "error", code: "not-a-card", message: "Line 3 is not a card or a section of an Arena deck: …" }
// ]

v.safeParse(decklist, text); // the deck, or one issue for each unreadable line, with the line's index as its path
readArena(text); // { deck, problems }: never throws
parseArena(text); // the deck, or throws at the first error
```

## Entry points

- `@mtgkit/arena`: the text alone. The schemas (`line`, `block`, `deck`, and `decklist`, which takes the text itself), `readArena`, `lint`, `parseArena`, `parseLine` and `formatLine`. It depends on Valibot and nothing else, so it runs in a browser, beside the input it checks.
- `@mtgkit/arena/deck`: the text as a `dev.mtgkit.test.deck` record and back (`importArena`, `exportArena`). The text holds names and Arena's set codes, the record holds references to printings, and a catalogue of card data translates between them. The caller supplies the catalogue (`Catalogue`: Scryfall's sets and the cards the deck names); nothing here fetches.

## What the linter says

An error is a line that cannot be read as part of a deck: the text is not a deck until it is fixed. A warning is a line that can be read, but that Arena would not write or would not take back.

| Code                         | Severity | What it means                                                                                                                  |
| ---------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `not-a-card`                 | error    | The line is not a card, a section or part of the `About` block.                                                                |
| `invalid-card`               | error    | The line has a card's shape and a part that cannot be right: no copies, a set code that is not letters and digits.             |
| `name-outside-about`         | error    | A `Name` line that is not under `About`.                                                                                       |
| `set-without-number`         | warning  | `4 Opt (XLN)`: with no collector number the code is read as part of the name. Arena's importer refuses a set without a number. |
| `quantity-x`                 | warning  | `4x Opt`: read as four, and refused by Arena's importer.                                                                       |
| `section-without-blank-line` | warning  | A section that starts on the line after a card. Arena's importer needs an empty line between sections.                         |
| `section-case`               | warning  | `deck`, `SIDEBOARD`: read as the section, not how Arena writes it.                                                             |
| `repeated-section`           | warning  | A second `Deck` (or other) section, usually two lists pasted together.                                                         |
| `repeated-card`              | warning  | The same line twice in one section.                                                                                            |

A warning never changes what is read, with one exception: the `x` of `4x Opt` is not kept, so that a deck saved from such a list is exported as one Arena takes.

## The format, and where it is written down

Wizards of the Coast publishes no specification of this text. The grammar here is the one the client's exports are seen to follow, widened to what its importer is documented to take:

```
file     = [ about , blank ] , section , { blank , section } ;
about    = "About" , NL , "Name " , deck name , NL ;
section  = header , NL , card , { NL , card } ;
header   = "Commander" | "Companion" | "Deck" | "Sideboard" ;
card     = quantity , " " , name , [ " (" , set , ") " , collector number ] ;
```

With no headers at all, the first block is the deck and the block after an empty line is the sideboard. A companion is written twice, under `Companion` and again under `Sideboard`. The set code is Arena's, which is not always Scryfall's (`DAR` is Scryfall's `dom`); Scryfall's set objects carry it as `arena_code`, and `@mtgkit/arena/deck` translates with that and not with a table of its own.

What is official:

- [MTG Arena announcements, 19 February 2024](https://magic.wizards.com/en/news/mtg-arena/mtg-arena-announcements-february-19-2024), "You Can Now Import Deck Names": the optional `About` block and its `Name` line, on import.
- Patch 1.03.00 (December 2019): "Deck import no longer requires set code and card number", and exports still carry them ([transcribed by MTG Arena Zone](https://mtgazone.com/1-03-00-patch-notes/)).
- Patch 1.09 (2020): a misspelled name is ignored when the line has the set and collector number.
- [A comment by the developer of the text importer](https://old.reddit.com/r/MagicArena/comments/hlv5xe/seriously_why_is_it_so_hard_for_mtg_sites_to/fx5bwaj) (July 2020): the two line forms that work; that an `x` after the number, and a set without a collector number, do not; the four section names; that each section "must be separated by an empty line"; and that unlabelled text is the deck, then the sideboard. It describes 2020, and later patches may have relaxed it.
- The support article [Importing a Deck](https://mtgarena-support.wizards.com/hc/en-us/articles/360049857771-Importing-a-Deck), whose example has quantities and names only.

The rest is observed, in exports people have posted (for example Cockatrice issues [#4011](https://github.com/Cockatrice/Cockatrice/issues/4011) and [#4249](https://github.com/Cockatrice/Cockatrice/issues/4249)) and in how other tools read them ([Forge](https://github.com/Card-Forge/forge/blob/master/forge-core/src/main/java/forge/deck/DeckRecognizer.java), [XMage](https://github.com/magefree/mage/blob/master/Mage/src/main/java/mage/cards/decks/importer/MtgaImporter.java), [Cockatrice](https://github.com/Cockatrice/Cockatrice/blob/master/libcockatrice_deck_list/libcockatrice/deck_list/deck_list_plain_text_parser.cpp)).

## Not known, and not handled

- **Other languages.** The client writes card names in its own language, and at least in Japanese it writes the headers in it too (`デッキ` for `Deck`, by one report). Only the English headers are read here; a header in another language is reported as `not-a-card`. The words the client uses in each language are not documented anywhere that could be found.
- **Whether the client's own export writes the `About` block.** The announcement covers importing only. `exportArena` writes it when the deck has a name.
- **Section order** for a deck with both a commander and a companion. `exportArena` writes Commander, Companion, Deck, Sideboard.
- **Split cards** are written with both `//` and `///` in exports (`Fuss // Bother`, `Dusk /// Dawn`), and adventure and double-faced cards by their front face. A name is taken as written, and a slot keeps its line where its printing's name would write a different one.
- **Arena's limits** (a 250-card deck, by third-party accounts) and the legality of a deck in any format are not checked.

## Licence

MIT (see [`LICENSE.md`](./LICENSE.md)). The package holds no card data. mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast.
