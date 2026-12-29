---
"@mtgkit/lexicons": minor
---

The kind of space a deck that is not public is kept in, `dev.mtgkit.test.deckbox`: a space type, AT Protocol's permissioned data, which declares the deck's collection and its versions'. `deckbox` is the schema, `DECKBOX` its NSID and `PERSONAL` the key of an account's own space (`self`), and the document is with the others in `documents` and as `deckbox.json`. Spaces are a proposal few servers implement yet, and the name is under the test namespace with the rest.
