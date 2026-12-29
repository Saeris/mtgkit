---
"@mtgkit/decklist-tile": minor
---

Decks can be kept in a space, AT Protocol's permissioned data, as well as in a repository: `openSpace` makes an account's space, `inSpace(account, space)` is the account with its decks there, and `saveDeck`, `updateDeck`, `deleteDeck`, `listDecks`, `listVersions`, `readDeckVersion` and `readVersion` read and write a deck and its versions in whichever they are given, with `spaceAt`, `recordAt` and `placeOf` for the addresses. A space's writes take no `swapRecord`, so only `{ from }` guards a change there. Breaking: `listVersions` takes its fourth argument as options, `{ pages, space }`, where it took the number of pages.
