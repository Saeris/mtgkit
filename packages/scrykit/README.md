# @mtgkit/scrykit

Tools for [Scryfall](https://scryfall.com)'s API and card data, in layers: a client for Scryfall's API, a service for a serverless runtime that answers from Scryfall's API or from a copy of its data, and that copy, the dataset. This release has the client and the dataset; the service is planned.

The client asks Scryfall's API from anywhere `fetch` runs (a Worker, Node, a browser), one function per endpoint, and keeps to Scryfall's rules for it so that the application using it cannot break them by accident: it names the application in every request, keeps requests as far apart as Scryfall's rate limits ask, and after a 429 sends nothing until Scryfall's wait is over.

The dataset is a private, read-only index of Scryfall's card data, for an app that looks up many cards at once: build it from Scryfall's bulk files, publish it to an S3-compatible bucket such as Cloudflare R2, and look cards up in it from a Worker by set and collector number, Scryfall id, Oracle id or name. It ships tooling, never data: whoever runs it downloads Scryfall's files and keeps the index for their own app.

```sh
npm install @mtgkit/scrykit
```

> [!WARNING]
>
> **Early.** It is built for [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep), which looks cards up in the index first and asks Scryfall's API through the client for the rest. The index's layout has a format number, and a reader refuses an index of another; expect both layers to change before 1.0.

```ts
import { createScryfall, getCardByName, searchCards } from "@mtgkit/scrykit";

// Made once, and shared by everything that asks Scryfall: the pace it keeps, and its wait after a 429, are its own.
const scryfall = createScryfall({ userAgent: "MyDeckApp/1.0" });

const command = await getCardByName(scryfall, { fuzzy: "aust comm" });
const { data, has_more } = await searchCards(scryfall, { q: "t:goblin" });
```

```ts
import { createCardIndex } from "@mtgkit/scrykit/dataset";

// In a Worker, with the bucket bound as CARDS. Made once, outside the request handler, so that requests share its copy of the pointer and the manifest.
const index = createCardIndex({
  get: async (key) => (await env.CARDS.get(key))?.text() ?? null
});

const { found, missing, reads } = await index.lookup([
  { set: "thb", collector_number: "229" },
  { name: "Fire // Ice" },
  { oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99" }
]);
// found: the cards, each once; missing: what the index does not have, to ask Scryfall's API for; reads: what the lookup cost.
```

The guide at [mtgkit.dev/guides/scrykit](https://mtgkit.dev/guides/scrykit/) covers the same ground.

## Scryfall's terms, and why the dataset exists

Scryfall's API answers a client that asks too fast with HTTP 429 and shuts it out for 30 seconds, and its [rate limits page](https://scryfall.com/docs/api/rate-limits) says what to do instead: "If you need to rapidly look up card names, prices, or resolve a large number of card images, you must use the bulk data files." Its card lookups take two requests a second, so a Worker importing decks for several people at once is refused. Scryfall also asks clients to "cache the data you download from Scryfall or process it locally in your own system, at least for 24 hours".

Its [terms of use for the data](https://scryfall.com/docs/api) shape what this package is:

- Scryfall provides the data "free of charge for the primary purpose of creating additional Magic software, performing research, or creating community content".
- "You may not simply repackage, republish, or proxy Scryfall data. Your software must create additional value for end-users." So the index is private: the bucket has no public address, nothing here serves it to anyone, and the package contains no card data.
- "You may not 'paywall' access to Scryfall data." An app built on either layer must not either: no payments, subscriptions, surveys or follows in exchange for it, and card data open to anyone without an account or with a free one.
- Scryfall's name and logos may not be used in a way that says Scryfall endorses you, and its data may not be used for another game, or to suggest it is of one.
- Card pictures may not be cropped (the copyright line and the artist's name stay), distorted, blurred or recoloured, watermarked, or shown as if someone other than Wizards of the Coast made the card. The art alone (`art`, or `art_crop` until it stops) has to be shown with the artist's name and the copyright, or with the whole card, in the same view.
- Requests to the API "must include a User-Agent header and an Accept header", and the User-Agent "must be accurate to your usage context": the client sends the one it is made with, and the dataset's commands send `mtgkit-scrykit/0.0`.

Scryfall may restrict or block an application that keeps mishandling its data or pictures.

The [bulk data page](https://scryfall.com/docs/api/bulk-data) says the files are made "once every 12-24 hours" (about 10:00 and 22:00 UTC in December 2026), and that for gameplay data "downloading card data once per week or right after set releases would most likely be sufficient". A build makes two API requests (`/bulk-data` and `/sets`) and downloads one file from `data.scryfall.io`, which has no rate limit.

## Entry points

| Entry                           | Runs in                    | What it has                                                                                                                                    |
| ------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/scrykit`               | anywhere `fetch` does      | The client: `createScryfall`, a function for each of Scryfall's endpoints, the schemas of its objects, and its errors.                         |
| `@mtgkit/scrykit/dataset`       | anywhere, Workers included | `createCardIndex`, `createNameMatcher`, and `card`, the [Valibot](https://valibot.dev) schema of what is kept of a card, with its `Card` type. |
| `@mtgkit/scrykit/dataset/node`  | Node                       | `fetchSource`, `build`, `publish` and `check`, which the command below runs, and `fromDirectory`, a store over a folder.                       |
| `scrykit dataset` (the command) | Node 24 or later           | `fetch`, `build`, `check` and `publish`.                                                                                                       |

Neither `@mtgkit/scrykit` nor `@mtgkit/scrykit/dataset` imports the other, or anything of Node's.

`card` is the shape [`@mtgkit/decklist-tile`](https://github.com/Saeris/mtgkit/tree/main/packages/decklist-tile) reads Scryfall's API answers with, so a card from the index and a card from the API are the same.

The dataset's `card` is not Scryfall's Card: it is the little of a card the index keeps. The client's `scryfallCard` (type `ScryfallCard`) is Scryfall's whole Card object: the client names the schema and the type of each of Scryfall's objects after it, with `scryfall` or `Scryfall` in front.

## The client

```ts
import {
  createScryfall,
  getCardCollection,
  pages,
  RateLimitError,
  ScryfallError,
  searchCards
} from "@mtgkit/scrykit";

const scryfall = createScryfall({ userAgent: "MyDeckApp/1.0" });

// Every page of a search, one after another, half a second apart.
for await (const { data } of pages((page) =>
  searchCards(scryfall, { q: "t:goblin", page })
)) {
  // 175 cards a page
}

// Any number of cards, sent 75 a request, the answers made one.
const { data, not_found } = await getCardCollection(scryfall, {
  identifiers: [
    { set: "thb", collector_number: "229" },
    { name: "Ancient Tomb" }
  ]
});

try {
  await searchCards(scryfall, { q: "t:goblin t:planeswalker pow>50" });
} catch (error) {
  if (error instanceof ScryfallError && error.status === 404) {
    // Nothing matched: Scryfall answers 404 to a search that finds nothing, and to a card it does not have.
  } else if (error instanceof RateLimitError) {
    // Nothing was sent. Ask again in error.seconds, or answer from what is kept.
  }
}
```

### Making a client

`createScryfall(options)` takes:

- `userAgent`, required: the application's name and version, such as `MyDeckApp/1.0`. Scryfall requires a User-Agent "accurate to your usage context" and says not to let an HTTP library choose one, so there is no default. In a web page, pass `browser: true` instead: Scryfall asks that the browser's own User-Agent be kept there, and none is set.
- `fetch`, `now` and `sleep`: what sends a request, the clock, and what waits. `globalThis.fetch`, `Date.now` and a timer unless given; a test passes its own, and never waits or touches the network.
- `headers`: more headers for every request. `Accept` and `User-Agent` stay the client's own. Scryfall's documentation (read 12 December 2026) mentions no API key or access token, and its API needs none; this is where one would go if it ever did.
- `origin`: `https://api.scryfall.com` unless given, such as a local stand-in in an app's tests.

Make one client for a program, or for a Worker's isolate, and share it: its pace and its wait after a 429 are its own, and two clients ask twice as fast. Isolates elsewhere on Cloudflare's network keep their own.

### Scryfall's rate limits

What [its rate limits page](https://scryfall.com/docs/api/rate-limits) says, read 12 December 2026, and what the client does:

| Requests                                                                 | Scryfall's limit | The client sends them  |
| ------------------------------------------------------------------------ | ---------------- | ---------------------- |
| `/cards/search`, `/cards/named`, `/cards/random` and `/cards/collection` | 2 a second each  | 500 ms apart, together |
| `/cards/manifest`                                                        | 10 a minute      | 6 s apart              |
| everything else                                                          | 10 a second      | 100 ms apart, together |
| `*.scryfall.io` (pictures, bulk files)                                   | none             | not sent by the client |

A request waits its turn, and requests of a kind made at once go in the order they were made. The four card endpoints share one pace although Scryfall limits each, since asking too fast at any of them shuts the client out of all.

Scryfall answers a client that asks too fast with 429 and limits it for 30 seconds; "it is not acceptable to ignore HTTP 429 responses", and an application that keeps asking may be banned. After a 429 the client refuses every request, unsent, with a `RateLimitError` that says how many seconds are left, until 30 seconds have passed, or longer if Scryfall's `Retry-After` asks for longer. It never sleeps through the wait or sends a request again by itself; what to do instead (wait, or show what is kept) is the caller's.

Nothing is retried. A 5xx is a `ScryfallError` with its status, for a caller that can wait (an import, say) to try again; a page that has a kept copy to show should show it.

### Endpoints

One function for each of Scryfall's methods ([its documentation](https://scryfall.com/docs/api), read 12 December 2026), each taking the client and an object of what the method takes, by Scryfall's own names. Each has a Valibot schema of what it takes, exported beside it as `<name>Schema`, which a request is checked against before it is sent: one Scryfall would refuse throws Valibot's `ValiError` and spends nothing.

| Function                                            | Scryfall's method                   |
| --------------------------------------------------- | ----------------------------------- |
| `searchCards`                                       | `GET /cards/search`                 |
| `getCardByName` (`exact` or `fuzzy`, and `set`)     | `GET /cards/named`                  |
| `autocompleteCardName`                              | `GET /cards/autocomplete`           |
| `getRandomCard`                                     | `GET /cards/random`                 |
| `getCardCollection` (any number, sent 75 at a time) | `POST /cards/collection`            |
| `getCardById`                                       | `GET /cards/:id`                    |
| `getCardByCollectorNumber` (and `lang`)             | `GET /cards/:code/:number(/:lang)`  |
| `getCardByMultiverseId`                             | `GET /cards/multiverse/:id`         |
| `getCardByMtgoId`                                   | `GET /cards/mtgo/:id`               |
| `getCardByArenaId`                                  | `GET /cards/arena/:id`              |
| `getCardByTcgplayerId`                              | `GET /cards/tcgplayer/:id`          |
| `getCardByCardmarketId`                             | `GET /cards/cardmarket/:id`         |
| `getCardManifest`                                   | `GET /cards/manifest`               |
| `listSets`                                          | `GET /sets`                         |
| `getSetByCode`                                      | `GET /sets/:code`                   |
| `getSetById`                                        | `GET /sets/:id`                     |
| `getSetByTcgplayerId`                               | `GET /sets/tcgplayer/:id`           |
| `getRulingsByCardId`                                | `GET /cards/:id/rulings`            |
| `getRulingsByMultiverseId`                          | `GET /cards/multiverse/:id/rulings` |
| `getRulingsByMtgoId`                                | `GET /cards/mtgo/:id/rulings`       |
| `getRulingsByArenaId`                               | `GET /cards/arena/:id/rulings`      |
| `getRulingsByCollectorNumber`                       | `GET /cards/:code/:number/rulings`  |
| `listCardSymbols`                                   | `GET /symbology`                    |
| `parseMana`                                         | `GET /symbology/parse-mana`         |
| `getCatalog` (`name`, such as `card-names`)         | `GET /catalog/:name`                |
| `listBulkData`                                      | `GET /bulk-data`                    |
| `getBulkDataById`                                   | `GET /bulk-data/:id`                |
| `getBulkDataByType`                                 | `GET /bulk-data/:type`              |
| `listMigrations`                                    | `GET /migrations`                   |
| `getMigration`                                      | `GET /migrations/:id`               |

Only JSON is asked for: the `csv`, `text`, `image` and `file` formats some methods have are not. `pages(page)` reads every page of a list, asking for each with `page(number)` only when it is wanted, so that every page goes through the client and keeps its pace.

### What an answer is

Every answer is read with the schema of what Scryfall's documentation says it is: `scryfallCard`, `scryfallSet`, `scryfallList(item)`, `scryfallRuling`, `scryfallCardSymbol`, `scryfallManaCost`, `scryfallCatalog`, `scryfallBulkData`, `scryfallMigration`, `scryfallCardCollection` and `scryfallManifestEntry`, with their types (`ScryfallCard` and so on). Scryfall "may add fields at any time", and adds values to its lists the same way, so:

- **A field Scryfall adds is kept**, and reaches the caller (read it as `card["new_field"]`); nothing an answer had is dropped.
- **A value Scryfall adds to a list** (a layout, frame effect, game, set type, legality) is read like the ones before it. The values known today are in the types, for an editor to offer; a value of tomorrow is any string.
- **A field the documentation calls Nullable** may be missing or `null`. A field is required only where the documentation says it is always there and every card of the 12 December 2026 `default_cards` file has it: all 120,287 of its cards are read, every field kept.
- **Card pictures.** Scryfall's [post of 14 October 2026](https://scryfall.com/blog/new-webp-images-jpeg-deprecations-237) moved them to WebP: `thumb`, `grid`, `display`, `crop` and `art` replace the JPEGs `small`, `normal`, `large`, `border_crop` and `art_crop`, which stop on 1 January 2027 except `normal`, which goes on as `jpeg`. `png` stays, but may not be linked to from a page after that date. The WebP sizes and `png` are required, the JPEGs optional, so a card is read the same before and after.

The manifest's entries are not described by Scryfall's documentation; their schema is the shape its answer had on 12 December 2026.

`getCardCollection` takes a third argument, a schema each card is read with in place of `scryfallCard`, for a program that keeps only some of a card: `getCardCollection(scryfall, { identifiers }, card)`, with the dataset's `card`, reads what an index keeps of each and nothing else. Reading 75 whole cards takes about twice as long, which counts on a Worker allowed 10 ms of CPU time a request, and a card is then refused only for a field it reads.

### Errors

Each kind of failure is its own class, told apart with `instanceof` and a field, never by a message:

- `ScryfallError`: Scryfall refused the request (400 or more, other than 429), with `status`, `code` (such as `not_found`), `details`, `type` (such as `ambiguous`, for a fuzzy name that matched several cards) and `warnings` from its Error object. A card it does not have, and a search that finds nothing, are `status === 404`. An error page that is not Scryfall's JSON, such as a gateway's 502, is one too, with `code` undefined.
- `RateLimitError`: Scryfall answered 429, or did earlier and its wait is not over; nothing was sent. `seconds` is how long is left.
- `UnexpectedResponseError`: Scryfall answered with success and something that is not JSON or not what its documentation describes, with Valibot's `issues` saying what did not fit.
- A request that does not arrive throws what `fetch` throws, and one the request schema refuses throws Valibot's `ValiError`, before anything is sent.

### Keeping what Scryfall says

Scryfall asks clients to "cache the data you download from Scryfall or process it locally in your own system, at least for 24 hours". The client keeps nothing. Two ways to keep its answers:

- Pass a `fetch` that answers from a cache. It is still paced, and still refused during a 429's wait, since the client cannot tell a kept answer from one that went to Scryfall.
- Wrap the client: anything with its `request` can be passed to the endpoint functions in its place, so one that answers from a cache and asks the client only for what it does not keep skips both.

```ts
import * as v from "valibot";
import { getCardById, type Scryfall } from "@mtgkit/scrykit";

const kept: Scryfall = {
  async request(request) {
    const key = JSON.stringify([request.path, request.query, request.body]);
    const copy = await cache.get(key);
    if (copy !== undefined) {
      return v.parse(request.schema, copy);
    }
    const answer = await scryfall.request(request);
    await cache.put(key, answer, { ttl: 24 * 60 * 60 });
    return answer;
  }
};

const card = await getCardById(kept, {
  id: "56ebc372-aabd-4174-a943-c7bf59e5028d"
});
```

### How it is built

It follows [discordkit](https://github.com/discordkit/discordkit)'s pattern: each endpoint is one module (`src/client/cards/search-cards.ts`) with the schema of what it takes, the function, and a link to Scryfall's page for it, and every endpoint goes through one shared transport (`src/client/scryfall.ts`). Where it differs: the client is a value made by `createScryfall` and passed to each function, rather than a session kept in the module, so that its pace is its own and a test can give it a clock and a `fetch`; answers are always read with their schemas, rather than only when asked; and Scryfall's names are kept as they are (`collector_number`), rather than turned into camel case, as the dataset keeps them.

## What is stored

Everything but one object lives under a generation, named after the time Scryfall made the file it was built from (`20261212T220627Z`). A generation is written whole and never changed.

| Object                           | What it holds                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `current.json`                   | `{ "generation": …, "previous": … }`: which generation is live, and which was before it. Written last; rewriting it is the switch.                                                                                                                                                                                       |
| `g/<generation>/manifest.json`   | Where the file came from (its time, address, size and SHA-256), how many printings there are, each set's printing count, chunk count, name and Arena code, the shard counts, how many names the list has, how many cards have their printings listed and how many rulings there are, and a digest of every other object. |
| `g/<generation>/p/<set>/<n>.tsv` | A set's printings, `<collector number>\t<card JSON>` a line. A printing is in chunk `fnv1a(collector number) mod chunks`.                                                                                                                                                                                                |
| `g/<generation>/i/<n>.tsv`       | `<Scryfall id>\t<set>\t<collector number>`, in shard `fnv1a(id) mod shards`.                                                                                                                                                                                                                                             |
| `g/<generation>/o/<n>.tsv`       | `<Oracle id>\t<set>\t<collector number>` of the printing an Oracle id resolves to.                                                                                                                                                                                                                                       |
| `g/<generation>/n/<n>.tsv`       | `<name of the card's front, lower case>\t<set>\t<collector number>` of the printing a name resolves to.                                                                                                                                                                                                                  |
| `g/<generation>/names.tsv`       | Every card's whole name as Scryfall writes it (`Fire // Ice`), each once, one a line, in code unit order: not tokens, emblems or art cards. One object, read whole, for matching a name as a person wrote it.                                                                                                            |
| `g/<generation>/s/*`             | The search file, in six parts (`cards.tsv`, `ids.bin`, `rank.tsv`, `text.tsv`, `more.tsv`, `oracles.bin`): a row a card, in the same order in each. See "Searching the cards".                                                                                                                                           |
| `g/<generation>/a/<n>.tsv`       | `<Oracle id>\t<JSON>` a line, in shard `fnv1a(Oracle id) mod shards`: every printing of the card as `[set, collector number, Scryfall id, rarity, release date]`, the newest first, then every ruling on it as `[date, source, comment]`, the oldest first. See "A card's printings and rulings".                        |

Chunks and shards are made close to 32 KB. A generation built before the list of names was written has none, and its manifest no count of names. A bare name or Oracle id resolves to one printing: a card before a token, emblem or art card, paper before digital only, the one that looks most as the card is known, a high-resolution scan, English, and the newest. How a printing looks is counted in the ways it is unlike the card's usual printing (`unusual` in `src/dataset/build.ts`): a promo or a variation, borderless, full art, textless or oversized, a showcase, extended-art, inverted or etched frame, foil only, the frame of before 2003, a set made to be collected (Secret Lair, From the Vault, a masterpiece series) or one that reprints another printing's face (The List, Mystery Booster); of a card printed only in such ways, the one with the fewest. Of Scryfall's file of 21 December 2026, the newest alone chose such a printing for about 4,800 cards that have a plainer one, and this chooses another printing for 6,634 of 39,415. Scryfall does not say how it chooses, so it may choose another printing than Scryfall would.

## Matching a name as a person wrote it

A lookup by name finds a name written as Scryfall writes it, in any case. For any other way of writing it, `index.generation()` names the live generation and how many names its list has (none for a generation built before the list), `index.names(generation)` reads the list in one read, and `createNameMatcher(list.split("\n"))` matches against it. `match(written)` answers with:

- `{ kind: "clear", name }`: one card's name, as Scryfall writes it. A name written as it but for its case, its accents (`Lim-Dul`), `ae` for `Æ`, its apostrophes and quotation marks, its spaces and its other punctuation; the front of a card of two faces alone (`delver of secrets` is `Delver of Secrets`); both faces (`fire // ice`, `Fire/Ice`).
- `{ kind: "partial", candidates, more }`: part of a card's name, which only the person can make whole: every word of it is a whole word of a longer name (`Jace`, `Bolt`, `Mind Sculptor`), all of them of one card's. It is not taken for any card, not even for one a slip away (`Bolt` is not `Jolt`), and an app should ask for the whole name. `candidates` are at most five: the cards with its every word, shortest first (a card of two faces by its front), then those it is a slip from; `more` says how many others there are. A name written as a card's is that card's, though longer names have it as a word (`Opt`, `Shock`), and one with a word no longer name has is a slip (`Llanowar Elfs`).
- `{ kind: "ambiguous", candidates }`: the cards it could be, nearest first, at most five. A name a few slips from one or more cards' (a letter added, left out or changed, or two side by side swapped; one slip in a name shorter than ten letters, two from ten, three from fifteen), with those one slip further than the nearest; or a name that several cards are written as but for case and punctuation. A slip with only one card near it is ambiguous too, so that an app shows it rather than hide it.
- `{ kind: "none" }`: no card is near it.

`normalizeName` is what is compared: lower case, without accents or apostrophes, and one space between words. The matcher is pure and needs only the names, so that a page and a Worker match alike, and the service planned could too.

It notes, for each name and each front, how many letters and digits it has and which, and measures a name only against those a slip or three could make it (`match` first looks for one written alike, which has the same letters). Measured on a desktop (Node 26, standing in for a browser's engine) over Scryfall's `/catalog/card-names` of 14 December 2026, which is close to the list a generation keeps: 35,667 names, 634,846 bytes written as the list is, 239,251 gzipped and 197,955 with Brotli. Making a matcher takes about 16 ms the first time in a process and 10 ms once the engine has compiled it; matching a name written as a card's takes a median 0.04 ms, one in another case 0.1 ms, and one with a letter left out 0.9 ms (95th percentile 2.1 ms), most of it in looking for the longer names it could be part of. Of 5,000 names with one letter changed, none was taken as a card's (`clear`), every one was offered the card it was made from, and 6 were offered it second, after another card as near (`Exise` is as near to `Excise` as to `Exile`). Of 4,914 one-word names with one letter left out or changed, 34 (0.7%) became a word of a longer name and so `partial`, an error where a slip is a warning (`Tracer`, for `Tracker`, is a word of Echo Tracer); 23 of them offered the card they were made from among their five candidates. `Jace`, `Bolt`, `Liliana`, `Elspeth` and `Thalia` are `partial`; `Llanowar` and `Sheoldred` are `clear`, as Scryfall has a card of each name (a Vanguard card, and the front of Sheoldred // The True Scriptures). A Worker on the free plan has 10 ms of CPU time a request, which making a matcher goes past: match in the browser, or where a request may spend more.

## Searching the cards

A lookup answers for a card that is already named. To find cards by what they are, each generation keeps a search file: a row a card (not a printing, and not tokens, emblems or art cards), in six parts, so that a page reads only what its search needs.

| Part      | Object          | What a row holds                                                                                                                                                                                                                                                                                                                                                                                               |
| --------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cards`   | `s/cards.tsv`   | Name, mana cost, mana value, colours, colour identity, type line, the rarities of all its printings, a letter a format for where it is legal, and whether it has a picture on each side.                                                                                                                                                                                                                       |
| `ids`     | `s/ids.bin`     | The Scryfall id of the printing a bare name resolves to, 16 bytes a row: the picture a result shows, and what to look the whole card up by.                                                                                                                                                                                                                                                                    |
| `rank`    | `s/rank.tsv`    | Its EDHREC rank, for the order of results.                                                                                                                                                                                                                                                                                                                                                                     |
| `text`    | `s/text.tsv`    | Its rules text in lower case, without reminder text, with its own name written `~`. Read only by a search of the text (`o:`).                                                                                                                                                                                                                                                                                  |
| `more`    | `s/more.tsv`    | What fewer searches ask: the power, toughness and loyalty of each face, its keyword abilities, the mana it makes, how it is laid out, whether it is on the Reserved List or a Commander game changer, and, of all its printings, the games and sets they are in and the year of the first. Its first line names its columns, and a reader finds each by its name. Read only by a search that asks one of them. |
| `oracles` | `s/oracles.bin` | The card's Oracle id, 16 bytes a row: the one id every printing of the card shares, which is what to name the card itself by, as in a link to it, where `ids` names one printing of it. Read only when a result's `oracle` is wanted.                                                                                                                                                                          |

The manifest's `search` gives the number of rows and each part's size and SHA-256. `index.search()` reads that, and `index.searchPart(part, sha256)` gives a part's bytes by its SHA-256, from the live generation or the one before it, so a page that was handed the addresses before a publish still gets what it asked for. A part is named by its bytes: when a day's file leaves one unchanged, its address is the same, and a browser that keeps it does not fetch it again. `createCardSearch({ cards, ids, rank, text, more, oracles })` reads the parts (`text`, `more` and `oracles` may be left out) and searches them:

```ts
import { createCardIndex, createCardSearch } from "@mtgkit/scrykit/dataset";

const found = await index.search();
const part = async (name: "cards" | "ids" | "rank") =>
  (await index.searchPart(name, found.parts[name].sha256)) ?? new Uint8Array();
const text = new TextDecoder();
const search = createCardSearch({
  cards: text.decode(await part("cards")),
  ids: await part("ids"),
  rank: text.decode(await part("rank"))
});

const { rows, problems, needs } = search.search("t:instant c:r mv<=2 f:modern");
search.card(rows[0]); // { name: "Lightning Bolt", cost: "{R}", mv: 1, colors: "R", type: "Instant", id: "…", … }
```

`search(text, { sort, descending, within, among })` answers with the rows found, best first, the search as it was read (`query`), what it could not read of the query (`problems`, sentences for a person; the rest of the query is still searched; `parseQuery` also says `foreign: true` where one of them is a term this search has no word for at all, such as `usd<1`, `a:guay`, `order:usd` or a regular expression, which Scryfall's own search may read, and not a slip in a word of its own), and `needs: "text"` or `needs: "more"` with no rows when the query reads a part that was not given: give it and search again. `sort` is `rank` (the default: a card of exactly the name written first, then by EDHREC rank), `name`, `mv`, `color` (white, blue, black, red, green, then cards of several colours, then of none), `released` (the year of a card's first printing, the newest first) or `power` or `toughness` (the highest any face has, the highest first), and `descending` turns it round, or for those last three, which begin with the most, `descending: false` does. They read the `more` part, put the most played first among cards alike, and put a card with no year or no such number last whichever way they are turned; an `order:` or `direction:` in the query itself is used over either. `within` is a second search that every card found must answer too, such as what a page's filters ask: it is read apart from the text, so that an `or`, or a quotation mark left open while typing, in one does not reach the other, and `query` is then the two as one run of terms, the text's first. `card(row)` gives a row's card, with its `oracle` where the `oracles` part was given, and `standing(row, format)` its standing in a format, by its first letter (`l` legal, `r` restricted, `b` banned, `n` not legal).

`describeQuery(search.search(text).query)` says a search back in words, as what a card it finds is, the way Scryfall does over its results: `t:dragon -mv<=4 game:arena` is "the type includes “dragon” and the mana value is more than 4 and it is on Arena". A page that shows it lets a person see how their search was read. `formatName(key)` is a format's name by Scryfall's key for it (`paupercommander` is Pauper Commander), for a page that lists formats to search by.

`completeQuery(text, search)` is how the last term of a search being typed could be finished, the likeliest first: each is the whole search with the term finished (`text`), the term (`term`), and what it asks in words (`says`). A keyword whose value is one of a list is offered the values that begin as its value does (`t:cre` is `t:creature`, from `search.types`, the words of the cards' type lines with the one most cards have first; `f:` is the formats the file has, those most decks are built for first; and so for `r:`, `c:`, `id:`, `produces:`, `game:`, `in:`, `is:` and `not:`, with the other names players have for a kind of land after the kinds' own; `order:`, `direction:` and `include:` are finished too, each said in words of its own (`order:rel` is `order:released`, "the newest come first"), since they ask nothing of a card; `kw:fl` is `kw:flying`, from `search.keywords`, the keyword abilities the cards have with the one most cards have first, which a reader has once it is given the `more` part, and one of two words is offered in quotation marks, `kw:"first strike"`), and a word of three letters or more that is, or begins, such a value is offered as that term (`modern` is `f:modern`). A value of three letters or more that is none of its list and begins none of it is offered the ones it is a slip from, the nearest first, by the measure a card's name is put right by (`t:creatrue` is `t:creature`, `is:fetchlnad` is `is:fetchland`, `f:modren` is `f:modern`); a colour's letters together are left as they are. An `is:` or `not:` the search does not read is answered the same three ways in `problems`: with the kinds it begins, with those it is near, or, being neither, with one short sentence, and not with every kind there is. Nothing is offered for a value already whole, for a search that ends in a space, or inside quotation marks. A third argument is how many to offer at most, five unless said.

`among` is the names of the only cards to find, as a deck's list or a collection's has them: each a card's whole name or its front face's, in any case and with or without its accents. It is not part of `query`, so a hundred names are not said back as a sentence.

`search.respell(text, { within, among })` is a search that finds nothing, written again with the words of its names spelt as the cards spell them, where that finds something: `lightnig bolt` is `lightning bolt`, `brainstrom` is `brainstorm`, and `t:creature goblin giude` is `t:creature goblin guide`, the rest of the search as it was written. The values of its terms are put right first, wherever in the search they are (`t:gobiln c:r` is `t:goblin c:r`, `kw:flyng t:bird` is `kw:flying t:bird`), by `mendQuery(text, search)`, which is the search with each value that is a slip from one of its keyword's list written as the nearest of them, and the search as it was where none is. A value that is read as it is written is no slip: a colour by any name or letters the search reads (`c:colourless`, `id:esper`), a part of a type (`t:zard` is wizards and lizards), and what follows `in:`, which may be a set's code. The names are spelt again with those put right. It is undefined for a search that finds cards, for one with neither a name nor such a value in it, and where no spelling near what was written finds anything (within `within`, when given), so a page can ask it of every search that comes back empty. A word of four letters or more is put right by one slip (a letter added, left out or changed, or two side by side swapped) and a word of eight or more by two; a word still being typed is finished as the word it was begun as; of the words as near, one that is a card's whole name is taken first, and then the one the most played card has. A name asked for exactly (`!"…"`), in quotation marks, turned away with `-`, or inside an `or`, is left as it was written. It makes a dozen searches at most, about 25 ms over every card on a desktop.

What a query may say, in Scryfall's syntax as far as it goes:

- **Words** are parts of a card's name, compared as `normalizeName` compares; `"two words"` keeps them together, and `!"lightning bolt"` or `!opt` is the whole name, or for a card of more than one face the whole name of any of them (`!"delver of secrets"`).
- **`t:`** letters of the type line, as Scryfall reads it (`t:leg` is every legend, and `t:orc` every sorcery too), and **`t=`** whole words of it (`t=orc` is the Orcs, `t="elf druid"` the two side by side); **`o:`** words of the rules text (`o:"~ deals 3 damage"`).
- **`c:`** colours (`c:ur`, `c:c` for colourless): a card of at least those colours, which is what a search for a colour wants. **`id:`** colour identity: at most those, which is what a commander allows. Either takes `=`, `<=`, `>=`, `<` and `>` in place of `:`, a number for how many colours, whichever they are (`c=2`, `id>=3`; `c:m` is more than one), and the names colours go by together after it: a guild, a shard, a wedge or a college (`id:esper`, `c:boros`, `id<=quandrix`), and four colours by what they are without (`id:chaos`).
- **`mv:`**, with the same comparisons (`mv>=6`), or `mv:even` and `mv:odd`. **`m:`** the mana cost by its symbols, run together or in braces (`m:2ww`, `m:{g/u}{g/u}`): a cost with at least those, the generic mana as one number, or exactly those with `=`.
- **`pow:`**, **`tou:`** and **`loy:`** the power, toughness and loyalty of any of its faces, against a number or one another (`pow>=4`, `pow>tou`). What is not a number is nought (`*`), as Scryfall has it, and a card with no power is found by no comparison of it.
- **`kw:`** a keyword ability by its whole name (`kw:flying`, `kw:"first strike"`), and **`produces:`** the mana it makes (`produces:g`, `produces=wu`, `produces:c` for colourless).
- **`r:`** a rarity (`r:c`, `r:mythic`): of any printing, so a card once printed at common is a common.
- **`f:`** a format it may be played in, **`banned:`** and **`restricted:`** one it is that in.
- **`game:`** a game it is in (`paper`, `arena`, `mtgo`), **`set:`** (or `s:`, `e:`) a set by its code, and **`in:`** either of those or a rarity (`in:arena`, `in:dmu`, `in:rare`). **`year:`** the year of its first printing, with comparisons (`year<=1994`).
- **`is:`** `permanent`, `spell`, `historic`, `commander`, `hybrid`, `phyrexian`, `vanilla`, `split`, `flip`, `transform`, `meld`, `leveler`, `dfc`, `mdfc`, `adventure`, `reserved`, `gamechanger`, `companion`, `party` (a creature that is a cleric, rogue, warrior or wizard), `bear` (a 2/2 creature for two mana), `frenchvanilla` (a creature that has keyword abilities and nothing else), `modal` (a card with modes to choose from) or `partner` (a card that can be one of two commanders), and **`not:`** for its opposite. What a card is while it is cast is read from its front. Three of the last four are read a little differently than Scryfall reads them, on purpose. A bear is a creature, where Scryfall also finds the five Vehicles and Spacecraft that are 2/2 for two. A French vanilla creature may have a keyword that takes a number or a quality (`protection from black`, `bushido 1`, `fabricate 1`, `affinity for artifacts`), which Scryfall leaves out, White Knight with them: every card Scryfall finds is found, and about 250 more. `partner` is Scryfall's: a legend with partner, "partner with", "choose a Background" or "Doctor's companion", a Background, or a Doctor, and not the pairs of Battlebond that are no legends. `modal` is every card Scryfall finds but one (Celebr-8000, whose dice choose): a card that says how many to choose before a list (`choose two —`, `an opponent chooses one —`, `choose up to five {P} worth of modes`), and one with spree or tiered; a Siege, which chooses one of two names as it enters, has no modes. A value half typed (`is:fetc`) is told what it could be, and not the whole list.
- **`is:`** a cycle of lands by the name players have for it, which is how a mana base is searched: `dual`, `fetchland`, `shockland`, `checkland`, `fastland`, `slowland`, `painland`, `filterland`, `bounceland` (or `karoo`), `creatureland` (or `manland`), `scryland`, `gainland`, `canopyland` (or `canland`), `shadowland`, `tangoland` (or `battleland`), `bikeland` (or `cycleland`, `bicycleland`), `tricycleland` (or `triome`, `trikeland`), `triland`, `surveilland`, `bondland` and `storageland`. No card has such a name printed on it: a land is of a cycle by what it says, whole, and by how many basic land types it has, so the lands that differ from a cycle's by a word are not of it (the land that finds any basic is no fetch land), but for two cycles printed over many years in many wordings: a bounce land is any of the ten that return a land, the five they are named for, which are lost unless a land of one type is returned, and the one that says more of what was returned, and a creature land is a land that becomes a creature of its own, however it says so, and not one that becomes a copy of another or makes something else a creature, and a land printed later that says what a cycle's lands say is of it, as the lands of other worlds that say what a gain land says are gain lands. These read the rules text (`needs: "text"`).
- **`order:`** `edhrec`, `name`, `cmc` (or `mv`), `color`, `released`, `power` (or `pow`) or `toughness` (or `tou`), and **`direction:`** `asc` or `desc`.
- **`include:extras`**, for the cards no deck holds, which a search otherwise leaves out: planes and phenomena, schemes, vanguards, heroes, dungeons and the cards that stand in for another, by their type lines. A search that asks for such a type by a whole word of it (`t:plane`, `t:dominaria`) finds them without it; a type half typed (`t:a`, `t:plan`) does not. `search` answers how many it left out, as `apart`. Tokens, emblems and art cards are not in the search file at all.
- **`-`** before a term or a group turns it round, **`or`** between terms takes either, and parentheses group.

A keyword it does not know, or a value it cannot read, is a problem and is left out of the search rather than failing it, so that a page can search as a person types. A search is read as far as its first 1,000 characters, which is where Scryfall stops too, and says so of a longer one. A set's code or a keyword ability that no card has is a problem too, where it would otherwise find nothing and look like an answer, and so is a regular expression (`o:/draw (a|two)/`), which is not read.

Where it differs from Scryfall, which answers by printing: a row is a card, so each term is asked of the card and all its printings apart. `set:dmu r:mythic` finds a card printed in Dominaria United that was printed at mythic anywhere, not only one that is mythic in that set. It does not read prices, artists, flavour text, frames, languages, tagger tags, regular expressions or `fo:` (it keeps no reminder text), and of `is:` only those listed. `is:commander` is a legendary creature, vehicle or spacecraft by its front, or a card whose text says it can be your commander.

Measured on the 19 December 2026 `default_cards` file (120,309 printings, 35,605 cards), Node 26 on a desktop standing in for a browser's engine:

| Part    | Bytes     | gzip    | Brotli  |
| ------- | --------- | ------- | ------- |
| `cards` | 2,876,353 | 587,615 | 423,001 |
| `ids`   | 569,680   | 569,680 | 569,680 |
| `rank`  | 188,119   | 83,949  | 75,659  |
| `text`  | 4,818,902 | 942,478 | 522,893 |
| `more`  | 1,381,146 | 306,633 | 217,427 |

The parts are stored as they are, so what a page downloads is what the server compresses them to: about 1.24 MB with gzip for the three a search by name, type, colour, cost, rarity or format needs (1.07 MB with Brotli), 0.94 MB more (0.52 MB) the first time a query reads the rules text, and 0.31 MB more (0.22 MB) the first time one reads `more` (measured on the 21 December 2026 file, 35,605 cards still). Ids are random bytes and do not compress, so `oracles` is 0.57 MB however it is sent (569,680 bytes, 16 for each of those cards), which is why it is a part of its own that a search never reads. Reading the parts takes about 90 ms, the first search by name about 37 ms (it normalizes every name once), and a search after that 0.5 to 13 ms (up to 50 ms for one that compares every card's cost or keyword abilities), all 35,605 rows read each time: do it in a worker, off the page's thread, and not in a Worker on the free plan, whose 10 ms of CPU time a request the reading alone goes past.

A search file is six more objects a generation, 10.4 MB, and six more Class A operations a publish. A generation built before it was written has none, and its manifest no `search`; one built before `more` was has no `search.parts.more`, and a search that needs it cannot be answered from that generation; one built before `oracles` was has no `search.parts.oracles`, and its results have no `oracle`.

## A card's printings and rulings

A lookup answers with one printing of a card. What a page about the card itself shows besides is every printing of it, and what has been ruled on it, and both are kept by the card's Oracle id in one kind of object, so that such a page reads one object more:

```ts
const answer = await index.about("68954295-54e3-4303-a6bc-fc4547a4e3a3");
// undefined: the live generation was built before these were kept
// { about: null, reads }: no card has this Oracle id
// { about: { printings, rulings }, reads }
```

- **`printings`** are every printing in the `default_cards` file, the newest first (by release date, then set, then collector number as a number): `{ id, set, collector_number, set_name?, rarity?, released_at? }`. That is enough to name each one, link to it and ask Scryfall's image host for its picture; the whole card of a printing is a `lookup` by its `id`.
- **`rulings`** are from Scryfall's `rulings` bulk file, the oldest first, in the order the file has those of one day: `{ published_at, source, comment }`, where `source` is `wotc` or `scryfall`. Rulings on a card with no printing in the file are not kept.

The shards are made close to 128 KB (`aboutBytes`), four times a chunk: they are read one card at a time, by a page that reads little else, and a shard a quarter the size would be four times the uploads of every publish. Built from the files of 31 December 2026, 39,415 cards and 80,941 rulings are 229 shards of 29.2 MB, the largest 200,563 bytes; the longest line is Forest's 965 printings, 72,599 bytes. Read locally (Node 26 on a desktop, the objects from a folder), `about` is one read, and it and the card's lookup together took 1.5 to 2.0 ms.

## Building and publishing an index

```sh
scrykit dataset fetch ./scryfall          # /bulk-data, the default_cards and rulings files (unless ./scryfall holds them already), and /sets
scrykit dataset build ./scryfall ./index  # the index, in the empty folder ./index
scrykit dataset check                     # generation=, live= and changed= lines: whether Scryfall's file is newer than what is live
scrykit dataset publish ./index           # upload, check, switch, and remove the generations before the one that was live
```

`check` and `publish` take the bucket from `R2_ACCOUNT_ID` (or `R2_ENDPOINT`, for another S3 endpoint), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. They import nothing but Node's own modules and the package's own files, so a job that holds the credentials can run them with plain Node (24 or later strips the types) and install nothing. Requests are signed with AWS Signature Version 4 by Node's own crypto, checked against the AWS test suite's signatures.

What fails, and what is left as it was:

- **`build` refuses the file** (exits 1, writes nothing) when it is cut short, is another size than `/bulk-data` said, has more than 0.1% of lines that are not cards or repeat a printing, or has fewer than 100,000 printings or 1,000 sets; and the same of the rulings file, of which a whole one has 60,000 rulings or more. A folder filled before the rulings file was fetched has none, and the generation is built with each card's printings and no rulings. It then reads the index it wrote back through the reader, for about 300 printings by every kind of key, and fails if any reads back otherwise.
- **`publish` refuses** a folder that does not hold the whole generation its manifest describes, a generation older than the live one, and, unless `--force`, one with more than 1% fewer printings than the live one, a set lost, or a set of more than 50 printings shrunk by more than 10%. All before it writes anything.
- **An upload that fails** leaves the pointer where it was: objects are sent with their MD5, which R2 checks, and the pointer is written only once a listing shows every object at its size and the manifest reads back the same. A request that fails with a 5xx or does not arrive is made again, up to three times in all. A publish of the same generation run again lists what the bucket holds of it and uploads only what is missing, or not at its size and MD5 (its ETag, which R2 does not promise is the MD5: if it is not, everything is uploaded again).
- **Old generations** are removed only after the switch, and the one live until then is kept, for a reader that started with it.
- **A publish that would spend past the index's share of R2** is refused, and one that has spent what it charged stops: see below.

### The workflow

`.github/workflows/cards.yml` runs once a day at 10:41 UTC, after Scryfall's morning files, and from the Actions tab (with a `force` box for the shrinkage check). Its three jobs keep the credentials out of any job that runs the workspace's dependencies: `check` (credentials, plain Node) asks which file is newest and which generation is live, and stops the run when they are the same; `build` (no credentials) fetches and builds, and hands the index on as an artifact; `publish` (credentials, plain Node) uploads it. The concurrency group never runs two at once, and the jobs that hold the credentials run only on `main`.

It writes to a private R2 bucket `mtgkit-cards` with no public access, with an R2 API token that has Object Read & Write on that bucket alone, read from three repository secrets: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. If one is missing, its first job fails, saying which. R2 has no spending cap; the account's budget alert (`AGENTS.md`, "What Only a Human Can Do", step 10) is what would say if it ever cost money.

## What it costs on Cloudflare's free plan

R2's free tier, per account per month ([R2 pricing](https://developers.cloudflare.com/r2/pricing/), read 12 December 2026): 10 GB-month of storage, 1 million Class A operations (`PutObject`, `ListObjects` and the like), 10 million Class B operations (`GetObject`, `HeadObject`), and `DeleteObject` free. Past them R2 bills (Class A $4.50 a million, Class B $0.36 a million) rather than refusing, and the allowance is shared by every bucket of the account, Upkeep's picture cache included.

**Writes.** One generation of the 12 December 2026 file is 5,471 chunks and shards, a list of names and a manifest: 5,473 objects, 154.6 MB without the list, which was added after this was measured. A publish, measured against a local stand-in for R2, with the list added to its uploads:

| Operation                                                                       | Class A   | Class B | Free  |
| ------------------------------------------------------------------------------- | --------- | ------- | ----- |
| Read the pointer, the live manifest and the month's ledger                      |           | 3       |       |
| Charge the ledger before the listing and before the uploads, and lower it after | 3         |         |       |
| List what the bucket holds of the generation already (1,000 keys a page)        | 1         |         |       |
| Upload the generation                                                           | 5,473     |         |       |
| List the generation and read the manifest back                                  | 6         | 1       |       |
| Write the pointer                                                               | 1         |         |       |
| List the generations, then the one removed                                      | 1 + 6     |         |       |
| Delete the generation removed                                                   |           |         | 5,473 |
| **A publish**                                                                   | **5,491** | **4**   |       |
| The `check` job, every run                                                      |           | 1       |       |

Once a day for a 31-day month: 31 × 5,491 = **170,221 Class A operations, 17.0% of the 1,000,000 free**; Class B 31 × 5 = 155. A day Scryfall made no new file costs one Class B and nothing else.

Each printing's rarity and EDHREC rank, added after both measurements, make a generation larger: built from the 16 December 2026 file with them and without, it is 5,602 chunks and shards of 159.4 MB against 5,473 of 155.3 MB, 129 more uploads a publish. With them a publish is about 5,620 Class A operations, 31 × 5,620 = 174,220 a month, 17.4% of the free million, and a whole generation charges at most 5,726 of the day's 10,600, so what follows holds with those numbers; the storage below is 0.48 GB for three generations and 0.64 GB for four, 6.4% of 10 GB-month. The mana a card makes (`produced_mana`), kept since, adds little: built from the 21 December 2026 file with it and without, a generation is 5,621 chunks and shards of 169.7 MB against 5,607 of 169.2 MB, 14 more uploads a publish. A card's keyword abilities (`keywords`, where it has any: Scryfall's empty list is not kept), kept since so that a card read can be asked for more of without the search file's `more` part, add 47: built from the same file with them, a generation is 5,668 chunks and shards of 171.1 MB, and charges at most 5,792 of the day's 10,600.

Each card's printings and rulings (`a/`, above), kept since, are the largest addition: built from the files of 31 December 2026 (120,387 printings, 1,072 sets), a generation is 5,906 objects of 201.1 MB, 229 of them and 29.2 MB the new shards. A publish is 5,924 Class A operations, 31 × 5,924 = **183,644 a month, 18.4% of the free million**, and a whole generation charges at most 6,029 of the day's 10,600, so a second whole publish on the same day is still refused. Storage is 0.60 GB for three generations and 0.80 GB for four, 8.0% of 10 GB-month and inside the 2 GB Upkeep leaves the index. `fetch` downloads one more file from Scryfall a day, the rulings (5.5 MB compressed, beside the 56 MB of cards), with the one `/bulk-data` request that names both.

**What a publish may spend, enforced.** The index's share of R2's Class A operations is **10,600 a UTC day**, the share [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep#what-it-may-spend) keeps out of its own budgets. R2's month is the account's billing period, which need not start on the first, so the share is a day's, as Upkeep's are: 31 × 10,600 = **328,600 at most in any month, 32.9% of the free million**. A publish keeps to it by itself, with a ledger in the bucket, `ledger/<yyyy-mm>.json`, that holds the Class A operations charged on each day of the month:

- **It charges before it spends.** Before it lists the bucket it charges the ledger's write, the listing and 100 tries again; once it knows what is missing, the uploads, the listings, the pointer and two more ledger writes. Each charge is refused, before anything it pays for is made, if it would take the day past 10,600, and the run fails saying so. A ledger that cannot be read or written, or is not a ledger, stops it before it writes anything.
- **It stops at its charge.** Every Class A request, a request made again among them, is counted, and the one past what was charged is not made: the run fails, and R2 trouble cannot make it spend more.
- **It only ever overcounts.** A run that dies keeps all it charged; one that finishes lowers its charge to what it spent. A run refused at its second charge keeps its first (107 for the whole generation, of which it spent at most 7).
- **What that comes to.** A whole generation charges at most 5,596 (5,473 uploads, 6 + 6 + 6 for three listings, 1 for the pointer, 1 for the list of generations, 3 ledger writes and 100 tries again), so a second whole publish on the same UTC day is refused, and a re-run of one that was cut short charges only what it still has to upload. A generation that could charge more than 10,600 is refused before any request, with a message to build it again with a larger `--chunk-bytes`. There is no flag to override any of this: `--force` is for the shrinkage check alone.
- **What it does not see.** The `check` job's one read a day, and anything else on the account. The workflow's concurrency group keeps two publishes from writing the ledger at once; a publish run by hand at the same time as the workflow's could, and should not be.

**Storage.** R2 bills the average of each day's peak. While a publish runs there are three generations (the one before, the live one, the new one): 3 × 0.155 GB = 0.46 GB at most, **4.6% of 10 GB-month**, and 0.62 GB with a fourth left by a publish that was cut short; between publishes, two. Upkeep leaves the index 2 GB, with at most 1 GB live. Storage is not counted by the ledger: the largest generation a day's share lets a publish write is about 10,400 objects, which at the default chunk size (about 28 KB an object on average) is about 0.3 GB.

**Reads.** A lookup reads the pointer and the manifest when its reader's copy is older than a minute, and then each chunk or shard it needs once: about one read per printing asked for by set and number, two per card asked for by name or Oracle id, and one more for a card's printings and rulings. The list of names is one read of one object, which an app should keep rather than read for every name (Upkeep keeps it in each data centre's cache, once a generation). 10,000,000 Class B a month is about 130,000 lookups of 75 scattered printings (77 reads each), or about 400,000 of a typical 26-card Arena deck (25).

## What a lookup costs in a Worker

A free Worker has 10 ms of CPU time per request, 128 MB of memory per isolate, 1,000 subrequests to Cloudflare services such as R2 per request (50 to the internet), and six requests waiting for headers at once ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/), read 12 December 2026). A lookup reads every object it needs at once; the runtime queues them six at a time. A worst-case lookup makes 140 reads, and twice that if a publish lands during it, well inside 1,000.

**Local measurements**, not measured on Cloudflare: Node 26.15 on a Windows desktop standing in for workerd (the same JavaScript engine, another CPU), objects held in memory and handed over as bytes, as R2 does, so the time is the reader's own (decoding, searching, parsing), without R2's latency. Index of the 12 December 2026 `default_cards` file, 200 runs each:

| Lookup                                   | Reads | Bytes read | Median | 95th percentile |
| ---------------------------------------- | ----- | ---------- | ------ | --------------- |
| 75 random printings by set and number    | 77    | 2.3 MB     | 2.3 ms | 3.1 ms          |
| the same, pointer and manifest in memory | 75    | 2.3 MB     | 1.7 ms | 2.6 ms          |
| 75 random printings by Scryfall id       | 140   | 4.3 MB     | 4.0 ms | 5.1 ms          |
| 75 random cards by Oracle id             | 109   | 3.4 MB     | 3.2 ms | 4.1 ms          |
| 75 random cards by name                  | 99    | 3.1 MB     | 3.2 ms | 4.6 ms          |
| a 26-card Arena deck by set and number   | 25    | 0.73 MB    | 0.8 ms | 1.2 ms          |
| the same, pointer and manifest in memory | 23    | 0.69 MB    | 0.4 ms | 0.8 ms          |
| the same deck by name                    | 46    | 1.4 MB     | 1.4 ms | 1.9 ms          |

What a lookup holds is the text of the objects it read, a few megabytes at most. R2's latency from a Worker has not been measured.

The chunk size trades CPU time against writes. At 16 KB a generation is 10,250 objects (32% of the free writes a month) and 75 random printings by set and number take a median 1.6 ms; at 48 KB, 3,913 objects (12%) and 2.6 ms. 32 KB keeps both well inside their limits.

**Building** the index from the same file took 13 to 15 s and 17.6 s of CPU on the same machine, with a peak of 524 MB of memory: the file (81 MB gzipped, about 660 MB of JSON) is read as a stream, and what is kept of each card is held until its set is written.

## Not done here

- **Asking Scryfall for what the index lacks.** A card spoiled since the last build is `missing`; the app asks Scryfall's API for those, with the client's `getCardCollection`.
- **In the client: retries, a cache, and a builder for searches.** It sends each request once, keeps nothing, and takes a search as Scryfall's text. Nor does it ask for the `csv`, `text`, `image` and `file` formats, or anything of `*.scryfall.io`.
- **The service**, the layer that would answer from Scryfall's API or from the dataset, is planned.
- **Search in the index.** Its cards are found by key, not by text, type or colour; the client's `searchCards` asks Scryfall.
- **Scryfall's merges and deletions in the index** (`/migrations`, which the client reads). A deck that names a printing Scryfall has since removed finds nothing for it.
- **Prices, rulings, other languages, and pictures.** The index keeps what a deck view shows, in English or the one language a card was printed in, and the addresses of two of its pictures, not the pictures.
- **Rollback.** The previous generation is kept, but nothing here points back to it.
- **Measuring on Cloudflare.** Every number above is local.

## Licence

The code is MIT (see [`LICENSE.md`](./LICENSE.md)). Card data is Scryfall's and Wizards of the Coast's, downloaded by whoever runs this, and not part of the package. mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast, and not affiliated with Scryfall.
