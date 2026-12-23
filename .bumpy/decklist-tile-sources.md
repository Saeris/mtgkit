---
"@mtgkit/decklist-tile": minor
---

`viewDeck` answers `sources`: for each colour the deck's costs have, how many of its lands and how many of its other permanents make that mana, every copy counted. A spell that makes mana once is neither, and the list is empty where the card data says nothing of what makes mana. A row has `makes`, the mana its card makes.
