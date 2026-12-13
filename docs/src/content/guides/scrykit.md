---
title: "@mtgkit/scrykit"
description: Tools for Scryfall's API and card data. This release has the dataset, a private index of Scryfall's card data built from its bulk files, kept in an R2 bucket, and read from a Worker.
section: Packages
order: 12
---

Tools for [Scryfall](https://scryfall.com)'s API and card data, in layers: a client for Scryfall's API, a service for a serverless runtime that answers from Scryfall's API or from a copy of its data, and that copy, the dataset. This release has the dataset layer only, under `@mtgkit/scrykit/dataset`; the client and the service are planned.

The dataset is a private, read-only index of Scryfall's card data, for an app that looks up many cards at once: build it from Scryfall's bulk files, publish it to an S3-compatible bucket such as Cloudflare R2, and look cards up in it from a Worker by set and collector number, Scryfall id, Oracle id or name. It ships tooling, never data: whoever runs it downloads Scryfall's files and keeps the index for their own app.

```sh
npm install @mtgkit/scrykit
```

**Early.** It is built for [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep), which does not read it yet. The layout has a format number, and a reader refuses an index of another; expect it to change before 1.0.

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

## Why it exists, and Scryfall's terms

Scryfall's API shuts out a client that asks too fast for 30 seconds, and its [rate limits page](https://scryfall.com/docs/api/rate-limits) says: "If you need to rapidly look up card names, prices, or resolve a large number of card images, you must use the bulk data files." Its [terms of use for the data](https://scryfall.com/docs/api) shape the rest:

- The data is "free of charge for the primary purpose of creating additional Magic software, performing research, or creating community content".
- "You may not simply repackage, republish, or proxy Scryfall data. Your software must create additional value for end-users." So the index is private: the bucket has no public address, nothing here serves it to anyone, and the package contains no card data.
- "You may not 'paywall' access to Scryfall data."
- Requests to the API need a User-Agent "accurate to your usage context" and an Accept header: this package sends `mtgkit-scrykit/0.0`.

Scryfall makes its [bulk files](https://scryfall.com/docs/api/bulk-data) "once every 12-24 hours". A build makes two API requests, `/bulk-data` and `/sets`, and downloads one file from `data.scryfall.io`, which has no rate limit.

## Looking cards up

`createCardIndex(storage)` takes anything with `get(key)` that gives an object's text or bytes, or `null`: an R2 binding, a folder (`fromDirectory` from `@mtgkit/scrykit/dataset/node`), or a wrapper that counts or refuses reads. `lookup(identifiers)` takes the identifiers Scryfall's `/cards/collection` takes:

- `{ set, collector_number }`: a printing, by Scryfall's set code (`scryfallSet` from `@mtgkit/arena/deck` turns Arena's into Scryfall's).
- `{ id }`: a printing, by Scryfall's id.
- `{ oracle_id }` and `{ name }`: a card, which resolves to one printing of it. A card of two names is found by its first or by both. The printing is a card before a token, emblem or art card, paper before digital only, not a promo, a high-resolution scan, English, and the newest; Scryfall does not say how it chooses, so it may choose another.

It answers with the cards found, each once, the identifiers it has nothing for (`missing`, not an error), and how many objects it read. It reads every object it needs at once, each once. `sets()` gives every set code with Arena's where it differs.

The reader keeps the pointer and the manifest for a minute. When a publish removes the generation a lookup started with, it reads the pointer again and looks the cards up in the new one.

`card`, the [Valibot](https://valibot.dev) schema of what is kept of a card, is the one [`@mtgkit/decklist-tile`](/guides/decklist-tile/) reads Scryfall's API answers with, so a card from either is the same.

## Building and publishing

```sh
scrykit dataset fetch ./scryfall          # /bulk-data, the default_cards file (unless ./scryfall holds it already), and /sets
scrykit dataset build ./scryfall ./index  # the index, in the empty folder ./index
scrykit dataset check                     # whether Scryfall's file is newer than what is live
scrykit dataset publish ./index           # upload, check, switch, and remove the generations before the one that was live
```

`check` and `publish` take the bucket from `R2_ACCOUNT_ID` (or `R2_ENDPOINT`), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, and import nothing but Node's own modules, so a job that holds the credentials installs nothing.

Everything but one object lives under a generation, named after the time Scryfall made the file (`g/20261212T220627Z/`): a manifest, each set's printings in chunks of about 32 KB, and shards that point an id, an Oracle id or a name at a printing. `current.json` names the live generation and is written last, so switching is one write.

- **`build` refuses the file**, and writes nothing, when it is cut short, is another size than Scryfall said, has more than 0.1% of lines that are not cards, or has fewer than 100,000 printings or 1,000 sets. It reads what it wrote back before it finishes.
- **`publish` refuses**, before it writes anything, a generation older than the live one, and, unless `--force`, one with more than 1% fewer printings, a set lost, or a large set much shrunk.
- **An upload that fails** leaves the pointer where it was, and a re-run uploads only what is missing. Old generations are removed only after the switch, and the one live until then is kept.

In this repository, the `Cards` workflow runs it once a day at 10:41 UTC, after Scryfall's morning files, in three jobs: `check` and `publish` hold the bucket's credentials, read from repository secrets, run plain Node, and run only on `main`; `build`, which downloads and builds, holds none.

## What it costs on Cloudflare's free plan

R2's free tier is 10 GB-month of storage, 1 million Class A operations (writes and lists) and 10 million Class B (reads) a month, deletes free ([R2 pricing](https://developers.cloudflare.com/r2/pricing/), read 12 December 2026). Past them R2 bills instead of refusing.

- **Writes.** A generation of the December 2026 file is 5,472 objects, 154.6 MB. A publish spends 5,490 Class A operations; once a day for 31 days, 170,190, **17.0% of the free million**. A day Scryfall made no new file costs one read.
- **The ceiling, enforced.** A publish may not take the index past **10,600 Class A operations a UTC day**, 328,600 in any 31-day month (32.9% of the free million): the share Upkeep leaves it. It charges a ledger in the bucket (`ledger/<yyyy-mm>.json`) before it spends, is refused when the day has too little left, stops once it has spent what it charged, requests made again among it, and keeps the charge if it dies. A whole generation charges at most 5,595, so a second whole publish on the same day is refused. Nothing overrides it.
- **Storage.** At most three generations at once, while a publish runs, or four with one a publish left cut short: 0.46 to 0.62 GB, **at most 6.2% of 10 GB-month**, inside the 2 GB Upkeep leaves the index. The ledger does not count storage.
- **Reads.** About one per printing asked for by set and number, two per card asked for by name or Oracle id, and two more for the pointer and the manifest once a minute. 10 million reads is about 130,000 lookups of 75 scattered printings, or 400,000 of a 26-card deck.

Measured on a desktop, standing in for a Worker (not measured on Cloudflare): 75 random printings by set and number made 77 reads and took 2.3 ms (median) of the free plan's 10 ms of CPU time; a 26-card Arena deck made 25 reads in 0.8 ms; the worst case, 75 printings by Scryfall id, 140 reads in 4.0 ms. A free Worker may make 1,000 subrequests to R2 per request. Building the index takes about 14 seconds and 524 MB of memory.

## Not done here

- **Asking Scryfall for what the index lacks.** A card spoiled since the last build is `missing`, for the app to ask Scryfall's API about.
- **Search**, Scryfall's **merges and deletions**, **prices**, **rulings**, **other languages** and the **pictures** themselves.
- **Rollback.** The previous generation is kept, but nothing here points back to it.

The package's [README](https://github.com/Saeris/mtgkit/tree/main/packages/scrykit#readme) has the arithmetic in full, the measurements, and its licence.
