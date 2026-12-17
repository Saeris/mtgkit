// A deck and its tile on a PDS, over XRPC: the deck as a dev.mtgkit.test.deck record, the tile as an ing.dasl.masl record whose files are blobs (the lexicon appendix of https://dasl.ing/tiles.html), and a post that carries the tile into a feed.
// Every call goes through a handler: given an XRPC path and what to send, it reaches the PDS and says who is asking. signIn() makes one from a password, reader() one for a PDS's public records, and an OAuth session is one already (`@atcute/client` calls the same shape a fetch handler), so the same code serves a script, a Terrarium sandbox and an app whose tokens are bound to a key.
import { encode } from "@atcute/cbor";
import { CODEC_DCBOR, CODEC_RAW, create, toString } from "@atcute/cid";
import {
  blobUploadType,
  uploadedBlobRef,
  verifyUploadedBlob,
  type BlobRef,
  type StoredMasl
} from "@dasl/tile-lexicon";
import { DECK, deck as deckSchema, type Deck } from "@mtgkit/lexicons";
import * as v from "valibot";
import type { Tile } from "./tile.ts";

export const TILE = "ing.dasl.masl";

export type Request = (request: globalThis.Request) => Promise<Response>;

/** A record at one version of itself: where it is, and the CID of what was there. */
export interface StrongRef {
  uri: string;
  cid: string;
}

/** What a call sends. No more than crosses a Worker's RPC boundary as it is, so a handler can live in a Durable Object. */
export interface Call {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string | Uint8Array<ArrayBuffer>;
}

/** A call to a PDS: the path of an XRPC method with its query, such as `/xrpc/com.atproto.repo.listRecords?repo=…`, and what to send. */
export type Handler = (pathname: string, init?: Call) => Promise<Response>;

/** An account, signed in: who it is, and calls to its PDS as that account. */
export interface Session {
  did: string;
  handle: Handler;
}

/** A PDS as anyone reads it: records are public, so reading them needs no session. `origin` is the PDS's, such as `https://bsky.social`. */
export const reader =
  (origin: string, request: Request = async (input) => fetch(input)): Handler =>
  async (pathname, init) =>
    request(new globalThis.Request(`${origin}${pathname}`, init));

const strongRef = v.object({ uri: v.string(), cid: v.string() });
const session = v.object({ did: v.string(), accessJwt: v.string() });
const uploaded = v.object({
  blob: v.object({ ref: v.unknown(), mimeType: v.string(), size: v.number() })
});

const refusal = v.object({ error: v.string() });

/** A call a PDS refused. Its message says which and why, in the PDS's own words; `code` is the error it named, such as `RecordNotFound`, for a caller that does something about one. */
export class PdsError extends Error {
  override readonly name = "PdsError";
  readonly status: number;
  readonly code: string | undefined;

  constructor(method: string, status: number, body: string) {
    super(`${method}: ${status} ${body}`);
    this.status = status;
    let named: unknown;
    try {
      named = JSON.parse(body);
    } catch {
      // Not JSON: the PDS, or something in front of it, named no error.
    }
    const parsed = v.safeParse(refusal, named);
    this.code = parsed.success ? parsed.output.error : undefined;
  }
}

// What the PDS answered, or an error that says which call it refused and why.
const answer = async (response: Response, method: string): Promise<unknown> => {
  if (response.ok) {
    return response.json();
  }
  throw new PdsError(method, response.status, await response.text());
};

const procedure = async (
  handle: Handler,
  method: string,
  body: Uint8Array<ArrayBuffer> | Record<string, unknown>,
  type = "application/json"
): Promise<unknown> =>
  answer(
    await handle(`/xrpc/${method}`, {
      method: "POST",
      headers: { "content-type": type },
      body: body instanceof Uint8Array ? body : JSON.stringify(body)
    }),
    method
  );

const query = async (
  handle: Handler,
  method: string,
  params: Record<string, string>
): Promise<unknown> =>
  answer(
    await handle(`/xrpc/${method}?${String(new URLSearchParams(params))}`),
    method
  );

