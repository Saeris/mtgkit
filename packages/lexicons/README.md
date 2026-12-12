# @mtgkit/lexicons

[AT Protocol](https://atproto.com) lexicons for Magic: The Gathering decks, written once with [Valibot](https://valibot.dev) and [Valicon](https://github.com/Saeris/valicon): as schemas, which validate and type a record, and as Lexicon documents, which are what gets published.

```sh
npm install @mtgkit/lexicons valibot
```

> [!WARNING]
>
> **A test namespace.** Every NSID here is under `dev.mtgkit.test` while the shapes are tried in a real app, [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep). They move to `dev.mtgkit` when they settle, and that is a second publication, not a rename: records written under the test namespace stay where they are. Expect breaking changes before 1.0.

```ts
import { DECK, deck, type Deck } from "@mtgkit/lexicons";
import * as v from "valibot";

DECK; // "dev.mtgkit.test.deck": the collection decks are written to

const record: Deck = v.parse(deck, value); // throws when `value` is not a deck record
```

The guide at [mtgkit.dev/guides/lexicons](https://mtgkit.dev/guides/lexicons/) covers the same ground.

## What is in it

| Export                                                                | What it is                                                                                                                            |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `deck`, `slot`                                                        | The deck record (`dev.mtgkit.test.deck`, keyed by TID) and one card of it (`#slot`), as Valibot schemas.                              |
| `printingRef`, `cardRef`                                              | The two ways a slot names its card (`dev.mtgkit.test.defs#printingRef`, `#cardRef`).                                                  |
| `provenance`                                                          | Where a deck came from: the tool, its id for the deck, a URL and when it was imported.                                                |
| `section`, `format`, `finish`, `language`, `tool`                     | The vocabularies, as schemas.                                                                                                         |
| `sections`, `formats`, `finishes`, `languages`, `tools`               | Their known values, as arrays.                                                                                                        |
| `Deck`, `Slot`, `PrintingRef`, `CardRef`                              | The types the schemas infer.                                                                                                          |
| `DECK`                                                                | The deck collection's NSID.                                                                                                           |
| `documents`                                                           | Every Lexicon document of the package (`dev.mtgkit.test.defs`, `dev.mtgkit.test.deck`), as it would be published.                     |
| `@mtgkit/lexicons/lexicons/dev/mtgkit/test/deck.json` and `defs.json` | The same documents as JSON files, for tools that read Lexicon from disk. They are generated from the schemas and tested against them. |

## The deck record

One record is one decklist, with its cards inside it:

- `slots`: the cards, in the order the source listed them. Each has a `card`, a `quantity`, a `section` (`mainboard`, `sideboard`, `commander`, `companion` and the rest of `sections`), and optionally a `finish`, `tags`, and the `sourceLine` it was read from, kept only when the other fields cannot reproduce it. An empty deck is valid.
- `name`, `format`, `description` and `tags`, all optional.
- `source`: where it was imported from, optional.
- `createdAt`, and `updatedAt` once it has been changed.

A slot's `card` is a **printing** when the source named one, and otherwise a **card**:

- A `printingRef` has Scryfall's `id` for the printing (`scryfallId`), which resolves it, and its `set`, `collectorNumber`, `lang` and `name`, which keep the record readable without a card database. `oracleId` is there wherever Scryfall has one.
- A `cardRef` has the card's English `name`, and its `oracleId` once the name has been resolved. A card known only by what someone typed is still a valid slot.

A record holds references and nothing else: no card text, cost, legality or picture. Those are looked up when a deck is shown, so a record never goes stale when a card is errata'd or banned.

Every vocabulary is a string with known values, which keeps it open: a value outside the list still validates, so a new format or a new Scryfall language does not invalidate anyone's records. A companion is stored once, as `companion`, and counts towards the sideboard where the format has one.

Nothing in a record says whether it is public. That is decided by where it is written.

## Not here

- **The schemas check what the published Lexicon checks, and no more.** A Scryfall id is a string of 36 bytes to both: that it is a UUID, and that it names a real card, are not checked.
- **Publishing.** This package holds the documents. Whether they can be resolved on the network (a `_lexicon` DNS record and `com.atproto.lexicon.schema` records) is separate from it, and a PDS stores a record whose lexicon it cannot resolve.
- **Collections, binders and trades.** Only what a deck needs is defined so far.

## Licence

MIT (see [`LICENSE.md`](./LICENSE.md)). mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast, and not affiliated with Scryfall, whose identifiers the records use.
