---
"@mtgkit/scrykit": patch
---

The dataset's search reads `constructor:modern`, `c:constructor` and the like as words it does not know, where a word every JavaScript object has was read as a keyword, a colour, a rarity or an order and made a query that threw when searched. `completeQuery` offers nothing for a colour written by its letters (`id:b`, `c:gr`), which is already a whole term: finishing it as a name (`id:blue`) changed what was searched for.
