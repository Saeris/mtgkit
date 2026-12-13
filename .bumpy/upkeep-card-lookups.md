---
"@mtgkit/decklist-tile": minor
---

`fetchCatalogue` takes the set codes a caller keeps as a fourth argument, and asks Scryfall only for the cards when it is given them. A deck of more than 75 distinct cards is asked for a page at a time, half a second apart, as Scryfall's rate limit for card lookups requires, where it was asked for all at once.
