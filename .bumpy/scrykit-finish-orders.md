---
"@mtgkit/scrykit": patch
---

`completeQuery` finishes `order:`, `direction:` and `include:` as it finishes what a search asks, each said in words of its own, and finishes `is:` and `not:` with the other names players have for a kind of land (`is:trio` is `is:triome`). An `order:` half typed is told what it could be, and one with nothing after it only that. `FALLING`, the orders that begin with the most, is exported from `@mtgkit/scrykit/dataset`, as the note of the release that added it said it was.
