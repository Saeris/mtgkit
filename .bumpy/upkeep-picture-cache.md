---
"@mtgkit/decklist-tile": minor
---

A card's pictures are Scryfall's WebP ones, about half the size of its JPEGs: the `card` schema keeps `image_uris.grid` and `image_uris.art` in place of `normal` and `art_crop`. `viewDeck` takes a third argument, a function from Scryfall's address for a picture to the address it is to be loaded from, for a site that keeps its own copy of the pictures.
