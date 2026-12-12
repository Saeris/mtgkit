# Upkeep

Your Magic: The Gathering decks, kept in your own account. Sign in with your Atmosphere account (the one you use on Bluesky), paste a deck exported from MTG Arena, and it is saved to your own PDS as a `dev.mtgkit.test.deck` record. The import form says what is wrong with a pasted list, line by line, as it is typed. The app lists the decks your account holds as tiles, each told from the others by the art of the card that stands for it, its colours and the format it is built for. A deck's page lists its cards (by card type or mana value, with the mana curve, each bar in the card types that make it up, and how many symbols of each colour its costs have), opens a card from its row to its picture and what it says, when the row is pressed or a mouse rests on it, says which formats the deck is legal in and why not the others, renames it and deletes it. Each deck also has a page of its own that anyone can open without signing in, `/at/<handle or DID>/<record key>`, and a share menu that copies that address, or the list as Arena text, plain text or Markdown, or copies or downloads the whole list as a picture, for where a post can carry nothing richer. It keeps no copy: every page reads the account's repository.

It is a [Void](https://void.cloud) app: React pages and Hono routes in one Cloudflare Worker, whose address is to be `https://upkeep.mtgkit.dev` ([Deploying it](#deploying-it)). It is not an npm package.

The lexicon is still being tried, so decks are written under a test namespace, `dev.mtgkit.test.*`. When its shapes settle the records move to `dev.mtgkit.*`, and a deck saved under the test namespace stays where it is until something copies it across.

## How it is put together

| Where                        | What                                                                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pages/`                     | The front page (sign in, or your decks), the import form, a deck's page, and the page anyone can open (`pages/at/`). Each page's `.server.ts` is its loader and actions.                                                              |
| `routes/oauth/`              | The OAuth client: its metadata and public keys, where sign-in starts, where the account's server sends the person back, and sign-out.                                                                                                 |
| `durable-objects/account.ts` | One object per account. It holds the grant the account's server gave, makes every call to the PDS, and knows which browsers are signed in.                                                                                            |
| `src/session.ts`             | The cookie: an account's DID and a random key that the account's object checks. It carries no token.                                                                                                                                  |
| `src/oauth.ts`               | The client itself ([`@atcute/oauth-node-client`](https://github.com/mary-ext/atcute)), and what it asks an account for: `atproto` and its own deck records, nothing else.                                                             |
| `src/scryfall.ts`            | Card lookups for an import, for a deck's page and for the list of decks, and the set codes an export needs: costs, text, pictures and legalities. What Scryfall says is kept for a day.                                               |
| `src/legality.ts`            | Which formats a saved deck is legal in, and why not, from [`@mtgkit/formats`](../../packages/formats) and the legalities Scryfall gives each card.                                                                                    |
| `src/picture.tsx`            | The picture a deck is shared as, drawn in the visitor's browser by takumi compiled to WebAssembly: a drawing costs more CPU than a request to a Worker on Cloudflare's free plan may spend. Loaded when a picture is first asked for. |

Reading, writing and translating decks is not here: reading and linting Arena's text is `@mtgkit/arena`, decks on a PDS and what a view of one shows are `@mtgkit/decklist-tile`, and the record is `@mtgkit/lexicons`'s. This app only calls them.

## Running it

```sh
vp run dev   # the dev server, inside a Terrarium sandbox
```

Then open `http://localhost:5173` in any browser, as with any dev server.

The dev server runs inside a [Terrarium](https://github.com/Saeris/terrarium) sandbox: a PLC directory and a PDS for each account, all on this machine. Sign in as `alice.test` or `bob.test`, password `password`. Nothing you do reaches a real account. Two things leave: card lookups, which go to Scryfall, and the cards' pictures, which your browser loads from Scryfall.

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

Builds the Worker and runs it inside a [Terrarium](https://github.com/Saeris/terrarium) sandbox at `https://upkeep.internal`, with a sandbox PDS and a stand-in for Scryfall, then drives a browser through signing in, a paste that is not a deck, the problems of a list as it is typed, an import, the deck's page, the export, the list, renaming, deleting, and signing out. Nothing reaches the network. It needs the Chromium that `playwright-core` drives (`yarn playwright-core install chromium`), and it is not part of `vp test`.

## Deploying it

Void deploys the app from this folder to Cloudflare Workers, as the Worker `mtgkit-upkeep` (`void.config.ts`), reached at `https://upkeep.mtgkit.dev`. Nothing deploys it automatically and it has not been deployed yet: the steps below are the owner's, on the Cloudflare account that holds the `mtgkit.dev` zone.

```sh
yarn void connect --platform cloudflare   # once: sign in and choose the account
yarn void secret put PUBLIC_ORIGIN=https://upkeep.mtgkit.dev
node scripts/key.ts | yarn void secret put OAUTH_PRIVATE_KEY
yarn void deploy
yarn void domain add upkeep.mtgkit.dev
```

- The two secrets are the two values `.env` holds on this machine, with values of their own: `.env` is never uploaded. They are set before the first deploy, which stops without them. `scripts/key.ts` prints a new signing key and keeps it nowhere, so it reaches Cloudflare without being written to a file. Replacing the key later ends every sign-in made with the old one.
- The first deploy creates the Worker and the Durable Object class its accounts are kept in, and records both in `void.lock.json`. Commit that file before deploying from another machine.
- `void domain add` adds the address as a custom domain of the Worker, for which Cloudflare makes the DNS record and the certificate, and writes the route into `void.config.ts`. Commit that too.
- After that, `yarn void deploy` alone deploys a change.
- To deploy on every push instead, `yarn void init --github` writes a GitHub Actions workflow, which needs a `CLOUDFLARE_API_TOKEN` repository secret (Workers Editor for the account, and Workers Routes Write for the `mtgkit.dev` zone). That has not been tried here, and the first deploy has to come from one machine either way, so that `void.lock.json` is committed before anything else deploys. Workers Builds, which deploys the site, does not fit: it deploys with Wrangler, from a Wrangler configuration file whose name matches the Worker, and a Void app has none.

Then check it as a person would: `https://upkeep.mtgkit.dev/oauth/client-metadata.json` answers with that address as its `client_id`, and signing in with a real account, importing a deck and opening its public page all work. Signing in writes to that account's repository.

The lexicons are published apart from the app (`AGENTS.md`, "What Only a Human Can Do"). The app does not wait for them: a PDS stores a record whose lexicon it cannot find.
