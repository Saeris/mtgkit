// This app as an OAuth client of whichever server an account is on.
// A confidential client: it proves it is this app with a key of its own (`private_key_jwt`), which is what lets a sign-in last longer than two weeks. What it asks for is the least that does the job: to write deck records to the account's repo, and the records that are each deck's versions, and nothing else. It cannot post, follow, or read anything that is not public already.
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
import { DECK, DECK_VERSION } from "@mtgkit/lexicons";
import { env } from "void/env";
import { kv } from "void/kv";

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
 * The client. `sessions` is where an account's grant is kept, by its DID: the account's own Durable Object (durable-objects/account.ts).
 */
export const oauthClient = (sessions: SessionStore): OAuthClient => {
  const origin = env.PUBLIC_ORIGIN.replace(/\/$/u, "");
  return new OAuthClient({
    metadata: {
      client_id: `${origin}/oauth/client-metadata.json`,
      client_name: "Upkeep",
      client_uri: origin,
      redirect_uris: [`${origin}/oauth/callback`],
      scope: ["atproto", scope.repo({ collection: [DECK, DECK_VERSION] })],
      jwks_uri: `${origin}/oauth/jwks.json`
    },
    keyset: [env.OAUTH_PRIVATE_KEY],
    stores: { sessions, states },
    actorResolver: actorResolver()
  });
};
