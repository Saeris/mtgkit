# Changelog



## 0.3.0
<sub>2026-12-30</sub>

- [#166](https://github.com/Saeris/mtgkit/pull/166)  *(minor)* Thanks [@Saeris](https://github.com/Saeris)!
  The kind of space a deck that is not public is kept in, `dev.mtgkit.test.deckbox`: a space type, AT Protocol's permissioned data, which declares the deck's collection and its versions'. `deckbox` is the schema, `DECKBOX` its NSID and `PERSONAL` the key of an account's own space (`self`), and the document is with the others in `documents` and as `deckbox.json`. Spaces are a proposal few servers implement yet, and the name is under the test namespace with the rest.
- [#167](https://github.com/Saeris/mtgkit/pull/167)  *(minor)* Thanks [@Saeris](https://github.com/Saeris)!
  A deck and its versions name one another by record key and CID, with a new `versionRef` (`dev.mtgkit.test.defs#versionRef`), and no longer by address: a deck's `head` and a version's `parents` are version references, where they were strong references. None of a deck's own records then says where it is, so a deck is the same records, with the same CIDs, in a repository or in a space, and can be moved between them with its history. What a deck was copied from is said by the deck's `forkedFrom` alone, which is still a strong reference, and a fork's first version has no parents. Breaking, under the test namespace: records written to the earlier shape are not valid against this one.
- [#168](https://github.com/Saeris/mtgkit/pull/168)  *(minor)* Thanks [@Saeris](https://github.com/Saeris)!
  A new entry, `@mtgkit/lexicons/mocks`, makes records up for tests from the schemas with Valimock: `mocks(seed)` gives makers for a deck, a version, a slot, the two card references and the two record references, each of which takes the fields a test is about and makes up the rest as the schema allows. `valimock` and `@faker-js/faker` are optional peers, needed only by that entry. The schemas are now written with `@saeris/valicon` 0.8, and the generated Lexicon documents are unchanged.

## 0.2.0
<sub>2026-12-28</sub>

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
