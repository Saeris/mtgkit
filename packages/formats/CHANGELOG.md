# Changelog


## 0.1.1
<sub>2027-01-02</sub>

- [#190](https://github.com/Saeris/mtgkit/pull/190)  *(patch)* Thanks [@Saeris](https://github.com/Saeris)!
  Two decks that were said to be legal are refused, as the Comprehensive Rules have it. A card printed under two interchangeable names is one card: copies are counted by Scryfall's `name` for the card and not by the entry's, so three Greymond, Avacyn's Stalwart and two Rick, Steadfast Leader are five of a card. And a double-faced card is a commander only if its front face is legendary (or it says it can be one), so Invasion of Fiora, whose back is a legendary creature, is not.

## 0.1.0
<sub>2026-12-23</sub>

- [#3](https://github.com/Saeris/mtgkit/pull/3)  *(minor)* Thanks [@Saeris](https://github.com/Saeris)!
  First release of the deck packages: Magic: The Gathering decklists as records on the AT Protocol, which a player keeps in their own account. They are what [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep) is built on, and they are early: the record's lexicon is under a test namespace, `dev.mtgkit.test`, while its shape is tried, and it will move.

  - **`@mtgkit/lexicons`** is the deck record, `dev.mtgkit.test.deck`, as Valibot schemas that validate and type it and as the Lexicon documents to publish. A record holds references to cards, by Scryfall's identifiers, and nothing that changes when a card does.
  - **`@mtgkit/arena`** reads, lints and writes the text MTG Arena exports, with a schema for each part, and translates it to and from deck records.
  - **`@mtgkit/formats`** says which formats a decklist is legal in, and why not, from the legalities Scryfall gives each card and each format's own deck-building rules. It holds no card data.
  - **`@mtgkit/decklist-tile`** saves, reads, lists, changes and deletes decks on a PDS, looks up their cards on Scryfall, works out what a view of a deck shows (its boards, mana curve, colours and cover art), and builds a Web Tile that shares one.
