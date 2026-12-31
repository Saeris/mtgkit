# @mtgkit/decklist-tile

Magic: The Gathering decks on an [AT Protocol](https://atproto.com) PDS, as `dev.mtgkit.test.deck` records: save, read, list, change and delete them, look up their cards on Scryfall, work out what a view of a deck shows, and share one as a [Web Tile](https://dasl.ing/tiles.html). It is what [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep) is built on.

```sh
npm install @mtgkit/decklist-tile @mtgkit/arena @mtgkit/scrykit
```

> [!WARNING]
>
> **Early.** The record's lexicon is under a test namespace (see [`@mtgkit/lexicons`](https://github.com/Saeris/mtgkit/tree/main/packages/lexicons)), and Web Tiles are themselves an experiment. Expect breaking changes before 1.0.

```ts
import { parseArena } from "@mtgkit/arena";
import { importArena } from "@mtgkit/arena/deck";
import {
  fetchCatalogue,
  fetchSets,
  fromScryfall,
  saveDeck,
  signIn,
  viewDeck
} from "@mtgkit/decklist-tile/decks";
import { createScryfall } from "@mtgkit/scrykit";

const scryfall = createScryfall({ userAgent: "MyDeckApp/1.0" }); // one for the whole program: Scryfall's pace is its own
const catalogue = await fetchCatalogue(
  parseArena(text),
  await fetchSets(scryfall), // Scryfall's set codes, with Arena's
  fromScryfall(scryfall) // and the cards the deck names
);
const deck = importArena(text, catalogue, new Date().toISOString());

const account = await signIn(
  "https://pds.example",
  "alice.example",
  appPassword
);
const { uri } = await saveDeck(account, deck);

const view = viewDeck(deck, catalogue); // its name, colours, mana curve and boards, ready to draw
```

The guide at [mtgkit.dev/guides/decklist-tile](https://mtgkit.dev/guides/decklist-tile/) covers the same ground.

## Entry points

| Entry                         | Runs in                    | What it has                                                                                                       |
| ----------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/decklist-tile/view`  | anywhere                   | What a view of a deck shows, and the deck as plain text and as Markdown. Nothing of a PDS or of Scryfall.         |
| `@mtgkit/decklist-tile/decks` | anywhere, Workers included | The view, the card lookups, and decks on a PDS.                                                                   |
| `@mtgkit/decklist-tile/tile`  | anywhere, Workers included | A tile drawn from files it is handed, and its record on a PDS: published, published again at one key, taken away. |
| `@mtgkit/decklist-tile`       | Node                       | All of that, and `buildTile`, which reads the tile's own files from disk.                                         |

## Decks on a PDS

- `saveDeck(account, deck)` writes a new record, with its first version (see [A deck's history](#a-decks-history)), and returns the deck's `uri` and `cid`. The deck is checked against its schema first, because a PDS that does not know the lexicon stores whatever it is given.
- `readDeck(handle, uri)` reads one back (`readDeckVersion(handle, uri)` gives `{ deck, cid }`, the version read), and `listDecks(handle, repo)` every deck of a repository, newest first. Reading needs no session: `reader("https://pds.example")` is a `handle` for anyone. A record under the collection that is not a deck is still listed, without a `deck`, so that it can be found and deleted.
- `updateDeck(account, rkey, change, now)` reads the record and writes what `change` makes of it over the version it read. A change made somewhere else in between is refused by the PDS (`InvalidSwap`) and not written over. Pass `{ from: cid }` as a fifth argument when the change was made from a version read earlier, such as a deck edited on a page: one changed somewhere else since then is refused the same way, before anything is written, whether or not the PDS checks `swapRecord`. A change that leaves the deck the same deck (`sameDeck`) writes nothing, and the result's `changed` says which it was.
- `deleteDeck(account, rkey)` deletes one, and every version of it, in one write.
- A call the PDS refuses throws a `PdsError`, whose `code` is the error the PDS named, such as `RecordNotFound`.
- Every call is made by [`@atcute/client`](https://github.com/mary-ext/atcute). For a method this package has no function for, `query(handle, method, params)` and `procedure(handle, method, body)` call it by name and return what the PDS answered, unread, and `clientOf(handle)` is the client itself.

### A deck's history

A PDS keeps a record as it is now, and nothing of what it was. So each save that changes a deck also writes the whole deck, as it then is, as a `dev.mtgkit.test.deckVersion` record. A version names the version it was made from (`parents`), as a commit names its parent in git, and the deck's record names the last of them (`head`). Both name a version by its record key and the CID of what was there, and not by where it is, so a deck and its versions are the same records wherever they are kept.

- `updateDeck(…, { message })` keeps what the deck's owner says changed with the version. A deck that had no versions (one written before they were kept, or by another tool) has what it was kept first, as the version its first change is made from.
- `listVersions(handle, repo, rkey)` gives `{ versions, whole }`: the deck's versions, the last saved first, each as `{ uri, cid, version }`. Every deck's versions are in one collection, read a hundred at a time until the deck's first is met; `whole` is false when the repository has more than the ten requests it makes by default reached (`{ pages }` asks for more or fewer). `readVersion(handle, uri)` reads one.
- A **fork** is a copy that says what it was copied from: `saveDeck(account, deck, { forkedFrom })`, where `forkedFrom` is `originOf(uri, await readDeckVersion(handle, uri))`, the version the other deck is at, or its own record where it has no versions. The copy's record says so (`forkedFrom`), by the address of what was copied. Its versions do not: a copy's first version is made from nothing, as any deck's is.
- A deck saved while `head` and `parents` were addresses is left as it was written and read as what it would be now: `listDecks`, `readDeckVersion`, `listVersions` and `readVersion` give it by key, and its next save writes it so.
- `contentOf(deck)` is what a deck or a version is without when and where it was written, and `sameDeck(a, b)` whether two are the same deck to a reader.

### Decks in a space

A deck that is not public is kept in a space: AT Protocol's permissioned data, on a PDS that has it (see [`@mtgkit/lexicons`](https://github.com/Saeris/mtgkit/tree/main/packages/lexicons#decks-that-are-not-public)). The same functions read and write it there.

- `openSpace(account, type, skey)` makes the account's space of that kind and key where there is none, and gives its address either way; `spaceAt(did, type, skey)` is the address alone.
- `inSpace(account, space)` is the account with its decks in that space: `saveDeck`, `updateDeck` and `deleteDeck` given it write there, and the addresses they return are of records in the space.
- `moveDeck(account, rkey, to)` moves a deck and every version of it to the space at `to`, or to the repository where `to` is `undefined`, from wherever the session says it is. The records are written as they were, under the same keys, so its history and every CID are what they were. It is written where it is going before it is deleted where it was: a move that fails leaves the deck in one place or in both and never in neither, and moving it again finishes it. It answers `{ uri, cid, was, forgot }`: the deck's new address, and the CID of its record before and after.
- A deck moved to the repository no longer says what it was copied from (`forkedFrom`) where that is a record in a space, since the address would tell everyone that the record is there. `forgot` says that it did, and the deck's CID is then another.
- `moveDeck` throws a `MoveError`, having moved nothing, when the deck has more history than it reads (`code: "history"`: two thousand of the account's versions, of all its decks) or when the destination has a version at one of the deck's keys that is not the same version (`code: "differs"`).
- `listDecks(handle, repo, space)` and `listVersions(handle, repo, rkey, { space })` list from a space, and `readDeckVersion` and `readVersion` read whichever an address names. `recordAt(did, collection, rkey, space?)` is a record's address in either, and `placeOf(uri)` takes one apart.
- Reading a space needs a session the space lets in: `reader()` is nobody, and is refused. A space that was never made answers as a record that is not there (`RepoNotFound` or `SpaceNotFound`).
- A space's writes take no `swapRecord`, so `updateDeck` cannot have the PDS refuse a change made somewhere else between its read and its write. `{ from }` is checked as it is for a repository.

A `Session` is a DID and a function that makes calls to that account's PDS (`{ did, handle }`). `signIn(origin, identifier, password)` makes one from a password or an app password. With OAuth, make it from your OAuth session's own authenticated `fetch`: nothing here depends on how the calls are signed.

## Card data

Records hold references to cards and nothing else, so what a card costs, says and looks like is looked up on [Scryfall](https://scryfall.com/docs/api) when a deck is imported and when it is shown:

- `fetchCatalogue(arenaDeck, sets, lookUp)`: every card of an Arena deck, with Arena's set codes read as Scryfall's by `sets`. This is the `Catalogue` that `importArena` and `exportArena` take.
- `fetchCards(deck, lookUp)`: the cards a saved record names.
- `fetchSets(scryfall)`: Scryfall's set codes with Arena's where they differ, which is all that writing a deck back as an Arena export needs. Scryfall asks its clients to keep what it says for a day: keep these, and pass the copy to `fetchCatalogue`.

`lookUp` is what the cards are asked of: a function from the identifiers Scryfall's `/cards/collection` takes to the cards found, each asked for once. `fromScryfall(scryfall)` is Scryfall's API, through a client of [`@mtgkit/scrykit`](https://github.com/Saeris/mtgkit/tree/main/packages/scrykit) (`createScryfall`), which names your application to Scryfall, sends 75 cards a request a page at a time and half a second apart as Scryfall's rate limits require, and sends nothing while a 429's wait lasts; make one client and share it. It reads only the fields of a card a deck keeps (`@mtgkit/scrykit/dataset`'s `card`), not the whole card, which takes about half the time and refuses no card for a field the deck never reads. Anything that answers the same will do, such as an index of Scryfall's bulk data (`@mtgkit/scrykit/dataset`) that asks `fromScryfall` only for what it does not have, which is what Upkeep does. A card that is not found is left out, and the deck keeps it as a card known by name.

## A view of a deck

`viewDeck(deck, catalogue)` works out what a page shows, and draws nothing: the deck's `name` and a one-line `summary`, its `colours`, its mana `curve` (and the same by card type), how its costs are spread over the colours (`symbols`) and how many of its lands and other permanents make each of those colours (`sources`), its `boards` with a row per card (quantity, name, type group, mana value, cost symbols, whether it is legendary, its printing's rarity, its EDHREC rank, and what each face says), and a `cover`: the art of its commander, or of the spell likely to matter most to it. Scryfall asks that a card's art is shown with its artist's name, so the two come together. A planeswalker's art is marked `framed`: Scryfall's crop of it has the card's black frame down its sides, so whatever shows it draws it `FRAMED` times the size (1.1, from `@mtgkit/decklist-tile/view`) about the middle of its width and hides what is then past the edges, as the tile does. The pictures are Scryfall's WebP ones, each face's whole card (488 × 680) and the cover's art alone (626 × 457), at Scryfall's own addresses. A site that keeps a copy of them gives `viewDeck` a third argument, a function from Scryfall's address for a picture to its own, and every picture of the view is at the address it gives.

A row's `card` says the card's Oracle id too (`oracle`, where its data has one), the id every printing of a card shares, for a page that links a row to the card itself; and for a card that is in no deck, `facesOf(card, picture)` is what a view shows of its faces and `scryfallPage(card)` its page on Scryfall, both from `@mtgkit/decklist-tile/view`.

`byType(rows)` and `byManaValue(rows)` group a board's rows, `byImpact(rows, { commander })` puts first the cards likely to matter most to a deck where only the first few of a list are shown (the most copies, then legendary cards, then the cards Commander decks play most in a deck a commander leads, or the rarer printings in any other, then the higher mana value), and `asText(view)` and `asMarkdown(view, link)` write the deck out for pasting elsewhere. For where a deck is told about in a line, such as a link's preview, `colourName(view.colours)` says its colours as players do ("Izzet", "Mono-red", "Four-colour") and `keyCards(view, count)` names the cards it is about: its commanders, then its spells in that order.

## A Web Tile

A [Web Tile](https://dasl.ing/tiles.html) is a small page with all of its files, published as a record, which an app that knows tiles can show in a post. From Node:

```ts
import {
  buildTile,
  publishTile,
  shareTile,
  VERSION
} from "@mtgkit/decklist-tile";

const tile = buildTile(
  deck,
  catalogue,
  saved, // the { uri, cid } that saveDeck(), updateDeck() or listDecks() gave
  {
    art: { bytes, contentType: "image/webp" }, // the art of viewDeck(deck, catalogue).cover, fetched by you
    picture: {
      bytes: jpeg,
      contentType: "image/jpeg",
      width: 1200,
      height: 630
    }, // the deck as a picture, drawn by you
    by: "@alice.example",
    legal: ["Pioneer", "Modern"],
    generator: `my-app ${VERSION}` // what made it, for you to read back
  }
);
const published = await publishTile(account, tile, now); // each file as a blob, then the ing.dasl.masl record
await shareTile(
  account,
  {
    text: "My list for Friday",
    tile: published,
    title: tile.name,
    description: tile.description,
    link
  },
  now
);
```

The tile is the picture a link to the deck unfurls with, whole and to be used: the deck's name over the art of the card that stands for it, its colours and size, its mana curve by card type, and its whole list by type, each group beside its type's colour, with no name cut short. Each card's name opens what the card says, the list regroups by mana value, and the Arena export is there to copy, with the record itself as `/deck.json`.

Its boards are under tabs, so that a tile is as tall as the board it shows and a sideboard is a press away: the deck (with its commander and its companion), each other board, a hand, and the deck as MTG Arena imports it, to copy or to keep as a file. The hand is seven cards dealt off the top of the main deck shuffled, as the game deals one: "Mulligan" is seven more with one card owed to the bottom of the deck for each time the hand was taken again, chosen by whoever holds it, and "Draw a card" is the next card off the top. Each card in hand has its type's symbol before its name, and opens what it says, as it does in the list.

It reads without its script, in the light or dark its reader has chosen: the tabs and the hand are then not there, and the boards are one under the other, with the Arena export after them.

A tile loads nothing from outside itself, so everything it shows is one of its files, and the last argument is what the record and the catalogue cannot give it. All of it is optional:

- **`art`** is the bytes of one picture: the art of the card `viewDeck(deck, catalogue).cover` names, whose `url` is Scryfall's address for it. The tile credits it to the artist the catalogue names, as Scryfall asks of art shown without its card. A tile given none, or built for a deck with no card the catalogue knows, has no art and credits nobody. The cards' own pictures are not in a tile: one for every card would make it several megabytes and slow to start.
- **`picture`** is the deck as a picture, with its width and height in pixels, which the tile names as its one `screenshots` entry. A host that shows a tile where it cannot run one shows that: [appmosphe.re](https://appmosphe.re) makes it the picture of a link to the tile's page, and of the tile in its lists. Give it the picture a link to the deck unfurls with, 1200 × 630 as a JPEG or a PNG, which is what the platforms that show a link's picture read. A tile given none names no picture, and such a host has only the tile's icon: the mana mark of each of the deck's colours on that colour's disc, the discs overlapping in a ring where there are several.
- **`by`** is whose deck it is, as it is to be said.
- **`legal`** is the formats the deck is legal in, by name, as you worked them out ([`@mtgkit/formats`](https://mtgkit.dev/guides/formats/) says which). A tile told none says nothing of formats.
- **`generator`** is what made the tile, in your own words, which `publishTile` writes beside the tile in its record. A published tile is a snapshot and stays as it was made, so a tile made before this package gave tiles tabs has none. `VERSION` is this package's way of making a tile, a number raised whenever a tile made now would differ from one made before of the same deck: say it in `generator`, with whatever of your own goes into a tile, and a tile whose record says something else is one to make again.

A deck's commanders are named under its name. The name is set in Beleren ([`@mtgkit/beleren`](https://mtgkit.dev/guides/beleren/)), whose Latin letters travel in the tile; the tile of a 75-card deck, with its art and the face, is under 200 kB.

`shareTile` writes an ordinary Bluesky post with a link card and one field more, a reference to the tile's record. That is a convention a few apps read, not a lexicon: an app that does not know it shows the link card, which goes to `link`.

### Anywhere but Node

`buildTile` reads the tile's own files from disk: its stylesheet and script, the mana symbols' stylesheet and sprite, the Beleren face, and the mark that is its icon. Where there is no disk, as in a Worker, `drawTile` from `@mtgkit/decklist-tile/tile` is the same function with those files handed to it, as text and bytes, by whatever can read them there. With Vite:

```ts
import face from "@mtgkit/beleren/files/beleren-latin-700-normal.woff2?inline";
import css from "@mtgkit/decklist-tile/files/tile.css?raw";
import script from "@mtgkit/decklist-tile/files/tile.js?raw";
import { drawTile, publishTile } from "@mtgkit/decklist-tile/tile";
import mana from "@mtgkit/mana/css?raw";
import sprite from "@mtgkit/mana/sprite.svg?raw";
import c from "@mtgkit/mana/svg/c.svg?raw";
import u from "@mtgkit/mana/svg/u.svg?raw";

const tile = drawTile(
  deck,
  catalogue,
  {
    css,
    script,
    mana,
    sprite,
    face: Uint8Array.from(atob(face.slice(face.indexOf(",") + 1)), (char) =>
      char.charCodeAt(0)
    ),
    marks: { u, c } // and w, b, r and g: the icon is the marks of the deck's colours, or `c`
  },
  saved,
  { by: "@alice.example" }
);
```

The sprite is two thirds of a megabyte, of which a tile carries the few glyphs it draws: where a bundle has a size to keep to, read it at run time from wherever the app already serves it. `tileAssets()`, from the Node entry, is the same files read from disk.

### One tile for one deck

`publishTile(account, tile, now)` writes a new record each time. An app that keeps a tile for a deck gives it a key, `publishTile(account, tile, now, rkey)`: the record is written at that key, over the tile that was there, so the deck has one tile, which is the deck as it now is. A tile's key is a TID, as a deck's is, so the deck's own key will do, and the tile is then found from the deck (`at://<did>/ing.dasl.masl/<the deck's key>`). `removeTile(account, rkey)` takes it away, and does nothing where there is none.

### The deck as it is now

A tile is a snapshot: it is made when the deck is shared, and a deck renamed, changed or deleted afterwards still shows as it was. Given the record's `uri` and `cid`, the tile also asks for the record as it is now, from a host that speaks `atproto`, a tiles protocol for AT Protocol records that has been [proposed](https://tangled.org/ngerakines.me/tp-atproto) for Web Tiles. It is a proposal, not an adopted DASL specification, and it changes as it is discussed. The tile's manifest declares one read, of that record and nothing else, and nobody has to sign in for it:

```json
"protocols": {
  "atproto": {
    "signIn": "optional",
    "scopes": [
      "repo:dev.mtgkit.test.deck?action=read&repos=did:plc:example&rkey=3n4dsbzrluo2o"
    ]
  }
}
```

The repository is named by the deck's own DID, not by the proposal's `author`, which stands for whoever published the tile: they need not be the deck's owner, and a tile loaded from a file has no author at all. `/deck.json` carries the record's CID beside it.

- **On a host that does not speak the protocol** (such as `@dasl/tile-loader` with `@dasl/tile-server`, whose runtime serves no module of that name), the tile is the snapshot, as it always was. Its script finds no `/.well-known/web-tiles/atproto.js` and does nothing more.
- **On a host that does**, the tile shows the snapshot first, and asks for the record once the host says that reading it is `ready`. A record with the same CID changes nothing. One that has changed gives the tile its name as it is now, and a quiet line under it: "Changed by its owner since it was shared: the cards below are as they were then." The cards are not drawn again from the record, because a card the deck has gained since would have no cost or text in the tile. A record that is gone gives the line "Deleted by its owner since it was shared." Any other answer, and any context in which the read is not `ready`, leaves the tile as it is.
- **A deleted record is a guess.** The proposal has no answer for a record that is not there, and its reference runner answers `failed`, as it does when a PDS cannot be reached. The tile takes `ready` with a `null` value to mean that the record is gone, and `failed` to mean that nothing is known, so on a host that answers as the reference runner does, a deleted deck still shows as the snapshot.

With only a `uri`, or none, the tile declares nothing and is a snapshot everywhere. `@dasl/tile-lexicon` 4.1 does not name `protocols` in `ing.dasl.masl` yet (the proposal adds it), and a lexicon lets a record carry fields it does not name: `publishTile` writes the field into the manifest, where its CID covers it, and the tile loader passes it by.

## Not checked, and not here

- **Tiles in the apps that show them.** The tile is tested in a browser through the reference tile loader, on a sandboxed PDS. How any particular app displays it has not been checked. Its `atproto` side is tested against a host written for the test, which serves the protocol's module and answers `getRecord`, not against the proposal's reference runner or any app.
- **Rate limits.** Scryfall asks for no more than ten requests a second. Nothing here waits between requests; a deck needs one or two.
- **OAuth.** The package makes calls through whatever `handle` it is given, and has no OAuth client of its own.
- **Private decks.** Records are written to the account's public repository.

## Licence

The code is MIT (see [`LICENSE.md`](./LICENSE.md)). A built tile carries mana symbols and a stylesheet from [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana), whose own licence describes their terms. Card data and pictures are Scryfall's and Wizards of the Coast's, fetched when asked for and not part of this package. mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast.
