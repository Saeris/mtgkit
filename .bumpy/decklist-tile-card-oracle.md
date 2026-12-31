---
"@mtgkit/decklist-tile": minor
---

A row of a deck's view says its card's Oracle id (`row.card.oracle`), where the card's data has one: the id every printing of a card shares, for an application that links a row to a page of the card itself. `facesOf(card, picture)` and `scryfallPage(printing)` are exported from `@mtgkit/decklist-tile/view`: what a view shows of a card's faces, and the card's page on Scryfall, for a card that is in no deck.
