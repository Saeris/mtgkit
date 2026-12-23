---
title: "@mtgkit/scrykit"
description: Tools for Scryfall's API and card data. This release has a client for Scryfall's API that keeps to its rate limits, and the dataset, a private index of Scryfall's card data built from its bulk files, kept in an R2 bucket, and read from a Worker.
section: Packages
order: 12
---

Tools for [Scryfall](https://scryfall.com)'s API and card data, in layers: a client for Scryfall's API, a service for a serverless runtime that answers from Scryfall's API or from a copy of its data, and that copy, the dataset. This release has the client, at `@mtgkit/scrykit`, and the dataset, under `@mtgkit/scrykit/dataset`; the service is planned.

The client asks Scryfall's API from anywhere `fetch` runs (a Worker, Node, a browser), one function per endpoint, and keeps to Scryfall's rules for it so that the application using it cannot break them by accident: it names the application in every request, keeps requests as far apart as Scryfall's rate limits ask, and after a 429 sends nothing until Scryfall's wait is over.

The dataset is a private, read-only index of Scryfall's card data, for an app that looks up many cards at once: build it from Scryfall's bulk files, publish it to an S3-compatible bucket such as Cloudflare R2, and look cards up in it from a Worker by set and collector number, Scryfall id, Oracle id or name. It ships tooling, never data: whoever runs it downloads Scryfall's files and keeps the index for their own app.

```sh
npm install @mtgkit/scrykit
```

**Early.** It is built for [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep), which looks cards up in the index first and asks Scryfall's API through the client for the rest. The index's layout has a format number, and a reader refuses an index of another; expect both layers to change before 1.0.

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

## Scryfall's terms, and why the dataset exists

Scryfall's API shuts out a client that asks too fast for 30 seconds, and its [rate limits page](https://scryfall.com/docs/api/rate-limits) says: "If you need to rapidly look up card names, prices, or resolve a large number of card images, you must use the bulk data files." Its [terms of use for the data](https://scryfall.com/docs/api) shape the rest:

- The data is "free of charge for the primary purpose of creating additional Magic software, performing research, or creating community content".
- "You may not simply repackage, republish, or proxy Scryfall data. Your software must create additional value for end-users." So the index is private: the bucket has no public address, nothing here serves it to anyone, and the package contains no card data.
- "You may not 'paywall' access to Scryfall data": no payments, subscriptions or surveys in exchange for it, and card data open to anyone without an account or with a free one.
- Card pictures may not be cropped, distorted, recoloured or watermarked, and the art alone (`art`) has to be shown with the artist's name and the copyright, or with the whole card, in the same view.
- Requests to the API need a User-Agent "accurate to your usage context" and an Accept header: the client sends the one it is made with, and the dataset's commands send `mtgkit-scrykit/0.0`.

Scryfall makes its [bulk files](https://scryfall.com/docs/api/bulk-data) "once every 12-24 hours". A build makes two API requests, `/bulk-data` and `/sets`, and downloads one file from `data.scryfall.io`, which has no rate limit.

## The client

`createScryfall({ userAgent })` makes a client. The User-Agent names your application, such as `MyDeckApp/1.0`, and has no default, since Scryfall requires one "accurate to your usage context"; in a web page, pass `browser: true` instead, and the browser's own is kept, as Scryfall asks. `fetch`, `now` and `sleep` can be given, so a test never waits or touches the network, and `headers` adds headers to every request: Scryfall's documentation mentions no API key or token today, and its API needs none. Make one client and share it: its pace and its wait after a 429 are its own.

Every endpoint is a function that takes the client and what Scryfall's method takes, by Scryfall's own names: `searchCards`, `getCardByName`, `autocompleteCardName`, `getRandomCard`, `getCardCollection`, `getCardById`, `getCardByCollectorNumber` and the cards by Multiverse, MTGO, Arena, TCGplayer and Cardmarket id, `getCardManifest`, the sets, the rulings by each kind of id, `listCardSymbols` and `parseMana`, `getCatalog`, the bulk data, and the migrations. A request is checked against the endpoint's schema before it is sent, and its answer is read with the schema of Scryfall's object.

- **Pace.** `/cards/search`, `/cards/named`, `/cards/random` and `/cards/collection` are sent half a second apart between them (Scryfall allows 2 a second), `/cards/manifest` six seconds apart (10 a minute), and everything else a tenth of a second apart (10 a second), as Scryfall's [rate limits page](https://scryfall.com/docs/api/rate-limits) asked on 12 December 2026.
- **After a 429**, every request is refused, unsent, with a `RateLimitError` saying how many seconds are left, for 30 seconds or as long as `Retry-After` asks if that is longer: Scryfall says "it is not acceptable to ignore HTTP 429", and may ban an application that keeps asking. Nothing is retried, a 5xx included; that is the caller's to decide.
- **More than one page.** `pages((page) => searchCards(scryfall, { q, page }))` reads every page of a list in turn, at its pace, and `getCardCollection` takes any number of identifiers, sends them 75 at a time, and makes one answer of their `data` and `not_found`. Given a schema as its third argument, such as the dataset's `card`, it reads each card with that in place of the whole card's, which takes about half the time for a program that keeps only some of a card.
- **Errors.** `ScryfallError` is Scryfall's Error object, with its `status`, `code`, `details` and `warnings`: a card it does not have, or a search that finds nothing, is `status === 404`. `UnexpectedResponseError` is an answer that is not what Scryfall documents.
- **What Scryfall adds.** A field Scryfall adds is kept, and a value it adds to a list (a layout, a set type, a legality) is read like the others, so neither fails an answer. Every card of the 12 December 2026 bulk file is read whole. Card pictures are read as they are now and as they will be after 1 January 2027, when Scryfall's JPEG sizes but one stop and its WebP sizes (`thumb`, `grid`, `display`, `crop`, `art`) are what is left.
- **Keeping answers.** Scryfall asks clients to keep what it says for at least 24 hours. The client keeps nothing: pass a `fetch` that answers from a cache, or wrap the client's `request` with one that answers from a cache and asks the client only for what it does not keep.

The dataset's `card` is not Scryfall's Card: it is the little of a card the index keeps. The client's is `scryfallCard` (type `ScryfallCard`), and the schema and type of each of Scryfall's objects are named after it, with `scryfall` or `Scryfall` in front.

## Looking cards up

`createCardIndex(storage)` takes anything with `get(key)` that gives an object's text or bytes, or `null`: an R2 binding, a folder (`fromDirectory` from `@mtgkit/scrykit/dataset/node`), or a wrapper that counts or refuses reads. `lookup(identifiers)` takes the identifiers Scryfall's `/cards/collection` takes:

- `{ set, collector_number }`: a printing, by Scryfall's set code (`scryfallSet` from `@mtgkit/arena/deck` turns Arena's into Scryfall's).
- `{ id }`: a printing, by Scryfall's id.
- `{ oracle_id }` and `{ name }`: a card, which resolves to one printing of it. A card of two names is found by its first or by both. The printing is a card before a token, emblem or art card, paper before digital only, the one that looks most as the card is known, a high-resolution scan, English, and the newest (not borderless, showcase, foil only, a Secret Lair drop or the like, where the card has a plainer printing); Scryfall does not say how it chooses, so it may choose another.

It answers with the cards found, each once, the identifiers it has nothing for (`missing`, not an error), and how many objects it read. It reads every object it needs at once, each once. `sets()` gives every set code with Arena's where it differs.

The reader keeps the pointer and the manifest for a minute. When a publish removes the generation a lookup started with, it reads the pointer again and looks the cards up in the new one.

`card`, the [Valibot](https://valibot.dev) schema of what is kept of a card, is the one [`@mtgkit/decklist-tile`](/guides/decklist-tile/) reads Scryfall's API answers with, so a card from either is the same.

## Matching a name as a person wrote it

A lookup by name finds a name written as Scryfall writes it, in any case. For a name written otherwise, each generation keeps a list of every card's name, one a line (tokens, emblems and art cards left out), which `names(generation)` reads in one read; `generation()` names the live generation and says whether it has a list. `createNameMatcher(names)` matches against it, and `match(written)` answers with one of four:

```ts
import { createNameMatcher } from "@mtgkit/scrykit/dataset";

const { generation, names } = await index.generation();
const list = names === undefined ? null : await index.names(generation);
const matcher = createNameMatcher(list?.split("\n") ?? []);

matcher.match("uro, titan of natures wrath"); // { kind: "clear", name: "Uro, Titan of Nature's Wrath" }
matcher.match("Lightning Bolf"); // { kind: "ambiguous", candidates: ["Lightning Bolt"] }
matcher.match("Bolt"); // { kind: "partial", candidates: ["Tax Bolt", "Bolt Bend", …], more: 27 }
matcher.match("Xyzzy Plugh"); // { kind: "none" }
```

- **`clear`**: the one card's name, as Scryfall writes it, for a name that differs from it only in case, accents (`Lim-Dul`), `ae` for `Æ`, apostrophes and quotation marks, spaces and other punctuation, or that is the front of a card of two faces alone, or both faces with `//`.
- **`partial`**: part of a card's name, every word of it a whole word of one longer name (`Jace`, `Bolt`), which only the person can make whole, so it is taken for no card, not even one a slip away. At most five candidates, the cards with its every word first, shortest first, then those it is a slip from, and `more`, how many others there are. A name written as a card's is still that card's (`Opt`), and one with a word no longer name has is a slip (`Llanowar Elfs`).
- **`ambiguous`**: the cards a name could be, nearest first, at most five: a name one or more slips (a letter added, left out, changed, or two swapped) from a card's, up to one slip in a name shorter than ten letters, two from ten and three from fifteen, or a name several cards are written as but for case and punctuation. A slip with one card near it is still `ambiguous`, so that it is shown rather than hidden.
- **`none`**: no card is near it.

It is pure and needs only the names, so a page and a Worker match alike. Over Scryfall's 35,667 names (240 KB gzipped), measured on a desktop, it is made in about 16 ms the first time and 10 ms after, and matches a name written as a card's in a twentieth of a millisecond, and a slip in about one. Making it takes more than the 10 ms of CPU time a free Worker's request may spend, so match in the browser, or where a request may spend more.

## Searching the cards

To find cards by what they are, each generation keeps a search file: a row a card, in five parts (`cards`, `ids`, `rank`, `text` and `more`), each named in the manifest by its size and SHA-256. `search()` reads that, `searchPart(part, sha256)` gives a part's bytes, and `createCardSearch` searches them:

```ts
import { createCardSearch } from "@mtgkit/scrykit/dataset";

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

A query is written in Scryfall's syntax, as far as this goes: words of a name, `"two words"`, `!"the whole name"`, `t:` a type, `o:` rules text, `c:` colours (at least those) and `id:` colour identity (at most those), by their letters or by the name they go by together (`id:esper`, `c:boros`), `mv:` with `=`, `<`, `>`, `<=` and `>=` or as `mv:even` and `mv:odd`, `m:` a mana cost by its symbols, `pow:`, `tou:` and `loy:` against a number or one another, `kw:` a keyword ability, `produces:` the mana it makes, `r:` a rarity of any printing, `f:` a format, `banned:` and `restricted:`, `game:` and `set:` (or `in:`) for where it has been printed, `year:` of its first printing, `is:` and `not:` for a few things a card is (`commander`, `companion`, `permanent`, `historic`, `transform`, `gamechanger` and more), `-` to turn a term or a group round, `or`, and parentheses. What it cannot read comes back in `problems` and the rest is still searched, so a page can search as a person types. Results come best first: a card of exactly the name written, then by EDHREC rank; `{ sort: "name" }`, `{ sort: "mv" }` and `{ sort: "color" }` order them otherwise, `descending` turns the order round, and an `order:` or `direction:` in the query is used over both. `describeQuery` says a parsed query back in words, for a page to show how a search was read, and `completeQuery(text, search)` is how the last term of a search being typed could be finished (`t:cre` as `t:creature`, and a bare `modern` as `f:modern`), each with what it asks in words. `search.respell(text)` is a search that found nothing, written again with its names spelt as the cards spell them (`lightnig bolt` as `lightning bolt`), or undefined where no spelling near it finds a card. A row is a card and not a printing, so `set:dmu r:mythic` finds a card printed in that set that was mythic anywhere. The cards no deck holds (planes, schemes, vanguards and the like) are left out, and counted in `apart`, unless the query says `include:extras` or asks for their type, as `t:plane` does.

The `text` part is the larger half and is read only by `o:`, and `more` only by what fewer searches ask (power, keyword abilities, printings): leave them out, and a query that needs one answers `needs: "text"` or `needs: "more"`, which is when to fetch it. Of Scryfall's 35,605 cards, the three other parts are about 1.24 MB with gzip, the text 0.94 MB more and `more` 0.31 MB; reading them takes about 90 ms and a search 0.5 to 13 ms, so search in a worker in the page, and not in a Worker on the free plan. A part is named by its bytes, so a browser that keeps one fetches it again only when a day's cards changed it.

## Building and publishing

```sh
scrykit dataset fetch ./scryfall          # /bulk-data, the default_cards file (unless ./scryfall holds it already), and /sets
scrykit dataset build ./scryfall ./index  # the index, in the empty folder ./index
scrykit dataset check                     # whether Scryfall's file is newer than what is live
scrykit dataset publish ./index           # upload, check, switch, and remove the generations before the one that was live
```

`check` and `publish` take the bucket from `R2_ACCOUNT_ID` (or `R2_ENDPOINT`), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, and import nothing but Node's own modules, so a job that holds the credentials installs nothing.

Everything but one object lives under a generation, named after the time Scryfall made the file (`g/20261212T220627Z/`): a manifest, each set's printings in chunks of about 32 KB, shards that point an id, an Oracle id or a name at a printing, and the list of every card's name. `current.json` names the live generation and is written last, so switching is one write.

- **`build` refuses the file**, and writes nothing, when it is cut short, is another size than Scryfall said, has more than 0.1% of lines that are not cards, or has fewer than 100,000 printings or 1,000 sets. It reads what it wrote back before it finishes.
- **`publish` refuses**, before it writes anything, a generation older than the live one, and, unless `--force`, one with more than 1% fewer printings, a set lost, or a large set much shrunk.
- **An upload that fails** leaves the pointer where it was, and a re-run uploads only what is missing. Old generations are removed only after the switch, and the one live until then is kept.

In this repository, the `Cards` workflow runs it once a day at 10:41 UTC, after Scryfall's morning files, in three jobs: `check` and `publish` hold the bucket's credentials, read from repository secrets, run plain Node, and run only on `main`; `build`, which downloads and builds, holds none.

## What it costs on Cloudflare's free plan

R2's free tier is 10 GB-month of storage, 1 million Class A operations (writes and lists) and 10 million Class B (reads) a month, deletes free ([R2 pricing](https://developers.cloudflare.com/r2/pricing/), read 12 December 2026). Past them R2 bills instead of refusing.

- **Writes.** A generation of the December 2026 file is 5,473 objects, 154.6 MB without the list of names, which came after that measurement. A publish spends 5,491 Class A operations; once a day for 31 days, 170,221, **17.0% of the free million**. A day Scryfall made no new file costs one read. Each printing's rarity and EDHREC rank, added since, make a generation 129 objects and about 4 MB larger: about 5,620 a publish, 17.4%.
- **The ceiling, enforced.** A publish may not take the index past **10,600 Class A operations a UTC day**, 328,600 in any 31-day month (32.9% of the free million): the share Upkeep leaves it. It charges a ledger in the bucket (`ledger/<yyyy-mm>.json`) before it spends, is refused when the day has too little left, stops once it has spent what it charged, requests made again among it, and keeps the charge if it dies. A whole generation charges at most 5,726 with them, so a second whole publish on the same day is refused. Nothing overrides it.
- **Storage.** At most three generations at once, while a publish runs, or four with one a publish left cut short: 0.48 to 0.64 GB, **at most 6.4% of 10 GB-month**, inside the 2 GB Upkeep leaves the index. The ledger does not count storage.
- **Reads.** About one per printing asked for by set and number, two per card asked for by name or Oracle id, and two more for the pointer and the manifest once a minute. 10 million reads is about 130,000 lookups of 75 scattered printings, or 400,000 of a 26-card deck.

Measured on a desktop, standing in for a Worker (not measured on Cloudflare): 75 random printings by set and number made 77 reads and took 2.3 ms (median) of the free plan's 10 ms of CPU time; a 26-card Arena deck made 25 reads in 0.8 ms; the worst case, 75 printings by Scryfall id, 140 reads in 4.0 ms. A free Worker may make 1,000 subrequests to R2 per request. Building the index takes about 14 seconds and 524 MB of memory.

## Not done here

- **Asking Scryfall for what the index lacks.** A card spoiled since the last build is `missing`, for the app to ask the client's `getCardCollection` about.
- **In the index:** search, Scryfall's merges and deletions, prices, rulings, other languages and the pictures themselves.
- **In the client:** retries, a cache, and a builder for searches.
- **The service**, which would answer from Scryfall's API or from the dataset, is planned.
- **Rollback.** The previous generation is kept, but nothing here points back to it.

The package's [README](https://github.com/Saeris/mtgkit/tree/main/packages/scrykit#readme) has the arithmetic in full, the measurements, and its licence.