/** Signs in with a password, an app password included. */
export const signIn = async (
  origin: string,
  identifier: string,
  password: string,
  request: Request = async (input) => fetch(input)
): Promise<Session> => {
  const anyone = reader(origin, request);
  const { did, accessJwt } = v.parse(
    session,
    await procedure(anyone, "com.atproto.server.createSession", {
      identifier,
      password
    })
  );
  return {
    did,
    handle: async (pathname, init) =>
      anyone(pathname, {
        ...init,
        headers: { ...init?.headers, authorization: `Bearer ${accessJwt}` }
      })
  };
};

const createRecord = async (
  account: Session,
  collection: string,
  record: Record<string, unknown>
): Promise<StrongRef> =>
  v.parse(
    strongRef,
    await procedure(account.handle, "com.atproto.repo.createRecord", {
      repo: account.did,
      collection,
      record: { $type: collection, ...record }
    })
  );

/** Saves a deck as a new record. The deck is checked against its schema first: a PDS that does not know the lexicon stores whatever it is given. */
export const saveDeck = async (
  account: Session,
  deck: Deck
): Promise<StrongRef> => createRecord(account, DECK, v.parse(deckSchema, deck));

/** Reads a deck record back, from the PDS that holds it, with the version read: its CID, which a change made from what was read names (`updateDeck`'s `from`). Reading needs no session: records are public, so reader() will do. */
export const readDeckVersion = async (
  handle: Handler,
  uri: string
): Promise<{ deck: Deck; cid: string }> => {
  const [repo = "", collection = "", rkey = ""] = uri
    .replace("at://", "")
    .split("/");
  const { value, cid } = v.parse(
    v.object({ value: deckSchema, cid: v.string() }),
    await query(handle, "com.atproto.repo.getRecord", {
      repo,
      collection,
      rkey
    })
  );
  return { deck: value, cid };
};

/** Reads a deck record back, from the PDS that holds it. Reading needs no session: records are public, so reader() will do. */
export const readDeck = async (handle: Handler, uri: string): Promise<Deck> =>
  (await readDeckVersion(handle, uri)).deck;

/** Changes a deck where it is: reads the record, and writes what `change` makes of it over the version it read, with `now` as when it was last updated. A change made somewhere else in between is refused by the PDS (`InvalidSwap`) and not written over. `from` is the version the change was made from, when that was read earlier than now (`readDeckVersion`): a deck edited on a page for a while is refused in the same way when it was changed somewhere else since the page read it. */
export const updateDeck = async (
  account: Session,
  rkey: string,
  change: (deck: Deck) => Deck,
  now: string,
  { from }: { from?: string } = {}
): Promise<StrongRef> => {
  const { value, cid } = v.parse(
    v.object({ value: deckSchema, cid: v.string() }),
    await query(account.handle, "com.atproto.repo.getRecord", {
      repo: account.did,
      collection: DECK,
      rkey
    })
  );
  // Refused here as a PDS would refuse it, when the deck is no longer the version the change was made from: not every PDS checks `swapRecord` (Cirrus, which Terrarium runs, writes whatever it is sent).
  if (from !== undefined && from !== cid) {
    throw new PdsError(
      "com.atproto.repo.putRecord",
      400,
      JSON.stringify({
        error: "InvalidSwap",
        message: `Record was at ${cid}`
      })
    );
  }
  return v.parse(
    strongRef,
    await procedure(account.handle, "com.atproto.repo.putRecord", {
      repo: account.did,
      collection: DECK,
      rkey,
      // Only the version read is written over: a change made somewhere else between the read and this write is refused by a PDS that checks.
      swapRecord: cid,
      record: v.parse(deckSchema, { ...change(value), updatedAt: now })
    })
  );
};

export interface ListedDeck extends StrongRef {
  /** The deck, where the record is one the lexicon accepts. Another tool may have written something else under the same collection: it is listed, so that it can still be found and deleted, with no deck. */
  deck?: Deck;
}

const listed = v.object({
  cursor: v.optional(v.string()),
  records: v.array(
    v.object({ uri: v.string(), cid: v.string(), value: v.unknown() })
  )
});

