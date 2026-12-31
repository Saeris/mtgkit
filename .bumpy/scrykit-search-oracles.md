---
"@mtgkit/scrykit": minor
---

The search file has a sixth part, `oracles` (`s/oracles.bin`): each card's Oracle id, 16 bytes a row, which is the id every printing of a card shares and so what to name the card itself by, as in a link to it. `createCardSearch` takes it as `oracles`, and `card(row)` then gives the card's `oracle`; left out, as a page that only searches leaves it, nothing else changes. `SearchSource` has an `oracle` to write it from, and a card without one is refused by `writeSearch`. A generation is one object larger (about 570 KB for 35,605 cards) and a publish one Class A operation more; a generation built before this has no `search.parts.oracles`.
