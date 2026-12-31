---
"@mtgkit/scrykit": minor
---

The dataset keeps every printing of a card and the rulings on it, by the card's Oracle id, and `index.about(oracleId)` reads them in one object: `{ printings, rulings }`, the printings newest first and the rulings oldest first. `fetchSource` and `scrykit dataset fetch` download Scryfall's `rulings` bulk file beside `default_cards`, and `build` refuses a rulings file that is not whole. The manifest gains each set's name and an `about` count; a generation built before this has no `about`, and `index.about` answers `undefined` for it. A publish is about 230 more objects (5,906 in all, at most 6,029 of the day's 10,600 Class A operations charged), and a generation about 29 MB larger.
