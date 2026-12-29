---
"@mtgkit/decklist-tile": minor
---

`moveDeck(account, rkey, to)` moves a deck and every version of it between a repository and a space, as the records they were: written where it is going and then deleted where it was, so that a move that fails loses nothing and is finished by moving again. A deck moved to a repository no longer says what it was copied from where that is a record in a space (`forgot`), and a `MoveError` says why a deck was not moved. Decks and versions are written with `head` and `parents` by record key (`@mtgkit/lexicons`' `versionRef`), a fork's first version has no parents, and records written by address are still read. Breaking: `Deck["head"]` and `DeckVersion["parents"]` are `{ rkey, cid }` where they were `{ uri, cid }`.
