# Upkeep

Your Magic: The Gathering decks, kept in your own account. Sign in with your Atmosphere account (the one you use on Bluesky), paste a deck exported from MTG Arena, and it is saved to your own PDS as a `dev.mtgkit.test.deck` record. The import form says what is wrong with a pasted list, line by line, as it is typed. The app lists the decks your account holds as tiles, each told from the others by the art of the card that stands for it, its colours and the format it is built for. A deck's page lists its cards (by card type or mana value, with the mana curve, each bar in the card types that make it up, and how many symbols of each colour its costs have), opens a card from its row to its picture and what it says, when the row is pressed or a mouse rests on it, says which formats the deck is legal in and why not the others, renames it and deletes it. Each deck also has a page of its own that anyone can open without signing in, `/at/<handle or DID>/<record key>`, and a share menu that copies that address, or the list as Arena text, plain text or Markdown, or copies or downloads the whole list as a picture, for where a post can carry nothing richer. A link to that page unfurls, where it is pasted (Discord, Bluesky, Slack, Mastodon, Messages), as the deck's name, a line that says its colours, the formats it is legal in, the cards it plays most and whose it is, and a picture of all that beside the art of the card that stands for it. It keeps no copy: every page reads the account's repository.

It is a [Void](https://void.cloud) app: React pages and Hono routes in one Cloudflare Worker, whose address is to be `https://upkeep.mtgkit.dev` ([Deploying it](#deploying-it)). It is not an npm package.

The lexicon is still being tried, so decks are written under a test namespace, `dev.mtgkit.test.*`. When its shapes settle the records move to `dev.mtgkit.*`, and a deck saved under the test namespace stays where it is until something copies it across.

## How it is put together

| Where                        | What                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pages/`                     | The front page (sign in, or your decks), the import form, a deck's page, and the page anyone can open (`pages/at/`). Each page's `.server.ts` is its loader and actions.                                                                                                                                                                                                                                                                                    |
| `routes/oauth/`              | The OAuth client: its metadata and public keys, where sign-in starts, where the account's server sends the person back, and sign-out.                                                                                                                                                                                                                                                                                                                       |
| `durable-objects/account.ts` | One object per account. It holds the grant the account's server gave, makes every call to the PDS, knows which browsers are signed in, and draws its decks' link pictures.                                                                                                                                                                                                                                                                                  |
| `src/session.ts`             | The cookie: an account's DID and a random key that the account's object checks. It carries no token.                                                                                                                                                                                                                                                                                                                                                        |
| `src/oauth.ts`               | The client itself ([`@atcute/oauth-node-client`](https://github.com/mary-ext/atcute)), and what it asks an account for: `atproto` and its own deck records, nothing else.                                                                                                                                                                                                                                                                                   |
| `src/scryfall.ts`            | Card lookups for an import, for a deck's page and for the list of decks, and the set codes an export needs: costs, text, pictures and legalities. What Scryfall says is used for a day and kept for a month, to show a deck when Scryfall cannot be asked; an import keeps the cards it was given, so the deck's page asks for nothing. Requests go half a second apart, none for as long as a 429 says, and an import asks twice more when Scryfall fails. |
| `src/pictures.ts`            | The app's own copy of Scryfall's card pictures, in R2, which every page and a link's picture load them from (`routes/pictures/`): fetched from Scryfall's image host the first time each is asked for, kept, and shown from then on whether or not that host answers ([Card pictures](#card-pictures)).                                                                                                                                                     |
| `src/legality.ts`            | Which formats a saved deck is legal in, and why not, from [`@mtgkit/formats`](../../packages/formats) and the legalities Scryfall gives each card.                                                                                                                                                                                                                                                                                                          |
| `src/picture.tsx`            | The picture a deck is shared as, drawn in the visitor's browser by takumi compiled to WebAssembly: a drawing costs more CPU than a request to a Worker on Cloudflare's free plan may spend. Loaded when a picture is first asked for.                                                                                                                                                                                                                       |
| `src/preview.ts`             | What a link to a deck unfurls as: the line its page's Open Graph tags give it (`pages/at/`), and what the picture they name shows.                                                                                                                                                                                                                                                                                                                          |
| `src/preview-picture.tsx`    | That picture, 1200 × 630, served by `routes/at/` and kept a day. takumi draws it in the account's object, as a drawing costs more CPU than the Worker may spend.                                                                                                                                                                                                                                                                                            |

Reading, writing and translating decks is not here: reading and linting Arena's text is `@mtgkit/arena`, decks on a PDS and what a view of one shows are `@mtgkit/decklist-tile`, and the record is `@mtgkit/lexicons`'s. This app only calls them.

## Running it

```sh
vp run dev   # the dev server, inside a Terrarium sandbox
```

Then open `http://localhost:5173` in any browser, as with any dev server.

The dev server runs inside a [Terrarium](https://github.com/Saeris/terrarium) sandbox: a PLC directory and a PDS for each account, all on this machine. Sign in as `alice.test` or `bob.test`, password `password`. Nothing you do reaches a real account. Two things leave: card lookups, which go to Scryfall's API, and the cards' pictures, which the Worker fetches from Scryfall's image host the first time each is asked for and keeps in the dev server's own R2 bucket, on this machine.

To the sandbox the app is `https://upkeep.internal`, where every PDS fetches its client metadata, and an account signs in at its own server, such as `https://alice.terrarium.test`. Neither address exists outside the sandbox, and a browser meets them only in the two redirects of signing in, so the dev server translates those. It sends you to the sign-in page at `http://alice.terrarium.test.localhost:5173`, which it answers itself with the sandbox's page, and the redirect back comes to `http://localhost:5173`. That needs a browser that takes any `.localhost` name to be this machine, as Chrome, Edge and Firefox do. `yarn terrarium browser https://upkeep.internal` opens one on the sandbox's proxy instead, which sees the app as the network would: at its own name, over HTTPS.

Which sandbox it is depends on what is running:

- With none, the dev server starts one and stops it when it stops. Its state is kept in `.terrarium` at the repository's root, so accounts, their records and your sign-in are still there the next time.
- With one already on this machine (`yarn terrarium start --dir .terrarium` at the repository's root, or another app's dev server), it joins that one and leaves it running. Use this to keep one sandbox while dev servers come and go, or to run several apps in the same one.

Either way the two accounts are made if they are missing and left as they are if not. To start over, stop everything and delete `.terrarium`.

All of it is Terrarium's Vite plugin (`vite.config.ts`): it starts or joins the sandbox, puts the dev server inside it, translates the redirects of signing in for a browser outside it, and sends the Worker's own requests through the sandbox.

### Against the real network

```sh
vp run setup https://your-tunnel.example
vp run dev
```

The app is a confidential OAuth client, so an account's server has to be able to fetch its metadata over HTTPS: a tunnel to the dev server. With any address that is not a `.internal` one, the dev server stays out of the sandbox. Signing in then writes real records to a real account, under a test namespace that the app will stop reading once the lexicon settles, so think before doing that with an account you care about. `vp run setup https://upkeep.internal` goes back to the sandbox.

## Testing it

```sh
vp run e2e
```

Builds the Worker and runs it inside a [Terrarium](https://github.com/Saeris/terrarium) sandbox at `https://upkeep.internal`, with a sandbox PDS and stand-ins for Scryfall's API and its image host, then drives a browser through signing in, a paste that is not a deck, the problems of a list as it is typed, an import, the deck's page, its pictures with the image host down, what a link to it unfurls as, the export, the list, renaming, deleting, and signing out. Nothing reaches the network. It needs the Chromium that `playwright-core` drives (`yarn playwright-core install chromium`), and it is not part of `vp test`. The Worker imports takumi's WebAssembly as a module of its own, which Terrarium 0.16 does not hand to Miniflare with the bundle's JavaScript; until it does, a patch of it (`.yarn/patches`, named in the root `package.json`'s `resolutions`) does.

## Deploying it

The app is the Worker `mtgkit-upkeep`, at `https://upkeep.mtgkit.dev`, on the Cloudflare account that holds the `mtgkit.dev` zone.

### The first deploy

Void made the Worker, from this folder, on 12 December 2026:

```sh
yarn void connect --platform cloudflare   # once: sign in and choose the account
yarn void secret put PUBLIC_ORIGIN=https://upkeep.mtgkit.dev
node scripts/key.ts | yarn void secret put OAUTH_PRIVATE_KEY
yarn void deploy
yarn void domain add upkeep.mtgkit.dev
```

- The two secrets are the two values `.env` holds on a developer's machine, with values of their own: `.env` is never uploaded. `scripts/key.ts` prints a new signing key and keeps it nowhere, so it reached Cloudflare without being written to a file. Replacing the key ends every sign-in made with the old one.
- The deploy made the Worker, the Durable Object class its accounts are kept in and the KV namespace that sign-ins in progress and card lookups are kept in, and `void domain add` gave it its address. All of that is recorded in `void.lock.json`, with the account's id and the namespace's: identifiers, not credentials. The file is committed, and every build reads it. The R2 bucket the card pictures are kept in came later: the first deploy that uses it makes it ([Card pictures](#card-pictures)).

### Every deploy after it

Void deploys every time, as it did the first. Cloudflare's Workers Builds runs it on each push to `main`, once the Worker is connected to this repository (the Worker's Settings → Builds → Connect):

| Setting           | Value                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository        | `Saeris/mtgkit`, production branch `main`                                                                                                      |
| Root directory    | `apps/upkeep`                                                                                                                                  |
| Build command     | `yarn install --immutable`                                                                                                                     |
| Deploy command    | `yarn void deploy --platform cloudflare`                                                                                                       |
| Build variables   | `NODE_VERSION` = `24`, `SKIP_DEPENDENCY_INSTALL` = `1`                                                                                         |
| Preview builds    | off                                                                                                                                            |
| Build watch paths | optional: `apps/upkeep/*`, `packages/*`, `scripts/*`, `package.json`, `yarn.lock`, `.yarnrc.yml`, `.yarn/*`, `vite.config.ts`, `tsconfig.json` |

- The build command installs the whole Yarn workspace itself, as the site's does, because the app depends on `workspace:` and `catalog:` packages that only Yarn resolves; `SKIP_DEPENDENCY_INSTALL` keeps Cloudflare from installing first.
- The deploy command builds the app as well, so the build command only installs. It names the platform because what `void connect` saved is in `.void`, which is not committed, and it signs in with the API token Workers Builds gives its commands.
- Void uploads the new version, asks it whether it is ready (`/__void/ready`) before it gets any traffic, and only then puts it in front of visitors; a version that fails leaves the one before it serving. The Worker's secrets stay as they are.
- Wrangler cannot deploy this Worker, though a build leaves a Wrangler configuration at `dist/ssr/wrangler.json`. Void declares the Durable Object class to Cloudflare as one of the Worker's exports, that configuration declares it with a migration, and Cloudflare does not let a Worker go from the first back to the second: `wrangler deploy` uploads the assets and is then refused (error 100403).
- Preview builds are off because a preview could not sign anyone in: an account's server reads the app's client metadata from `PUBLIC_ORIGIN`, which is the production address.

By hand, `yarn void deploy` deploys from a machine that has run `yarn void connect --platform cloudflare`.

### Card pictures

The pictures are Scryfall's, and the app keeps its own copy of each one it shows, in an R2 bucket that Void makes on the first deploy that uses it (`mtgkit-upkeep-storage`, bound as `STORAGE`, because `src/pictures.ts` imports `void/storage`). A deploy that does not find it recorded in `void.lock.json` finds it by that name and uses it, so nobody has to do anything for it.

- **Where a page loads a picture from.** `/pictures/<size>/<side>/<Scryfall id>.webp?v=<version>`, which `ourCopy` makes of Scryfall's own address. The sizes are Scryfall's WebP ones: `grid` (488 × 680) for a whole card, which is sharp on screens of one and two device pixels to a CSS pixel at the 15rem a card is shown at, and `art` (626 × 457) for the art alone, the largest art Scryfall makes. The route fetches nothing but such a picture, from Scryfall's image host, and answers anything else with a 404.
- **Filling it.** A picture is read from R2. One that is not there is fetched from Scryfall's host, kept, and answered with. The answer names its version, so it never changes, and a browser keeps it for good (`immutable`, a year): a deck seen again in the same browser asks the app for none of its pictures.
- **A new version.** Scryfall's version is the time it last changed the picture. Our copy is kept under the picture alone, with its version beside it. An address of a later version than the copy's fetches the picture again and keeps it in place of the old one; a version from the future is refused, so that a made-up address cannot stand in for the next real one.
- **Scryfall's host down.** A picture already kept is shown as it is. One kept at an earlier version than asked for is shown too, and a browser keeps it for five minutes, to ask again. One never kept is a 502 that nobody keeps, and the page shows the card as one with no picture (`pages/decks/_broken.ts`).
- **What it costs on the free plan.** Each picture a browser has not seen before is a request to the Worker (100,000 a day) and a read from R2 (10 million a month free), and the first anywhere is also a write (a million a month free). The pictures of a card take about 117 KB together. A deck's page asks for its art at once and for a card's picture when its card is about to open; the requests that never reach the Worker are only those a browser answers from its own cache. Signed-in or not, a picture is not looked up against the account (`middleware/01.account.ts`), so it wakes no Durable Object.

A bucket that browsers read from directly, on an address of its own (such as `pictures.mtgkit.dev`, attached to the bucket in its settings), would spend no Worker requests on pictures at all, and Cloudflare's cache would answer most of them before R2. It needs that address attached by the owner, keys that carry the version (a public bucket cannot compare versions), and a way to fill a picture it does not have yet (the page falling back to this route when the bucket answers 404). It is worth it once pictures are a large share of the 100,000 requests a day.

### Checking it

As a person would: `https://upkeep.mtgkit.dev/oauth/client-metadata.json` answers with that address as its `client_id`, and signing in with a real account, importing a deck and opening its public page all work. Signing in writes to that account's repository.

The lexicons are published apart from the app (`AGENTS.md`, "What Only a Human Can Do"). The app does not wait for them: a PDS stores a record whose lexicon it cannot find.
