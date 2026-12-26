---
"@mtgkit/lexicons": minor
---

A deck's history and its forks, modelled on git. `deckVersion` (`dev.mtgkit.test.deckVersion`, with `DECK_VERSION`, the `DeckVersion` type and its document in `documents` and as `lexicons/dev/mtgkit/test/deckVersion.json`) is a deck as it was at one save: the whole deck, the record key of the deck it is a version of, an optional `message`, and `parents`, the versions it was made from. The deck record gains two optional fields: `head`, the version the deck is now, and `forkedFrom`, what it was copied from. All three references are `strongRef` (`com.atproto.repo.strongRef`, exported with its `StrongRef` type), so each names a record's content by its CID, as a commit id does. A deck written before this is still a valid deck.
