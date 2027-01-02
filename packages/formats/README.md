# @mtgkit/formats

Which Magic: The Gathering formats a decklist is legal in, and why not.

```sh
npm install @mtgkit/formats
```

> [!WARNING]
>
> **Early.** The rules of one format are unconfirmed, and some rules are not checked at all: both are listed below. Expect breaking changes before 1.0.

The guide at [mtgkit.dev/guides/formats](https://mtgkit.dev/guides/formats/) covers the same ground.

Two things decide whether a deck is legal in a format:

- **Whether each card is legal there.** That changes with every set and every ban. Scryfall says it on every card object, in `legalities`.
- **How a deck of the format is built**: its size, its sideboard, how many copies of a card. That changes rarely, and is written out in this package.

So this package holds no card data, as [browserslist](https://github.com/browserslist/browserslist) holds no browser data. Give it the deck's cards as Scryfall describes them today, and it answers for today.

```ts
import { check, checkAll, legalIn } from "@mtgkit/formats";

// Each entry is a quantity, a name, and the card as Scryfall has it (a whole card object will do).
const deck = {
  mainboard: [
    { quantity: 4, name: "Treasure Cruise", card: treasureCruise } /* … */
  ],
  sideboard: [/* … */]
};

legalIn(deck); // ["pioneer", "historic", "timeless"]

check(deck, "modern");
// {
//   format: "modern",
//   name: "Modern",
//   legal: false,
//   problems: [
//     { code: "banned", card: "Treasure Cruise", message: "Treasure Cruise is banned in Modern." }
//   ]
// }

checkAll(deck); // the same, for every format below
```

A format's key is Scryfall's key for it in `legalities`, which is also the `dev.mtgkit.test.defs#format` value of a deck record.

## The formats, and what is checked

| Formats                                                                         | Deck                                  | Sideboard                            | Copies of a card                      |
| ------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------ | ------------------------------------- |
| Standard, Alchemy, Pioneer, Historic, Modern, Timeless, Legacy, Vintage, Pauper | at least 60                           | at most 15, the companion among them | 4, between the deck and its sideboard |
| Standard Brawl                                                                  | exactly 60, the commander among them  | none                                 | 1                                     |
| Brawl, Commander                                                                | exactly 100, the commander among them | none                                 | 1                                     |

In every format:

- A card is in or out by its `legalities` value for the format: `legal`, `not_legal` or `banned`. A `restricted` card is allowed once, between the deck and its sideboard.
- Basic lands have no limit. Neither do cards that say "A deck can have any number of cards named …", and a card that says "up to seven" or "up to nine" has that limit.
- A card counts by Scryfall's `name` for it, whatever the entry is called. Some cards are printed under a second name, interchangeable with the first, and for a deck the two are one card (Comprehensive Rules, 201.3b): four of Greymond, Avacyn's Stalwart is the most a deck can have with Rick, Steadfast Leader among them.
- A card with no card data cannot be vouched for, so a deck with one is legal nowhere, and the problem names the card.

In the formats with a commander:

- There is a commander, or two.
- A commander is legendary, or says it can be your commander. A double-faced card is legendary if its front face is, since in a deck it has only that one (Comprehensive Rules, 712.6a).
- Every other card is within the commander's colour identity.
- What a list calls a sideboard is not part of the deck, and is not judged.

The formats are listed, and answered, with the narrowest card pools first, so the first format a deck is legal in is the one it was most likely built for.

## Where the rules come from

The sizes, sideboards and copy limits were checked against Wizards' own format pages (<https://magic.wizards.com/en/formats>) on 11 December 2026, for Standard, Commander, Brawl, Pauper, Vintage, Historic and Timeless. Pioneer, Modern, Legacy and Alchemy are taken to share the sixty-card rules and were not read page by page. **Standard Brawl has no page there**: its 60 cards are from memory of the Arena format, and are not confirmed.

## Not checked

- A companion's own condition on the deck it goes with.
- Whether two commanders may go together (partner, a Background, and the like), and the finer points of who can be a commander: the check is only that the card is legendary or says it can be one.
- Brawl's allowance of any basic lands for a colourless commander.
- Arena's smaller sideboard in best-of-one play.
- Pauper by rarity: it is taken from Scryfall's `pauper` legality, as every other format is.

## Formats not covered

Scryfall's `legalities` has more keys than this package has rules for: `future`, `gladiator`, `penny`, `oathbreaker`, `competitivebrawl`, `paupercommander`, `duel`, `oldschool`, `premodern`, `predh` and `tlr`. Limited formats (draft, sealed) are not a matter of card legality at all. A deck is never said to be legal or illegal in any of these.

## Licence

MIT (see [`LICENSE.md`](./LICENSE.md)). The package holds no card data: legalities are Scryfall's, read from the cards it is given. mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast, and not affiliated with Scryfall.
