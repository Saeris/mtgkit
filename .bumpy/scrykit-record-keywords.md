---
"@mtgkit/scrykit": minor
---

The dataset keeps a card's keyword abilities in its record (`keywords`, by Scryfall's names for them, where the card has any), so that a reader of one card knows them without the search file's `more` part. A generation is about 0.8% larger for it. A record built before has none, and `Card`'s `keywords` is optional.
