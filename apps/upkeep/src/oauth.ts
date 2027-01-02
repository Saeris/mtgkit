// This app as an OAuth client of whichever server an account is on.
// A confidential client: it proves it is this app with a key of its own (`private_key_jwt`), which is what lets a sign-in last longer than two weeks. What it asks for is the least that does the job: to write deck records to the account's repo, the records that are each deck's versions, each deck's Web Tile (src/tiles.ts), which is a record and the files it lists, uploaded as blobs, and, where the instance rates decks, the account's ratings of them (src/rating.ts). Where the instance keeps private decks and a person asks for one, it also asks to keep decks in a space of the account's own that only the account reads (`asked`). It cannot post or follow, and what it reads that is not public is that space alone.
import {
  CompositeDidDocumentResolver,
  CompositeHandleResolver,
  DohJsonHandleResolver,
  LocalActorResolver,
  PlcDidDocumentResolver,
  WebDidDocumentResolver,
  WellKnownHandleResolver
} from "@atcute/identity-resolver";
import {
  OAuthClient,
  scope,
  type SessionStore,
  type StateStore,
  type StoredState
} from "@atcute/oauth-node-client";
import { TILE } from "@mtgkit/decklist-tile/tile";
import { DECK, DECK_VERSION, DECKBOX, PERSONAL } from "@mtgkit/lexicons";
import { env } from "void/env";
import { kv } from "void/kv";
import { home } from "./home.ts";
import { ratedBy } from "./rated-by.ts";
import { collectionsOf } from "./rating.ts";

/** Finds an account from its handle or DID with nothing a Worker lacks: DNS over HTTPS and `.well-known` for handles, the PLC directory and the web for DIDs. */
export const actorResolver = (): LocalActorResolver =>
  new LocalActorResolver({
    handleResolver: new CompositeHandleResolver({
      methods: {
        dns: new DohJsonHandleResolver({
          dohUrl: "https://cloudflare-dns.com/dns-query"
        }),
        http: new WellKnownHandleResolver()
      }
    }),
    didDocumentResolver: new CompositeDidDocumentResolver({
      methods: {
        plc: new PlcDidDocumentResolver(),
        web: new WebDidDocumentResolver()
      }
    })
  });

// A sign-in that has been started, kept until the account's server sends the person back. Ten minutes is as long as the client lets one live.
const states: StateStore = {
  get: async (key) =>
    (await kv.map<StoredState>("oauth-state").get(key)) ?? undefined,
  set: async (key, value) =>
    kv.map<StoredState>("oauth-state").put(key, value, { ttl: 600 }),
  delete: async (key) => kv.map<StoredState>("oauth-state").delete(key),
  clear: () => undefined
};

/**
 * What the app asks an account for. With `privately`, where the instance keeps private decks, that includes leave to make the account's personal space of decks and to keep decks in it, which nobody but the account then reads: asked for only of whoever wants a private deck (routes/oauth/private.ts), so that a person who never does is asked for nothing they have no use for, and an account whose server keeps no such spaces still signs in.
 *
 * The space is asked for by its kind and its key, and nothing more: the server reads which collections that is from the kind's own lexicon, so a deck's versions are covered because the kind declares them.
 */
export const asked = ({ privately }: { privately: boolean }): string[] => {
  const prompt = ratedBy();
  return [
    "atproto",
    scope.repo({
      collection: [
        DECK,
        DECK_VERSION,
        TILE,
        // Its ratings of other people's decks, where the instance rates decks: records of the question's family, in the account of whoever gives them.
        ...(prompt === undefined ? [] : [collectionsOf(prompt).rate])
      ]
    }),
    // A tile's files are a page, its stylesheets and script, a face, a picture and the record it was made from. They are uploaded typed as bytes and nothing more, as the Web Tiles specification has it, but a server may go by the type it recognises in a file and not the one it was told (Terrarium's refuses a WebP under a grant for bytes alone), so no one type will do.
    scope.blob({ accept: ["*/*"] }),
    ...(privately && env.PRIVATE_DECKS
      ? [
          scope.space({
            spaceType: DECKBOX,
            skey: PERSONAL,
            manage: ["create"]
          })
        ]
      : [])
  ];
};

/**
 * The client. `sessions` is where an account's grant is kept, by its DID: the account's own Durable Object (durable-objects/account.ts).
 */
export const oauthClient = (sessions: SessionStore): OAuthClient => {
  const origin = home();
  return new OAuthClient({
    metadata: {
      client_id: `${origin}/oauth/client-metadata.json`,
      client_name: "Upkeep",
      client_uri: origin,
      redirect_uris: [`${origin}/oauth/callback`],
      // Everything a sign-in may ask for: each asks for some of it (routes/oauth/login.ts).
      scope: asked({ privately: true }),
      jwks_uri: `${origin}/oauth/jwks.json`
    },
    keyset: [env.OAUTH_PRIVATE_KEY],
    stores: { sessions, states },
    actorResolver: actorResolver()
  });
};
