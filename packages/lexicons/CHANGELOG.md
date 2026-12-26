# Changelog


## 0.2.0
<sub>2026-12-26</sub>

- [#146](https://github.com/Saeris/mtgkit/pull/146)  *(minor)* Thanks [@Saeris](https://github.com/Saeris)!
  A deck's history and its forks, modelled on git. `deckVersion` (`dev.mtgkit.test.deckVersion`, with `DECK_VERSION`, the `DeckVersion` type and its document in `documents` and as `lexicons/dev/mtgkit/test/deckVersion.json`) is a deck as it was at one save: the whole deck, the record key of the deck it is a version of, an optional `message`, and `parents`, the versions it was made from. The deck record gains two optional fields: `head`, the version the deck is now, and `forkedFrom`, what it was copied from. All three references are `strongRef` (`com.atproto.repo.strongRef`, exported with its `StrongRef` type), so each names a record's content by its CID, as a commit id does. A deck written before this is still a valid deck.

## 0.1.0
<sub>2026-12-23</sub>

- [#3](https://github.com/Saeris/mtgkit/pull/3)  *(minor)* Thanks [@Saeris](https://github.com/Saeris)!
  First release of the deck packages: Magic: The Gathering decklists as records on the AT Protocol, which a player keeps in their own account. They are what [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep) is built on, and they are early: the record's lexicon is under a test namespace, `dev.mtgkit.test`, while its shape is tried, and it will move.

  - **`@mtgkit/lexicons`** is the deck record, `dev.mtgkit.test.deck`, as Valibot schemas that validate and type it and as the Lexicon documents to publish. A record holds references to cards, by Scryfall's identifiers, and nothing that changes when a card does.
  - **`@mtgkit/arena`** reads, lints and writes the text MTG Arena exports, with a schema for each part, and translates it to and from deck records.
  - **`@mtgkit/formats`** says which formats a decklist is legal in, and why not, from the legalities Scryfall gives each card and each format's own deck-building rules. It holds no card data.
  - **`@mtgkit/decklist-tile`** saves, reads, lists, changes and deletes decks on a PDS, looks up their cards on Scryfall, works out what a view of a deck shows (its boards, mana curve, colours and cover art), and builds a Web Tile that shares one.