/** Every deck in a repo, newest first. A PDS answers a hundred records at a time, so this asks until there are no more. */
export const listDecks = async (
  handle: Handler,
  repo: string
): Promise<ListedDeck[]> => {
  const page = async (cursor?: string): Promise<ListedDeck[]> => {
    const { records, cursor: next } = v.parse(
      listed,
      await query(handle, "com.atproto.repo.listRecords", {
        repo,
        collection: DECK,
        limit: "100",
        ...(cursor === undefined ? {} : { cursor })
      })
    );
    const decks = records.map(({ uri, cid, value }): ListedDeck => {
      const parsed = v.safeParse(deckSchema, value);
      return parsed.success ? { uri, cid, deck: parsed.output } : { uri, cid };
    });
    return next === undefined || records.length === 0
      ? decks
      : [...decks, ...(await page(next))];
  };
  return page();
};

/** Deletes a deck record, by its record key: the last part of its URI. */
export const deleteDeck = async (
  account: Session,
  rkey: string
): Promise<void> => {
  await procedure(account.handle, "com.atproto.repo.deleteRecord", {
    repo: account.did,
    collection: DECK,
    rkey
  });
};

export interface PublishedTile extends StrongRef {
  /** The CID of the tile's manifest alone: the same content published again has the same one, where the record's CID changes with its date. */
  manifestCid: string;
}

/** Publishes a tile: every file as a blob, then the record that lists them. `now` is the record's `createdAt`. */
export const publishTile = async (
  account: Session,
  tile: Tile,
  now: string
): Promise<PublishedTile> => {
  const resources = await Promise.all(
    [...tile.files].map(async ([path, { bytes, contentType }]) => {
      // Our own reference to the bytes. The PDS's replaces it once it is known to name the same ones: some PDSes store a blob under the type they recognise in it, and refuse a record that says otherwise.
      const ours: BlobRef = {
        $type: "blob",
        ref: { $link: toString(await create(CODEC_RAW, bytes)) },
        mimeType: blobUploadType,
        size: bytes.byteLength
      };
      const { blob } = v.parse(
        uploaded,
        await procedure(
          account.handle,
          "com.atproto.repo.uploadBlob",
          bytes,
          blobUploadType
        )
      );
      const src = verifyUploadedBlob(path, ours, uploadedBlobRef(blob));
      return [path, { src, "content-type": contentType }] as const;
    })
  );
  // `protocols` is not in ing.dasl.masl yet: the proposal that defines its `atproto` entry adds it to the lexicon as an object of unknown values. A lexicon lets a record carry fields it does not name, and the manifest's CID covers it all the same.
  const manifest: StoredMasl & Pick<Tile, "protocols"> = {
    name: tile.name,
    description: tile.description,
    icons: tile.icons,
    sizing: tile.sizing,
    ...(tile.protocols ? { protocols: tile.protocols } : {}),
    resources: Object.fromEntries(resources)
  };
  const manifestCid = toString(await create(CODEC_DCBOR, encode(manifest)));
  const reference = await createRecord(account, TILE, {
    cid: manifestCid,
    tile: manifest,
    createdAt: now
  });
  return { ...reference, manifestCid };
};

export interface Share {
  /** The post's text. */
  text: string;
  /** The tile's record, as publishTile() returned it. */
  tile: StrongRef;
  /** The link card's title and description: the tile's own name and description. */
  title: string;
  description: string;
  /** Where the link card goes in an app that does not play tiles. */
  link: string;
}

/**
 * Posts a tile to the account's feed. No lexicon has a tile embed yet, so the post carries an ordinary link card with one field more, `tile`, a strong reference to the tile's record: the convention mu.social, twinkl and Skeets read. An app that does not know it shows the link card.
 */
export const shareTile = async (
  account: Session,
  { text, tile, title, description, link }: Share,
  now: string
): Promise<StrongRef> =>
  createRecord(account, "app.bsky.feed.post", {
    text,
    createdAt: now,
    embed: {
      $type: "app.bsky.embed.external",
      external: {
        uri: link,
        title,
        description,
        tile: { uri: tile.uri, cid: tile.cid }
      }
    }
  });
