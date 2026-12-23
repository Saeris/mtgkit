---
"@mtgkit/scrykit": minor
---

The dataset's search can say how a search that finds nothing would be spelt to find something: `search.respell("lightnig bolt")` is `lightning bolt`. Only the words typed as part of a name are spelt again, by one slip in a word of four letters or more and two in one of eight or more, and the rest of the search is left as it was written; it is undefined where the search finds cards, or where no spelling near it does.
