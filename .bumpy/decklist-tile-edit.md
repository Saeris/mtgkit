---
"@mtgkit/decklist-tile": minor
---

`readDeckVersion(handle, uri)` reads a deck with the version read, as `{ deck, cid }`, and `updateDeck` takes `{ from: cid }`, the version a change was made from, so that a deck edited from an earlier read is not written over one changed somewhere else since. It is refused with a `PdsError` whose `code` is `InvalidSwap`, as a PDS refuses a swap, and before anything is written, so on a PDS that does not check `swapRecord` too.
