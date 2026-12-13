---
"@mtgkit/scrykit": minor
"@mtgkit/decklist-tile": patch
---

First release of `@mtgkit/scrykit`, tools for Scryfall's API and card data in layers. This release has the dataset layer only; a client for Scryfall's API and a service that answers from the API or from the dataset are planned. The dataset, under `@mtgkit/scrykit/dataset` and the `scrykit dataset` command, builds a private index of Scryfall's card data from its `default_cards` bulk file, publishes it to an R2 bucket without spending more than 10,600 Class A operations a UTC day (it charges a ledger in the bucket before it spends, and stops at what it charged), and looks cards up in it by set and collector number, Scryfall id, Oracle id or exact name, a deck's cards at a time, with `createCardIndex`. It ships tooling, never card data. The `card` schema and `Card` type that `@mtgkit/decklist-tile` keeps for a deck's cards are now `@mtgkit/scrykit/dataset`'s, which `@mtgkit/decklist-tile` depends on; what `@mtgkit/decklist-tile` exports is unchanged.
