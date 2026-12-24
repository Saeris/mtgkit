---
"@mtgkit/decklist-tile": minor
---

The tile is drawn as the picture a link to a deck unfurls with, whole and interactive: the deck's name in Beleren over its art, its colours and size, a mana curve by card type, and the whole list by type, each group beside its type's colour, with no name cut short. `buildTile` takes a fourth argument, `{ art, by, legal }`: the bytes of the cover's art, which the tile carries as a file and credits to its artist, whose deck it is, and the formats it is legal in. All are optional, and a tile given none has no art and says nothing of formats. A deck's commanders are named under its name. The colour band is along the tile's foot. New type: `TileOptions`.
