import type { ClientAssertionPrivateJwk } from "@atcute/oauth-node-client";
import { boolean, defineEnv, json, url } from "void/env";
import type { Prompt } from "./src/rating.ts";

export default defineEnv({
  // Where people reach this app, such as https://upkeep.example. It is also where each account's server reads who is asking to sign in: the client metadata and its keys are served from here (routes/oauth).
  PUBLIC_ORIGIN: url(),
  // The key this instance signs its sign-in requests with, as a JWK. scripts/setup.ts makes one for this machine, scripts/key.ts one for a deployed instance. Each instance has its own.
  OAUTH_PRIVATE_KEY: json<ClientAssertionPrivateJwk>(),
  // Scryfall's API, or what stands in for it in a test.
  SCRYFALL_ORIGIN: url().default("https://api.scryfall.com"),
  // Scryfall's image host, which the app keeps its copy of the card pictures from (src/pictures.ts), or what stands in for it in a test.
  SCRYFALL_IMAGES: url().default("https://cards.scryfall.io"),
  // The relay asked which accounts have a deck record, for the list of everyone's decks (src/public-decks.ts), or what stands in for it in a test. Bluesky's, which answers `com.atproto.sync.listReposByCollection`: not every relay does.
  RELAY_ORIGIN: url().default("https://bsky.network"),
  // The question decks are rated by, and the range of its scale, as scripts/rating-prompt.ts prints them once it has published the two records. Without it the instance rates no decks (src/rated-by.ts).
  RATING_PROMPT: json<Prompt>().optional(),
  // Whether this instance keeps private decks: decks written to a space only their owner reads (src/private.ts), and not to the repository anyone reads. Off, the app asks no account for leave to keep them and offers none. It is turned on once the kind of space they are kept in, dev.mtgkit.test.deckbox, is published where an account's server can look it up: a server that cannot find it asks its owner about a bare name under a warning (Cirrus), or refuses the request for leave, though not the sign-in (the reference PDS).
  PRIVATE_DECKS: boolean().default(false)
});
