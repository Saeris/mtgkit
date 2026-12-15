---
"@mtgkit/decklist-tile": minor
---

`buildTile` takes the `{ uri, cid }` that `saveDeck`, `updateDeck` and `listDecks` give in place of the record's `uri`, and a tile built with them knows the version of the deck it shows: its `/deck.json` carries the CID, and its manifest (`Tile.protocols`, which `publishTile` writes into the `ing.dasl.masl` record) declares a read of that one record under `atproto`, a tiles protocol proposed for Web Tiles at https://tangled.org/ngerakines.me/tp-atproto. On a host that speaks it, the tile shows the snapshot first and then the deck's name as it is now, with a line that says the deck has changed or been deleted by its owner since it was shared; on every other host it is the snapshot it always was. A bare `uri` still works as before, and declares nothing.
