---
"@mtgkit/decklist-tile": minor
---

A tile can name a picture of the deck. `drawTile` and `buildTile` take `picture`, a picture's bytes with its `width` and `height`, among what a tile shows: it becomes the tile's file `/picture` and its one `screenshots` entry, which `publishTile` writes to the manifest. A host that shows a tile where it cannot run one, as appmosphe.re does for the picture of a link to a tile's page, then shows the deck and not the tile's icon.
