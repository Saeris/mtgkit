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

| Export                                                                                                    | What it is                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deck`, `slot`                                                                                            | The deck record (`dev.mtgkit.test.deck`, keyed by TID) and one card of it (`#slot`), as Valibot schemas.                                                                                    |
| `deckVersion`                                                                                             | A deck as it was at one save (`dev.mtgkit.test.deckVersion`, keyed by TID): the whole deck, and the versions it was made from.                                                              |
| `strongRef`                                                                                               | A record as it was at one moment: its address and the CID of what was there (`com.atproto.repo.strongRef`).                                                                                 |
| `versionRef`                                                                                              | One version of a deck, named from the deck's own records: its record key and the CID of what was there (`dev.mtgkit.test.defs#versionRef`).                                                 |
| `deckbox`                                                                                                 | The kind of space decks that are not public are kept in (`dev.mtgkit.test.deckbox`), with the collections such a space holds (see [Decks that are not public](#decks-that-are-not-public)). |
| `printingRef`, `cardRef`                                                                                  | The two ways a slot names its card (`dev.mtgkit.test.defs#printingRef`, `#cardRef`).                                                                                                        |
| `provenance`                                                                                              | Where a deck came from: the tool, its id for the deck, a URL and when it was imported.                                                                                                      |
| `section`, `format`, `finish`, `language`, `tool`                                                         | The vocabularies, as schemas.                                                                                                                                                               |
| `sections`, `formats`, `finishes`, `languages`, `tools`                                                   | Their known values, as arrays.                                                                                                                                                              |
| `Deck`, `DeckVersion`, `Slot`, `PrintingRef`, `CardRef`, `StrongRef`                                      | The types the schemas infer.                                                                                                                                                                |
| `DECK`, `DECK_VERSION`                                                                                    | The NSIDs of the deck collection and of the collection its versions are in.                                                                                                                 |
| `DECKBOX`, `PERSONAL`                                                                                     | The NSID of the kind of space, and the key of an account's personal space of any kind (`self`).                                                                                             |
| `documents`                                                                                               | Every Lexicon document of the package (`dev.mtgkit.test.defs`, `dev.mtgkit.test.deck`, `dev.mtgkit.test.deckVersion`, `dev.mtgkit.test.deckbox`), as it would be published.                 |
| `@mtgkit/lexicons/lexicons/dev/mtgkit/test/deck.json`, `deckVersion.json`, `deckbox.json` and `defs.json` | The same documents as JSON files, for tools that read Lexicon from disk. They are generated from the schemas and tested against them.                                                       |
| `mocks` from `@mtgkit/lexicons/mocks`                                                                     | Records made up for tests, from the schemas (see [Records for tests](#records-for-tests)).                                                                                                  |

## The deck record

One record is one decklist, with its cards inside it:

- `slots`: the cards, in the order the source listed them. Each has a `card`, a `quantity`, a `section` (`mainboard`, `sideboard`, `commander`, `companion` and the rest of `sections`), and optionally a `finish`, `tags`, and the `sourceLine` it was read from, kept only when the other fields cannot reproduce it. An empty deck is valid.
- `name`, `format`, `description` and `tags`, all optional.
- `source`: where it was imported from, optional.
- `createdAt`, and `updatedAt` once it has been changed.
- `head`: the version the deck is now, and `forkedFrom`: what it was copied from, if it was. Both optional, and both described under [A deck's history](#a-decks-history).

A slot's `card` is a **printing** when the source named one, and otherwise a **card**:

- A `printingRef` has Scryfall's `id` for the printing (`scryfallId`), which resolves it, and its `set`, `collectorNumber`, `lang` and `name`, which keep the record readable without a card database. `oracleId` is there wherever Scryfall has one.
- A `cardRef` has the card's English `name`, and its `oracleId` once the name has been resolved. A card known only by what someone typed is still a valid slot.

A record holds references and nothing else: no card text, cost, legality or picture. Those are looked up when a deck is shown, so a record never goes stale when a card is errata'd or banned.

Every vocabulary is a string with known values, which keeps it open: a value outside the list still validates, so a new format or a new Scryfall language does not invalidate anyone's records. A companion is stored once, as `companion`, and counts towards the sideboard where the format has one.

Nothing in a record says whether it is public. That is decided by where it is written.

## A deck's history

A repository keeps a record as it is now, and nothing of what it was. A deck's history is therefore records of its own, in a second collection, modelled on git:

- A **version** (`dev.mtgkit.test.deckVersion`) is the deck as it was at one save: `deck`, the record key of the deck it is a version of, in the same repository; the deck's `name`, `format`, `description`, `tags` and `slots`, in the same fields the deck has them; an optional `message`, what changed in its owner's words; and `createdAt`. A version is never changed once written.
- `parents` is what the version was made from, as version references (`versionRef`: the record key of a version of the same deck, and the CID of what was there). A record's CID is the hash of its content, so a reference names that content and no later one, as a commit's id does. A deck's first version has no parents, and a change has the version before it.
- A deck's `head` is a version reference to the version it is now.
- A deck and its versions name one another by key and never by address, so none of them says where it is, and all of them are the same records, with the same CIDs, wherever the deck is kept (see [Decks that are not public](#decks-that-are-not-public)).
- A **fork** is a deck copied from another. Its `forkedFrom`, written once, is a strong reference (`com.atproto.repo.strongRef`: an address and the CID of what was there) to what was copied, wherever that is: a version of the other deck, or that deck's own record where it had no versions. Only the deck's record says so. A fork's first version has no parents, as any deck's has: a version names versions of its own deck and nothing else.
- While the shapes are being tried, a record written to an earlier one stays as it was written. Until 29 December 2026 `head` and `parents` were strong references, and a fork's first version had what it was copied from as its parent. [`@mtgkit/decklist-tile`](https://github.com/Saeris/mtgkit/tree/main/packages/decklist-tile) reads those as what they would be now.

A version holds the whole deck and not a change to it, so any one can be read by itself. What changed between two is worked out by whoever shows it. Nothing merges two versions yet, though `parents` is a list so that one day something can.

## Decks that are not public

A record in a repository is public. A deck that is not for everyone is the same record, in the same collection, written to a **space** instead: AT Protocol's permissioned data, which an account's server keeps apart from its repository and shows only to those the space lets in. Spaces are a proposal that few servers implement yet, and what is here is being tried in Upkeep.

- `deckbox` (`dev.mtgkit.test.deckbox`) is the kind of space: a space type, which names the collections a space of the kind holds, the deck's and its versions'. An app asks an account for leave by the type, and the account's server words the question with the type's title.
- The space keyed `PERSONAL` (`self`) is an account's own, which only the account reads. Other keys are for spaces with members, which nothing here makes yet.
- A deck in a space is the record it would be in a repository, to the byte, and so is each of its versions: they name one another by record key and CID (`versionRef`), which are the same in either. So a deck is moved between a repository and a space by writing the same records there, and its history and every CID are what they were.
- `forkedFrom` is the one address a deck carries, of a record somewhere else. Where that is a record in a space, the address says to whoever reads it that the record is there, so a deck made public is written without it.

## Records for tests

`@mtgkit/lexicons/mocks` makes records up from the schemas with [Valimock](https://github.com/Saeris/valimock), so that a test says only the fields it is about and a fixture cannot fall behind the lexicon. It needs `valimock` and `@faker-js/faker`, which are optional peers that nothing else of the package uses.

```ts
import { mocks } from "@mtgkit/lexicons/mocks";

const made = mocks();
const island = made.slot({
  card: made.cardRef({ name: "Island" }),
  quantity: 24,
  section: "mainboard"
});
const deck = made.deck({
  name: "Mono Island",
  slots: [island],
  head: undefined
});
```

- `mocks(seed)` gives the makers `deck`, `deckVersion`, `slot`, `cardRef`, `printingRef`, `strongRef` and `versionRef`, and `mock` for any other schema. The same seed gives the same records in the same order, and two calls of one maker give two records.
- Every record is valid by its schema and has whatever else the schema allows: a made-up deck may have a format, a description, a `head` and a `forkedFrom`. A field given as `undefined` is left out.
- What a test passes replaces what was made up and is not checked, so a test of a record that is not valid passes one.
- A list has at most three items past the fewest its schema asks for, where a deck may hold two thousand slots.
- A Scryfall id and an oracle id are UUIDs, which the schemas do not ask for; no id names a real card.

## Not here

- **The schemas check what the published Lexicon checks, and no more.** A Scryfall id is a string of 36 bytes to both: that it is a UUID, and that it names a real card, are not checked.
- **Publishing.** This package holds the documents. Whether they can be resolved on the network (a `_lexicon` DNS record and `com.atproto.lexicon.schema` records) is separate from it, and a PDS stores a record whose lexicon it cannot resolve.
- **Collections, binders and trades.** Only what a deck needs is defined so far.

## Licence

MIT (see [`LICENSE.md`](./LICENSE.md)). mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast, and not affiliated with Scryfall, whose identifiers the records use.
