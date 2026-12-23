---
"@mtgkit/scrykit": minor
---

`parseQuery` says `foreign: true` where a search has a term the dataset's search has no word for at all (a keyword it does not read, such as `usd<1` or `a:guay`, an `is:` word or an order that is near none of its own, or a regular expression), so that a page can offer Scryfall's own search for it. A slip in a word it does read (`is:fetc`, `mv:evens`) is a problem as before and is not `foreign`.
