---
"@mtgkit/scrykit": minor
"@mtgkit/decklist-tile": patch
---

First release of `@mtgkit/scrykit`, which builds a private index of Scryfall's card data from its `default_cards` bulk file, publishes it to an R2 bucket, and looks cards up in it by set and collector number, Scryfall id, Oracle id or exact name, a deck's cards at a time, with `createCardIndex`. It ships tooling, never card data. The `card` schema and `Card` type that `@mtgkit/decklist-tile` keeps for a deck's cards are now `@mtgkit/scrykit`'s, which `@mtgkit/decklist-tile` depends on; what `@mtgkit/decklist-tile` exports is unchanged.
