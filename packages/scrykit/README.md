# @mtgkit/scrykit

Tools for [Scryfall](https://scryfall.com)'s API and card data, in layers: a client for Scryfall's API, a service for a serverless runtime that answers from Scryfall's API or from a copy of its data, and that copy, the dataset. This release has the dataset layer only; the client and the service are planned.

The dataset is a private, read-only index of Scryfall's card data, for an app that looks up many cards at once: build it from Scryfall's bulk files, publish it to an S3-compatible bucket such as Cloudflare R2, and look cards up in it from a Worker by set and collector number, Scryfall id, Oracle id or name. It ships tooling, never data: whoever runs it downloads Scryfall's files and keeps the index for their own app.

```sh
npm install @mtgkit/scrykit
```

> [!WARNING]
>
> **Early.** It is built for [Upkeep](https://github.com/Saeris/mtgkit/tree/main/apps/upkeep), which does not read it yet. The layout has a format number, and a reader refuses an index of another; expect it to change before 1.0.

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

## Why it exists, and Scryfall's terms

Scryfall's API answers a client that asks too fast with HTTP 429 and shuts it out for 30 seconds, and its [rate limits page](https://scryfall.com/docs/api/rate-limits) says what to do instead: "If you need to rapidly look up card names, prices, or resolve a large number of card images, you must use the bulk data files." Its card lookups take two requests a second, so a Worker importing decks for several people at once is refused. Scryfall also asks clients to "cache the data you download from Scryfall or process it locally in your own system, at least for 24 hours".

Its [terms of use for the data](https://scryfall.com/docs/api) shape what this package is:

- Scryfall provides the data "free of charge for the primary purpose of creating additional Magic software, performing research, or creating community content".
- "You may not simply repackage, republish, or proxy Scryfall data. Your software must create additional value for end-users." So the index is private: the bucket has no public address, nothing here serves it to anyone, and the package contains no card data.
- "You may not 'paywall' access to Scryfall data." An app built on the index must not either.
- Requests to the API "must include a User-Agent header and an Accept header", and the User-Agent "must be accurate to your usage context": this package sends `mtgkit-scrykit/0.0`.

The [bulk data page](https://scryfall.com/docs/api/bulk-data) says the files are made "once every 12-24 hours" (about 10:00 and 22:00 UTC in December 2026), and that for gameplay data "downloading card data once per week or right after set releases would most likely be sufficient". A build makes two API requests (`/bulk-data` and `/sets`) and downloads one file from `data.scryfall.io`, which has no rate limit.

## Entry points

| Entry                           | Runs in                    | What it has                                                                                                               |
| ------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `@mtgkit/scrykit/dataset`       | anywhere, Workers included | `createCardIndex`, and `card`, the [Valibot](https://valibot.dev) schema of what is kept of a card, with its `Card` type. |
| `@mtgkit/scrykit/dataset/node`  | Node                       | `fetchSource`, `build`, `publish` and `check`, which the command below runs, and `fromDirectory`, a store over a folder.  |
| `scrykit dataset` (the command) | Node 24 or later           | `fetch`, `build`, `check` and `publish`.                                                                                  |

There is no `@mtgkit/scrykit` entry yet: it is kept for the API client.

`card` is the shape [`@mtgkit/decklist-tile`](https://github.com/Saeris/mtgkit/tree/main/packages/decklist-tile) reads Scryfall's API answers with, so a card from the index and a card from the API are the same.

## What is stored

Everything but one object lives under a generation, named after the time Scryfall made the file it was built from (`20261212T220627Z`). A generation is written whole and never changed.

| Object                           | What it holds                                                                                                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `current.json`                   | `{ "generation": …, "previous": … }`: which generation is live, and which was before it. Written last; rewriting it is the switch.                                                                         |
| `g/<generation>/manifest.json`   | Where the file came from (its time, address, size and SHA-256), how many printings there are, each set's printing count, chunk count and Arena code, the shard counts, and a digest of every other object. |
| `g/<generation>/p/<set>/<n>.tsv` | A set's printings, `<collector number>\t<card JSON>` a line. A printing is in chunk `fnv1a(collector number) mod chunks`.                                                                                  |
| `g/<generation>/i/<n>.tsv`       | `<Scryfall id>\t<set>\t<collector number>`, in shard `fnv1a(id) mod shards`.                                                                                                                               |
| `g/<generation>/o/<n>.tsv`       | `<Oracle id>\t<set>\t<collector number>` of the printing an Oracle id resolves to.                                                                                                                         |
| `g/<generation>/n/<n>.tsv`       | `<name of the card's front, lower case>\t<set>\t<collector number>` of the printing a name resolves to.                                                                                                    |

Chunks and shards are made close to 32 KB. A bare name or Oracle id resolves to one printing: a card before a token, emblem or art card, paper before digital only, not a promo, a high-resolution scan, English, and the newest. Scryfall does not say how it chooses, so it may choose another printing than Scryfall would.

## Building and publishing an index

```sh
scrykit dataset fetch ./scryfall          # /bulk-data, the default_cards file (unless ./scryfall holds it already), and /sets
scrykit dataset build ./scryfall ./index  # the index, in the empty folder ./index
scrykit dataset check                     # generation=, live= and changed= lines: whether Scryfall's file is newer than what is live
scrykit dataset publish ./index           # upload, check, switch, and remove the generations before the one that was live
```

`check` and `publish` take the bucket from `R2_ACCOUNT_ID` (or `R2_ENDPOINT`, for another S3 endpoint), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. They import nothing but Node's own modules and the package's own files, so a job that holds the credentials can run them with plain Node (24 or later strips the types) and install nothing. Requests are signed with AWS Signature Version 4 by Node's own crypto, checked against the AWS test suite's signatures.

What fails, and what is left as it was:

- **`build` refuses the file** (exits 1, writes nothing) when it is cut short, is another size than `/bulk-data` said, has more than 0.1% of lines that are not cards or repeat a printing, or has fewer than 100,000 printings or 1,000 sets. It then reads the index it wrote back through the reader, for about 300 printings by every kind of key, and fails if any reads back otherwise.
- **`publish` refuses** a folder that does not hold the whole generation its manifest describes, a generation older than the live one, and, unless `--force`, one with more than 1% fewer printings than the live one, a set lost, or a set of more than 50 printings shrunk by more than 10%. All before it writes anything.
- **An upload that fails** leaves the pointer where it was: objects are sent with their MD5, which R2 checks, and the pointer is written only once a listing shows every object at its size and the manifest reads back the same. A request that fails with a 5xx or does not arrive is made again, up to three times in all.
- **Old generations** are removed only after the switch, and the one live until then is kept, for a reader that started with it.

### The workflow

`.github/workflows/cards.yml` runs once a day at 10:41 UTC, after Scryfall's morning files, and from the Actions tab (with a `force` box for the shrinkage check). Its three jobs keep the credentials out of any job that runs the workspace's dependencies: `check` (credentials, plain Node) asks which file is newest and which generation is live, and stops the run when they are the same; `build` (no credentials) fetches and builds, and hands the index on as an artifact; `publish` (credentials, plain Node) uploads it. The concurrency group never runs two at once, and the jobs that hold the credentials run only on `main`.

It writes to a private R2 bucket `mtgkit-cards` with no public access, with an R2 API token that has Object Read & Write on that bucket alone, read from three repository secrets: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`. If one is missing, its first job fails, saying which. R2 has no spending cap, so the account should also have a budget alert (Manage Account → Billing → Billable Usage) or a Billable Usage notification for R2, to hear as soon as a month passes the free allowance.

## What it costs on Cloudflare's free plan

R2's free tier, per account per month ([R2 pricing](https://developers.cloudflare.com/r2/pricing/), read 12 December 2026): 10 GB-month of storage, 1 million Class A operations (`PutObject`, `ListObjects` and the like), 10 million Class B operations (`GetObject`, `HeadObject`), and `DeleteObject` free. Past them R2 bills (Class A $4.50 a million, Class B $0.36 a million) rather than refusing, and the allowance is shared by every bucket of the account, Upkeep's picture cache included.

**Writes.** One generation of the 12 December 2026 file is 5,471 chunks and shards and a manifest, 154.6 MB. A publish, measured against a local stand-in for R2:

| Operation                                                          | Class A   | Class B | Free  |
| ------------------------------------------------------------------ | --------- | ------- | ----- |
| Upload the generation                                              | 5,472     |         |       |
| Read the pointer and the live manifest                             |           | 2       |       |
| List the generation (1,000 keys a page) and read the manifest back | 6         | 1       |       |
| Write the pointer                                                  | 1         |         |       |
| List the generations, then the one removed                         | 1 + 6     |         |       |
| Delete the generation removed                                      |           |         | 5,472 |
| **A publish**                                                      | **5,486** | **3**   |       |
| The `check` job, every run                                         |           | 1       |       |

Once a day for a 31-day month: 31 × 5,486 = **170,066 Class A operations, 17.0% of the 1,000,000 free**; Class B 31 × 4 = 124. A day Scryfall made no new file costs one Class B and nothing else. A failed publish that is run again spends its uploads again, so even one re-run every day stays within 34%. More than one run a day only adds writes when Scryfall has made a new file since the last.

**Storage.** R2 bills the average of each day's peak. While a publish runs there are three generations (the one before, the live one, the new one): 3 × 0.155 GB = 0.46 GB at most, **4.6% of 10 GB-month**; between publishes, two.

**Reads.** A lookup reads the pointer and the manifest when its reader's copy is older than a minute, and then each chunk or shard it needs once: about one read per printing asked for by set and number, two per card asked for by name or Oracle id. 10,000,000 Class B a month is about 130,000 lookups of 75 scattered printings (77 reads each), or about 400,000 of a typical 26-card Arena deck (25).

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

- **Asking Scryfall for what the index lacks.** A card spoiled since the last build is `missing`; the app asks Scryfall's API for those, at its pace.
- **Search.** Cards are found by key, not by text, type or colour.
- **Scryfall's merges and deletions** (`/migrations`). A deck that names a printing Scryfall has since removed finds nothing for it.
- **Prices, rulings, other languages, and pictures.** The index keeps what a deck view shows, in English or the one language a card was printed in, and the addresses of two of its pictures, not the pictures.
- **Rollback.** The previous generation is kept, but nothing here points back to it.
- **Measuring on Cloudflare.** Every number above is local.

## Licence

The code is MIT (see [`LICENSE.md`](./LICENSE.md)). Card data is Scryfall's and Wizards of the Coast's, downloaded by whoever runs this, and not part of the package. mtgkit is unofficial fan content, not affiliated with, endorsed, sponsored or approved by Wizards of the Coast, and not affiliated with Scryfall.
