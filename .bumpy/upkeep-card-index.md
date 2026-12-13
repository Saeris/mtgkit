---
"@mtgkit/decklist-tile": minor
---

The card lookups ask Scryfall through a client of `@mtgkit/scrykit`, which names your application in every request, keeps Scryfall's pace and sends nothing while a 429's wait lasts, or through anything else that answers the same, such as an index of Scryfall's bulk data that asks Scryfall only for what it lacks. `fetchSets(scryfall)` takes the client, made once with `createScryfall({ userAgent })`, in place of a `fetch` and an origin. `fetchCatalogue(arenaDeck, sets, lookUp)` and `fetchCards(deck, lookUp)` take the set codes (now required) and `lookUp`, a function from the identifiers Scryfall's `/cards/collection` takes to the cards found, in place of a `fetch`, an origin and the set codes as a fourth argument. `fromScryfall(scryfall)` is that function for Scryfall's API, and the `LookUp` and `Identifier` types are exported. Requests no longer go out under the package's own User-Agent, `mtgkit-decklist-tile/0.0`, but under the application's.
