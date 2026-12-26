---
"@mtgkit/decklist-tile": minor
---

A tile can be made and kept where there is no disk, a Worker included. New entry `@mtgkit/decklist-tile/tile`: `drawTile(deck, catalogue, assets, saved?, shown?)` is `buildTile` with the tile's own files handed to it (`TileAssets`), and `tileAssets()`, from the Node entry, reads them from disk. The package's `files/tile.css` and `files/tile.js` can be imported for it. `publishTile` takes a record key as its fourth argument and writes the tile there, over the one that was there, so that a deck has one tile; `removeTile(account, rkey)` takes it away.
