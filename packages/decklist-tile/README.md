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

| Entry                         | Runs in                    | What it has                                                                                               |
| ----------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------- |
| `@mtgkit/decklist-tile/view`  | anywhere                   | What a view of a deck shows, and the deck as plain text and as Markdown. Nothing of a PDS or of Scryfall. |
| `@mtgkit/decklist-tile/decks` | anywhere, Workers included | The view, the card lookups, and decks on a PDS.                                                           |
| `@mtgkit/decklist-tile`       | Node                       | All of that, and tiles: building one reads the tile's own files from disk.                                |

## Decks on a PDS

- `saveDeck(account, deck)` writes a new record and returns its `uri` and `cid`. The deck is checked against its schema first, because a PDS that does not know the lexicon stores whatever it is given.
- `readDeck(handle, uri)` reads one back, and `listDecks(handle, repo)` every deck of a repository, newest first. Reading needs no session: `reader("https://pds.example")` is a `handle` for anyone. A record under the collection that is not a deck is still listed, without a `deck`, so that it can be found and deleted.
- `updateDeck(account, rkey, change, now)` reads the record and writes what `change` makes of it over the version it read. A change made somewhere else in between is refused by the PDS (`InvalidSwap`) and not written over.
- `deleteDeck(account, rkey)` deletes one.
- A call the PDS refuses throws a `PdsError`, whose `code` is the error the PDS named, such as `RecordNotFound`.

A `Session` is a DID and a function that makes calls to that account's PDS (`{ did, handle }`). `signIn(origin, identifier, password)` makes one from a password or an app password. With OAuth, make it from your OAuth session's own authenticated `fetch`: nothing here depends on how the calls are signed.

## Card data

Records hold references to cards and nothing else, so what a card costs, says and looks like is looked up on [Scryfall](https://scryfall.com/docs/api) when a deck is imported and when it is shown:

- `fetchCatalogue(arenaDeck, sets, lookUp)`: every card of an Arena deck, with Arena's set codes read as Scryfall's by `sets`. This is the `Catalogue` that `importArena` and `exportArena` take.
- `fetchCards(deck, lookUp)`: the cards a saved record names.
- `fetchSets(scryfall)`: Scryfall's set codes with Arena's where they differ, which is all that writing a deck back as an Arena export needs. Scryfall asks its clients to keep what it says for a day: keep these, and pass the copy to `fetchCatalogue`.

`lookUp` is what the cards are asked of: a function from the identifiers Scryfall's `/cards/collection` takes to the cards found, each asked for once. `fromScryfall(scryfall)` is Scryfall's API, through a client of [`@mtgkit/scrykit`](https://github.com/Saeris/mtgkit/tree/main/packages/scrykit) (`createScryfall`), which names your application to Scryfall, sends 75 cards a request a page at a time and half a second apart as Scryfall's rate limits require, and sends nothing while a 429's wait lasts; make one client and share it. It reads only the fields of a card a deck keeps (`@mtgkit/scrykit/dataset`'s `card`), not the whole card, which takes about half the time and refuses no card for a field the deck never reads. Anything that answers the same will do, such as an index of Scryfall's bulk data (`@mtgkit/scrykit/dataset`) that asks `fromScryfall` only for what it does not have, which is what Upkeep does. A card that is not found is left out, and the deck keeps it as a card known by name.

## A view of a deck

`viewDeck(deck, catalogue)` works out what a page shows, and draws nothing: the deck's `name` and a one-line `summary`, its `colours`, its mana `curve` (and the same by card type), how its costs are spread over the colours (`symbols`), its `boards` with a row per card (quantity, name, type group, mana value, cost symbols, and what each face says), and a `cover`: the art of its commander, or of the spell it has most copies of. Scryfall asks that a card's art is shown with its artist's name, so the two come together. The pictures are Scryfall's WebP ones, each face's whole card (488 × 680) and the cover's art alone (626 × 457), at Scryfall's own addresses. A site that keeps a copy of them gives `viewDeck` a third argument, a function from Scryfall's address for a picture to its own, and every picture of the view is at the address it gives.

`byType(rows)` and `byManaValue(rows)` group a board's rows, and `asText(view)` and `asMarkdown(view, link)` write the deck out for pasting elsewhere. For where a deck is told about in a line, such as a link's preview, `colourName(view.colours)` says its colours as players do ("Izzet", "Mono-red", "Four-colour") and `keyCards(view, count)` names the cards it is about: its commanders, then the spells it runs the most copies of.

## A Web Tile

A [Web Tile](https://dasl.ing/tiles.html) is a small page with all of its files, published as a record, which an app that knows tiles can show in a post. From Node:

```ts
import { buildTile, publishTile, shareTile } from "@mtgkit/decklist-tile";

const tile = buildTile(deck, catalogue, uri);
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

The tile is the deck written out in full: its cards by type with their mana costs drawn, what each card says in a popover, the Arena export to copy, and the record itself as `/deck.json`. It reads without its script, and loads nothing from outside itself, so it has no card pictures.

`shareTile` writes an ordinary Bluesky post with a link card and one field more, a reference to the tile's record. That is a convention a few apps read, not a lexicon: an app that does not know it shows the link card, which goes to `link`.

## Not checked, and not here

- **Tiles in the apps that show them.** The tile is tested in a browser through the reference tile loader, on a sandboxed PDS. How any particular app displays it has not been checked.
- **Rate limits.** Scryfall asks for no more than ten requests a second. Nothing here waits between requests; a deck needs one or two.
- **OAuth.** The package makes calls through whatever `handle` it is given, and has no OAuth client of its own.
- **Private decks.** Records are written to the account's public repository.

## Licence

The code is MIT (see [`LICENSE.md`](./LICENSE.md)). A built tile carries mana symbols and a stylesheet from [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana), whose own licence describes their terms. Card data and pictures are Scryfall's and Wizards of the Coast's, fetched when asked for and not part of this package. mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast.
