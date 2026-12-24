---
"@mtgkit/decklist-tile": minor
---

Decks keep their history on the PDS. `saveDeck` writes a deck's first version with it, and takes `{ forkedFrom }` to make a copy that says what it was copied from (`originOf` gives that from a deck read with `readDeckVersion`). `updateDeck` writes a version for each change, made from the one before, with an optional `message`, and now writes nothing at all when the change leaves the deck the same deck: its result says which with `changed`. `deleteDeck` deletes a deck's versions with it, in one write. New: `listVersions` and `readVersion` to read a deck's history, `contentOf` and `sameDeck` to compare two decks or versions, and the `Content` and `ListedVersion` types. Signing in with OAuth, ask for the `dev.mtgkit.test.deckVersion` collection as well as the deck's.
