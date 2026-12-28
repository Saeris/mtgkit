---
"@mtgkit/decklist-tile": patch
---

A tile whose art is a planeswalker's no longer has black in its upper corners. Scryfall's crop of a planeswalker's art has the card's frame down its sides, since the box that art is printed in is narrower at its top. `viewDeck` now says so of such art (`framed` on a card's `art` and on the view's `cover`), `@mtgkit/decklist-tile/view` exports `FRAMED`, how much larger to draw it so that the frame is past its edges, and the tile draws it so, keeping the top of the art.
