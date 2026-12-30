// A deck and its tile on a PDS, over XRPC: the deck as a dev.mtgkit.test.deck record, the tile as an ing.dasl.masl record whose files are blobs (the lexicon appendix of https://dasl.ing/tiles.html), and a post that carries the tile into a feed.
// A deck's history is on the PDS too, since a PDS keeps a record only as it is now: every save that changes a deck writes the deck as it then is as a dev.mtgkit.test.deckVersion record, which names the version it was made from, and the deck's record names the last of them (`head`). A copy of someone's deck names what it was copied from in the same way, so decks copied from one another are one history across repositories, as forks are in git.
// A deck is not always for everyone. Where a session names a space (`inSpace`), the deck and its versions are written to that space and not to the repository: the same records, under the same keys and with the same CIDs, on the same server, read only by whoever the space's policy lets in (atproto's permissioned data, `com.atproto.space.*`). A record's address says which it is in, `at://<did>/…` or `at:space/<authority>/<type>/<key>/<did>/…`, so whatever reads a record by its address reads it from either.
// Every call goes through a handler: given an XRPC path and what to send, it reaches the PDS and says who is asking. signIn() makes one from a password, reader() one for a PDS's public records, and an OAuth session is one already (`@atcute/client` calls the same shape a fetch handler), so the same code serves a script, a Terrarium sandbox and an app whose tokens are bound to a key.
import { encode } from "@atcute/cbor";
import { CODEC_DCBOR, CODEC_RAW, create, toString } from "@atcute/cid";
import { Client, type XRPCErrorPayload } from "@atcute/client";
import {
  blobUploadType,
  uploadedBlobRef,
  verifyUploadedBlob,
  type BlobRef,
  type StoredMasl
} from "@dasl/tile-lexicon";
import {
  DECK,
  DECK_VERSION,
  deck as deckSchema,
  deckVersion as versionSchema,
  type Deck,
  type DeckVersion,
  type VersionRef
} from "@mtgkit/lexicons";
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

/** An account, signed in: who it is, and calls to its PDS as that account. With `space`, the address of a space (`spaceAt`), its decks are the ones in that space, and not the ones in its repository. */
export interface Session {
  did: string;
  handle: Handler;
  space?: string;
}

/** The address of a space: whose it is, what kind it is (the NSID of a space type, such as `dev.mtgkit.test.deckbox`) and its key. The space keyed `self` is by convention an account's personal one. */
export const spaceAt = (
  authority: string,
  type: string,
  skey: string
): string => `at:space/${authority}/${type}/${skey}`;

/** The same account, with its decks in `space`: what the deck functions write and read with it is there. */
export const inSpace = (account: Session, space: string): Session => ({
  ...account,
  space
});

// Where an account's records are, as the calls differ between the two: the methods' namespace, what every call says of where, and the address of a record there.
interface Home {
  methods: "com.atproto.repo" | "com.atproto.space";
  where: Record<string, string>;
  uri: (collection: string, rkey: string) => string;
}

const homeOf = (did: string, space?: string): Home =>
  space === undefined
    ? {
        methods: "com.atproto.repo",
        where: { repo: did },
        uri: (collection, rkey) => `at://${did}/${collection}/${rkey}`
      }
    : {
        methods: "com.atproto.space",
        where: { space, repo: did },
        uri: (collection, rkey) => `${space}/${did}/${collection}/${rkey}`
      };

/** The address of one of an account's records: in its repository, or in `space`. */
export const recordAt = (
  did: string,
  collection: string,
  rkey: string,
  space?: string
): string => homeOf(did, space).uri(collection, rkey);

const SPACE = "at:space/";

/** A record's address, taken apart: whose record it is, its collection and key, and the space it is in, where it is in one. An address that is neither kind comes apart into names of nothing, which the PDS asked for it then says. */
export const placeOf = (
  uri: string
): { did: string; collection: string; rkey: string; space?: string } => {
  if (uri.startsWith(SPACE)) {
    const [
      authority = "",
      type = "",
      skey = "",
      did = "",
      collection = "",
      rkey = ""
    ] = uri.slice(SPACE.length).split("/");
    return { did, collection, rkey, space: spaceAt(authority, type, skey) };
  }
  const [did = "", collection = "", rkey = ""] = uri
    .replace("at://", "")
    .split("/");
  return { did, collection, rkey };
};

const located = (
  uri: string
): { home: Home; collection: string; rkey: string } => {
  const { did, collection, rkey, space } = placeOf(uri);
  return { home: homeOf(did, space), collection, rkey };
};

// A record's key, which is the last part of its address wherever it is.
const keyOf = (uri: string): string => uri.slice(uri.lastIndexOf("/") + 1);

// One of a deck's own versions as a record's address and CID say it, which is what writing one answers with.
const versionAt = ({ uri, cid }: StrongRef): VersionRef => ({
  rkey: keyOf(uri),
  cid
});

// A deck's own version as records named it before they named it by key: by its address. Such records are still in people's repositories, and are never written again as they are.
const byAddress = v.object({ uri: v.string(), cid: v.string() });
const headByAddress = v.looseObject({ head: byAddress });
const parentsByAddress = v.looseObject({ parents: v.array(v.unknown()) });

/** A deck's record as it is read, with the version it is at named by key where the record names it by address, as records written before December 2026's end do. The key is the end of the address, and the version is where the deck is. */
const asDeck = (value: unknown): unknown =>
  v.is(headByAddress, value)
    ? { ...value, head: versionAt(value.head) }
    : value;

/**
 * A version's record as it is read, with what it was made from named by key where the record names it by address. Then a deck's own versions were named so, and so was what a copy's first version was copied from, which is not a version of the deck: of those, the ones that are versions in `did`'s own records are kept, by key, and the rest, in someone else's, are left to the deck's record to say (`forkedFrom`).
 */
const asVersion = (value: unknown, did: string): unknown =>
  v.is(parentsByAddress, value)
    ? {
        ...value,
        parents: value.parents.flatMap((parent): unknown[] => {
          if (!v.is(byAddress, parent)) {
            return [parent];
          }
          const from = placeOf(parent.uri);
          return from.did === did && from.collection === DECK_VERSION
            ? [versionAt(parent)]
            : [];
        })
      }
    : value;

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

// What of a request's body a handler is given: text, or bytes that are their own and not shared with another thread, which is all this module sends.
const sendable = (body: unknown): body is string | Uint8Array<ArrayBuffer> =>
  typeof body === "string" ||
  (body instanceof Uint8Array && body.buffer instanceof ArrayBuffer);

/** `@atcute/client`'s XRPC client, for methods named as they are called: what one answers is read by whoever asked, since the methods of a space are in no published lexicon yet. */
export type Xrpc = Client<Record<string, unknown>, Record<string, unknown>>;

/**
 * An XRPC client over a handler: the client writes a call (its address, its query, its body) and reads what the PDS answers, and the handler sends it, as anyone or as an account.
 *
 * A handler takes no more than crosses a Worker's RPC boundary (`Call`), so the client's request is said that way: its method in capitals, as whatever signs a request reads it, its headers as a plain object, and a body that is text or bytes.
 */
export const clientOf = (handle: Handler): Xrpc =>
  new Client({
    handler: async (pathname, { method, headers, body }) =>
      handle(pathname, {
        method: method?.toUpperCase() === "POST" ? "POST" : "GET",
        headers: Object.fromEntries(new Headers(headers)),
        ...(sendable(body) ? { body } : {})
      })
  });

/** A call a PDS refused. Its message says which and why, in the PDS's own words; `code` is the error it named, such as `RecordNotFound`, for a caller that does something about one, and `UnknownXRPCError`, the client's name for it, where the PDS or something in front of it named none. */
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
const answer = (
  method: string,
  response:
    | { ok: true; data: unknown }
    | { ok: false; status: number; data: XRPCErrorPayload }
): unknown => {
  if (response.ok) {
    return response.data;
  }
  throw new PdsError(method, response.status, JSON.stringify(response.data));
};

/** Calls a procedure of a PDS through `handle`, and answers with what it answered. A `PdsError`, where it refused. `body` is the call's input, or the bytes of a blob with their `type`. */
export const procedure = async (
  handle: Handler,
  method: string,
  body: Uint8Array<ArrayBuffer> | Record<string, unknown>,
  type?: string
): Promise<unknown> =>
  answer(
    method,
    await clientOf(handle).post(method, {
      as: "json",
      input: body,
      ...(type === undefined ? {} : { headers: { "content-type": type } })
    })
  );

/** Asks a query of a PDS through `handle`, and answers with what it answered. A `PdsError`, where it refused. */
export const query = async (
  handle: Handler,
  method: string,
  params: Record<string, string>
): Promise<unknown> =>
  answer(method, await clientOf(handle).get(method, { as: "json", params }));

// A record as its PDS has it, unread, with its CID.
const recordOf = async (
  handle: Handler,
  home: Home,
  collection: string,
  rkey: string
): Promise<{ value: unknown; cid: string }> =>
  v.parse(
    v.object({ value: v.unknown(), cid: v.string() }),
    await query(handle, `${home.methods}.getRecord`, {
      ...home.where,
      collection,
      rkey
    })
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
  record: Record<string, unknown>,
  rkey?: string
): Promise<StrongRef> =>
  v.parse(
    strongRef,
    await procedure(
      account.handle,
      `${homeOf(account.did, account.space).methods}.createRecord`,
      {
        ...homeOf(account.did, account.space).where,
        collection,
        ...(rkey === undefined ? {} : { rkey }),
        record: { $type: collection, ...record }
      }
    )
  );

/**
 * Makes a space of the account's own, of the kind `type` and keyed `skey`, for the account alone to read (`com.atproto.personalspace.policy`), and answers with its address. One that is there already is left as it is: a space is made once, and whoever is about to write to it need not know whether this is the first time.
 *
 * A record cannot be written to a space that has not been made, so this comes before an account's first deck in one.
 */
export const openSpace = async (
  account: Session,
  type: string,
  skey: string
): Promise<string> => {
  try {
    await procedure(account.handle, "com.atproto.space.createSpace", {
      spaceType: type,
      skey,
      policy: { $type: "com.atproto.personalspace.policy" }
    });
  } catch (error) {
    if (!(error instanceof PdsError && error.code === "SpaceAlreadyExists")) {
      throw error;
    }
  }
  return spaceAt(account.did, type, skey);
};

/** What a deck is, to whoever reads it: its name, what it is for, what is said of it, and its cards. A deck's record and each of its versions say it in these fields. */
export type Content = Pick<
  Deck,
  "name" | "format" | "description" | "tags" | "slots"
>;

/** What a deck or a version is, without when and where it was written and what it was made from. */
export const contentOf = ({
  name,
  format,
  description,
  tags,
  slots
}: Content): Content => ({
  ...(name === undefined ? {} : { name }),
  ...(format === undefined ? {} : { format }),
  ...(description === undefined ? {} : { description }),
  ...(tags === undefined ? {} : { tags }),
  slots
});

// A value as text that is the same for the same value, whatever order its fields were written in: a record read back from a PDS has its fields in the PDS's order, and one a page sends has them in the page's.
const written = (value: unknown): string =>
  JSON.stringify(value, (_key, each: unknown) =>
    each !== null && typeof each === "object" && !Array.isArray(each)
      ? Object.fromEntries(
          Object.entries(each).toSorted(([a], [b]) => (a < b ? -1 : 1))
        )
      : each
  );

/** Whether two decks are the same deck to whoever reads them: the same name, format, description, tags and cards, in the same order. A save of a deck that is the same as it was changes nothing, and is not a version of it. */
export const sameDeck = (one: Content, other: Content): boolean =>
  written(contentOf(one)) === written(contentOf(other));

const SORTABLE = "234567abcdefghijklmnopqrstuvwxyz";

/** A record key made here and not by the PDS, as a PDS makes them (a TID: the time in microseconds and ten bits to tell two of the same moment apart, in thirteen characters that sort as the time does). A deck's key is made before the deck is written, because its first version, which is written first, names it. */
export const tid = (
  at: number = Date.now(),
  clock: number = Math.floor(Math.random() * 1024)
): string => {
  let rest = ((BigInt(at) * 1000n) << 10n) | BigInt(clock);
  let key = "";
  for (let place = 0; place < 13; place += 1) {
    key = SORTABLE.charAt(Number(rest & 31n)) + key;
    rest >>= 5n;
  }
  return key;
};

// The deck as it is at `at`, kept as a record of its own that says what it was made from.
const keepVersion = async (
  account: Session,
  rkey: string,
  deck: Content,
  parents: VersionRef[],
  at: string,
  message?: string
): Promise<VersionRef> =>
  versionAt(
    await createRecord(
      account,
      DECK_VERSION,
      v.parse(versionSchema, {
        $type: DECK_VERSION,
        deck: rkey,
        parents,
        ...contentOf(deck),
        ...(message === undefined || message === "" ? {} : { message }),
        createdAt: at
      })
    )
  );

/**
 * Saves a deck as a new record, with its first version. The deck is checked against its schema first: a PDS that does not know the lexicon stores whatever it is given.
 *
 * `forkedFrom` is what the deck is a copy of, when it is one: a version of another deck, or that deck's own record where it has no versions (`originOf`). The copy's first version is made from it, and the copy's record says so for good.
 *
 * The version is written first, and the deck after it, naming it. Should the second write fail, what is left is a version of a deck that is not there, which nothing shows; the other way about would leave a deck that does not know its history.
 */
export const saveDeck = async (
  account: Session,
  deck: Deck,
  { forkedFrom, message }: { forkedFrom?: StrongRef; message?: string } = {}
): Promise<StrongRef> => {
  const checked = v.parse(deckSchema, deck);
  const rkey = tid();
  const head = await keepVersion(
    account,
    rkey,
    checked,
    [],
    checked.createdAt,
    message
  );
  return createRecord(
    account,
    DECK,
    { ...checked, head, ...(forkedFrom === undefined ? {} : { forkedFrom }) },
    rkey
  );
};

/** What a copy of a deck says it was copied from: the version the deck is at, or the deck's own record, at the version read, where it has no versions. */
export const originOf = (
  uri: string,
  { deck, cid }: { deck: Deck; cid: string }
): StrongRef => {
  if (deck.head === undefined) {
    return { uri, cid };
  }
  // The version is where the deck is, and a copy is somewhere else: what the copy names is the version's address.
  const { did, space } = placeOf(uri);
  return {
    uri: recordAt(did, DECK_VERSION, deck.head.rkey, space),
    cid: deck.head.cid
  };
};

/** Reads a deck record back, from the PDS that holds it, with the version read: its CID, which a change made from what was read names (`updateDeck`'s `from`). Reading a deck in a repository needs no session: records there are public, so reader() will do. One in a space (an `at:space/…` address) is read by whoever its policy lets in, so `handle` is theirs. */
export const readDeckVersion = async (
  handle: Handler,
  uri: string
): Promise<{ deck: Deck; cid: string }> => {
  const { home, collection, rkey } = located(uri);
  const { value, cid } = await recordOf(handle, home, collection, rkey);
  return { deck: v.parse(deckSchema, asDeck(value)), cid };
};

/** Reads a deck record back, from the PDS that holds it, as `readDeckVersion` does. */
export const readDeck = async (handle: Handler, uri: string): Promise<Deck> =>
  (await readDeckVersion(handle, uri)).deck;

/**
 * Changes a deck where it is: reads the record, and writes what `change` makes of it over the version it read, with `now` as when it was last updated. A change made somewhere else in between is refused by the PDS (`InvalidSwap`) and not written over. `from` is the version the change was made from, when that was read earlier than now (`readDeckVersion`): a deck edited on a page for a while is refused in the same way when it was changed somewhere else since the page read it.
 *
 * A change that leaves the deck the same deck (`sameDeck`) writes nothing, and `changed` says so: a save with nothing to save is no version of the deck, and does not make it one that was changed today.
 *
 * Otherwise the deck as it now is is kept as a version, made from the version the deck was at, with `message` as what its owner says changed; and the deck's record names it. A deck that had no versions (one written before they were kept, or by a tool that keeps none) has what it was kept first, as the version the change is made from: its history would otherwise begin at its first change, with what it was before that nowhere.
 *
 * A deck in a space is changed the same way, but nothing there refuses a change made over another: a write to a space names no version to write over (bluesky-social/proposals#148). What is checked is what was read here, just before the write, so two changes that arrive within the few calls a save takes can still leave the later one standing alone.
 */
export const updateDeck = async (
  account: Session,
  rkey: string,
  change: (deck: Deck) => Deck,
  now: string,
  { from, message }: { from?: string; message?: string } = {}
): Promise<StrongRef & { changed: boolean }> => {
  const home = homeOf(account.did, account.space);
  const read = await recordOf(account.handle, home, DECK, rkey);
  const { cid } = read;
  const value = v.parse(deckSchema, asDeck(read.value));
  // Refused here as a PDS would refuse it, when the deck is no longer the version the change was made from: not every PDS checks `swapRecord` (Cirrus, which Terrarium runs, writes whatever it is sent), and none does for a deck in a space.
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
  const next = change(value);
  if (sameDeck(value, next)) {
    return { uri: home.uri(DECK, rkey), cid, changed: false };
  }
  const was =
    value.head ??
    (await keepVersion(
      account,
      rkey,
      value,
      [],
      value.updatedAt ?? value.createdAt
    ));
  const head = await keepVersion(account, rkey, next, [was], now, message);
  const reference = v.parse(
    strongRef,
    await procedure(account.handle, `${home.methods}.putRecord`, {
      ...home.where,
      collection: DECK,
      rkey,
      // Only the version read is written over: a change made somewhere else between the read and this write is refused by a PDS that checks. A write to a space takes no such word, and one that carried it could be refused for a field the method does not have.
      ...(account.space === undefined ? { swapRecord: cid } : {}),
      record: v.parse(deckSchema, { ...next, head, updatedAt: now })
    })
  );
  return { ...reference, changed: true };
};

export interface ListedDeck extends StrongRef {
  /** The deck, where the record is one the lexicon accepts. Another tool may have written something else under the same collection: it is listed, so that it can still be found and deleted, with no deck. */
  deck?: Deck;
}

// A repository's list gives each record's address; a space's gives its key, which the address is made from.
const listed = v.object({
  cursor: v.optional(v.string()),
  records: v.array(
    v.object({
      uri: v.optional(v.string()),
      rkey: v.optional(v.string()),
      cid: v.string(),
      value: v.unknown()
    })
  )
});

// How many records a PDS is asked for at a time, which is as many as it answers of a repository's.
const PAGE = 100;

interface Page {
  cursor?: string | undefined;
  records: Array<{ uri: string; cid: string; value: unknown }>;
}

// A hundred of a collection's records, newest first, from `cursor` on, each with its address, wherever they are.
const pageOf = async (
  handle: Handler,
  home: Home,
  collection: string,
  cursor?: string
): Promise<Page> => {
  const { records, cursor: next } = v.parse(
    listed,
    await query(handle, `${home.methods}.listRecords`, {
      ...home.where,
      collection,
      limit: String(PAGE),
      ...(cursor === undefined ? {} : { cursor })
    })
  );
  return {
    cursor: next,
    records: records.map(({ uri, rkey = "", cid, value }) => ({
      uri: uri ?? home.uri(collection, rkey),
      cid,
      value
    }))
  };
};

/** Every deck in a repo, newest first, or every deck of that account's in `space`. A PDS answers a hundred records at a time, so this asks until there are no more. A repository is read by anyone; a space by whoever its policy lets in, so `handle` is theirs. */
export const listDecks = async (
  handle: Handler,
  repo: string,
  space?: string
): Promise<ListedDeck[]> => {
  const home = homeOf(repo, space);
  const page = async (cursor?: string): Promise<ListedDeck[]> => {
    const { records, cursor: next } = await pageOf(handle, home, DECK, cursor);
    const decks = records.map(({ uri, cid, value }): ListedDeck => {
      const parsed = v.safeParse(deckSchema, asDeck(value));
      return parsed.success ? { uri, cid, deck: parsed.output } : { uri, cid };
    });
    return next === undefined || records.length === 0
      ? decks
      : [...decks, ...(await page(next))];
  };
  return page();
};

export interface ListedVersion extends StrongRef {
  version: DeckVersion;
}

// A version as it is listed, and as its PDS has it, to the byte: what a move writes again somewhere else.
interface KeptVersion extends ListedVersion {
  value: unknown;
}

// The versions of a deck in one place, the last saved first, with whether that is all of them (`listVersions`).
const versionsOf = async (
  handle: Handler,
  home: Home,
  did: string,
  rkey: string,
  pages: number
): Promise<{ versions: KeptVersion[]; whole: boolean }> => {
  const page = async (
    left: number,
    cursor?: string
  ): Promise<{ versions: KeptVersion[]; whole: boolean }> => {
    const { records, cursor: next } = await pageOf(
      handle,
      home,
      DECK_VERSION,
      cursor
    );
    const versions = records.flatMap(({ uri, cid, value }): KeptVersion[] => {
      const parsed = v.safeParse(versionSchema, asVersion(value, did));
      return parsed.success && parsed.output.deck === rkey
        ? [{ uri, cid, value, version: parsed.output }]
        : [];
    });
    if (
      next === undefined ||
      records.length === 0 ||
      // A deck's first version was made from none of its others.
      versions.some(({ version }) => version.parents.length === 0)
    ) {
      return { versions, whole: true };
    }
    if (left <= 1) {
      return { versions, whole: false };
    }
    const older = await page(left - 1, next);
    return { versions: [...versions, ...older.versions], whole: older.whole };
  };
  return page(pages);
};

/**
 * The versions of a deck, the last saved first, with whether that is all of them. A repository keeps every deck's versions in one collection, so the collection is read, a hundred records to a request, until the deck's first version is met (it was made from nothing, or from a record somewhere else, and nothing of the deck is older) or there are no more. `pages` is as many requests as the reading may make: a repository with more versions than that answers with the newest of the deck's, and `whole` says the oldest may be missing. Reading a repository needs no session. With `space`, the deck is the one in that space, whose versions are there with it.
 */
export const listVersions = async (
  handle: Handler,
  repo: string,
  rkey: string,
  { pages = 10, space }: { pages?: number; space?: string | undefined } = {}
): Promise<{ versions: ListedVersion[]; whole: boolean }> => {
  const { versions, whole } = await versionsOf(
    handle,
    homeOf(repo, space),
    repo,
    rkey,
    pages
  );
  return {
    versions: versions.map(({ uri, cid, version }) => ({ uri, cid, version })),
    whole
  };
};

/** Reads one version of a deck, from the PDS that holds it, with its CID. Reading one in a repository needs no session; one in a space is read as `readDeckVersion` reads a deck there. */
export const readVersion = async (
  handle: Handler,
  uri: string
): Promise<ListedVersion> => {
  const { did } = placeOf(uri);
  const { home, collection, rkey } = located(uri);
  const { value, cid } = await recordOf(handle, home, collection, rkey);
  return { uri, cid, version: v.parse(versionSchema, asVersion(value, did)) };
};

// As many writes as a PDS takes in one call.
const WRITES = 200;

// One write of several made at once, as the place it is made in names it.
const writeOf = (
  home: Home,
  kind: "create" | "delete",
  collection: string,
  rkey: string,
  value?: unknown
): Record<string, unknown> => ({
  $type: `${home.methods}.applyWrites#${kind}`,
  collection,
  rkey,
  ...(value === undefined ? {} : { value })
});

const applied = v.object({
  results: v.optional(v.array(v.object({ cid: v.optional(v.string()) })))
});

// Several writes to one place, as many to a call as a PDS takes, each call whole or not at all. Answers with the CID of what each write left, in their order, where the PDS says.
const apply = async (
  handle: Handler,
  home: Home,
  writes: ReadonlyArray<Record<string, unknown>>
): Promise<Array<string | undefined>> => {
  const cids: Array<string | undefined> = [];
  for (let from = 0; from < writes.length; from += WRITES) {
    const calls = writes.slice(from, from + WRITES);
    // One after another: what comes first is what the rest are of.
    // oxlint-disable-next-line no-await-in-loop
    const { results = [] } = v.parse(
      applied,
      // oxlint-disable-next-line no-await-in-loop
      await procedure(handle, `${home.methods}.applyWrites`, {
        ...home.where,
        writes: calls
      })
    );
    cids.push(...calls.map((_, index) => results[index]?.cid));
  }
  return cids;
};

// A deck and the versions of it at these keys, deleted from one place: the deck in the first call, and what follows it is only more of its versions.
const remove = async (
  handle: Handler,
  home: Home,
  rkey: string,
  versions: readonly string[]
): Promise<void> => {
  await apply(handle, home, [
    writeOf(home, "delete", DECK, rkey),
    ...versions.map((key) => writeOf(home, "delete", DECK_VERSION, key))
  ]);
};

/** Deletes a deck, by its record key (the last part of its URI), and every version of it: a deck's history is the deck's, and left behind it would be records that nothing shows and their owner could not find to delete. The deck and its versions go in one write, all of it or none, where there are no more of them than a PDS takes in one. A copy someone made of the deck is theirs, and stays: what it says it was copied from is then no longer there. */
export const deleteDeck = async (
  account: Session,
  rkey: string
): Promise<void> => {
  const home = homeOf(account.did, account.space);
  const { versions } = await versionsOf(
    account.handle,
    home,
    account.did,
    rkey,
    10
  );
  await remove(
    account.handle,
    home,
    rkey,
    versions.map(({ uri }) => keyOf(uri))
  );
};

/** A deck that could not be moved, with nothing lost: it is still where it was. `code` says why: `history` when it has more versions than a move reads, `differs` when the other place already has a version of it that is not the same. */
export class MoveError extends Error {
  override readonly name = "MoveError";
  readonly code: "history" | "differs";

  constructor(code: "history" | "differs", message: string) {
    super(message);
    this.code = code;
  }
}

// How far back a move reads for a deck's versions: a hundred to a request.
const MOVED = 20;

/**
 * Moves a deck, with every version of it, between the account's repository and a space, or from one space to another: to `to`, the address of a space (which is to be there already, `openSpace`), or to the repository where `to` is undefined. The session says where the deck is (`inSpace`). The deck keeps its record key and so does each version, and since they name one another by key every record is written as it was read, to the byte, with the CID it had: nothing of the history changes, and a move back is the same records again.
 *
 * It is written where it is going first, and only then deleted where it was, so that a move that fails leaves the deck in one place or in both and never in neither. In both, the deck is its owner's to move again, which finishes the move: what is already there and the same is left, and the deck's record is written over.
 *
 * What a deck was copied from (`forkedFrom`) is an address, and an address in a space says that a record is there. Written to the repository, where anyone reads it, it would say so to everyone: so a deck made public forgets what it was copied from where that is in a space, and `forgot` says that it did. Its CID is then another: `was` is the CID of the deck's record as it was read where it was, for whoever holds that one to know theirs is the deck that moved.
 *
 * Throws a `MoveError` and moves nothing when the deck has more versions than are read (two thousand records of the account's versions, of all its decks), or when a version already at the destination is not the version of that key being moved.
 */
export const moveDeck = async (
  account: Session,
  rkey: string,
  to: string | undefined
): Promise<StrongRef & { forgot: boolean; was: string }> => {
  const from = homeOf(account.did, account.space);
  const dest = homeOf(account.did, to);
  const { value, cid } = await recordOf(account.handle, from, DECK, rkey);
  const uri = dest.uri(DECK, rkey);
  if (uri === from.uri(DECK, rkey)) {
    return { uri, cid, forgot: false, was: cid };
  }
  const { forkedFrom, ...rest } = v.parse(
    v.looseObject({ forkedFrom: v.optional(byAddress) }),
    value
  );
  const forgot =
    to === undefined &&
    forkedFrom !== undefined &&
    placeOf(forkedFrom.uri).space !== undefined;
  const record = forgot ? rest : value;
  const kept = await versionsOf(account.handle, from, account.did, rkey, MOVED);
  if (!kept.whole) {
    throw new MoveError(
      "history",
      "The deck has more versions than can be moved at once."
    );
  }
  // The oldest first, so that whatever part of them is landed is a history from its start.
  const versions = kept.versions.toReversed();
  const creates = versions.map(({ uri: at, value: as }) =>
    writeOf(dest, "create", DECK_VERSION, keyOf(at), as)
  );
  // What the destination has of the deck's versions, by key.
  const there = async (): Promise<Map<string, string>> =>
    new Map(
      (
        await versionsOf(account.handle, dest, account.did, rkey, MOVED)
      ).versions.map((each) => [keyOf(each.uri), each.cid])
    );
  // Every version is at the destination as it was, or the move goes no further: a deck whose history is not what it names is no deck to delete the first copy of.
  const same = (cids: ReadonlyArray<string | undefined>): void => {
    if (versions.some(({ cid: was }, index) => cids[index] !== was)) {
      throw new MoveError(
        "differs",
        "A version of the deck is already there, and is not the same."
      );
    }
  };
  let landed: Array<string | undefined>;
  let reference: StrongRef | undefined;
  try {
    // The versions and the deck together: a deck that has never been at the destination is there whole, or not at all.
    landed = await apply(account.handle, dest, [
      ...creates,
      writeOf(dest, "create", DECK, rkey, record)
    ]);
    const made = landed.at(-1);
    reference = made === undefined ? undefined : { uri, cid: made };
  } catch (error) {
    if (!(error instanceof PdsError) || error.status >= 500) {
      throw error;
    }
    // Refused, as a create of what is there already is: some of the deck is at the destination, from a move that did not finish. What is there and the same is left, and the rest is landed.
    const had = await there();
    // Before anything more is written: what is there and is not the same is not written past.
    same(versions.map(({ uri: at, cid: was }) => had.get(keyOf(at)) ?? was));
    const missing = creates.filter((_, index) => {
      const version = versions[index];
      return version !== undefined && !had.has(keyOf(version.uri));
    });
    const made = await apply(account.handle, dest, missing);
    let next = 0;
    landed = versions.map(({ uri: at }) => {
      const has = had.get(keyOf(at));
      if (has !== undefined) {
        return has;
      }
      next += 1;
      return made[next - 1];
    });
  }
  // A PDS that does not say what a write left is asked what is there.
  if (versions.some((_, index) => landed[index] === undefined)) {
    const has = await there();
    landed = versions.map(({ uri: at }) => has.get(keyOf(at)));
  }
  same(landed);
  // Written over what is there, where the deck could not be made: the deck being moved is the deck.
  reference ??= v.parse(
    strongRef,
    await procedure(account.handle, `${dest.methods}.putRecord`, {
      ...dest.where,
      collection: DECK,
      rkey,
      record
    })
  );
  await remove(
    account.handle,
    from,
    rkey,
    versions.map(({ uri: at }) => keyOf(at))
  );
  return { ...reference, forgot, was: cid };
};

export interface PublishedTile extends StrongRef {
  /** The CID of the tile's manifest alone: the same content published again has the same one, where the record's CID changes with its date. */
  manifestCid: string;
}

/**
 * Publishes a tile: every file as a blob, then the record that lists them. `now` is the record's `createdAt`.
 *
 * With `rkey`, the record is written at that key, over whatever tile was there: a tile that stands for one thing, as a deck's does, is kept at one address and is that thing as it now is, where a new record each time would leave every tile it ever had in the repository. A tile's key is a TID, as a deck's is (`tid`), so a deck's own key will do.
 */
export const publishTile = async (
  account: Session,
  tile: Tile,
  now: string,
  rkey?: string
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
    ...(tile.screenshots ? { screenshots: tile.screenshots } : {}),
    sizing: tile.sizing,
    ...(tile.protocols ? { protocols: tile.protocols } : {}),
    resources: Object.fromEntries(resources)
  };
  const manifestCid = toString(await create(CODEC_DCBOR, encode(manifest)));
  // What made the tile is said beside it and not in it: the manifest's CID is of what the tile is, and two makers of the same tile have made the same tile. `generator` is not in ing.dasl.masl either, and is carried as `protocols` is.
  const record = {
    cid: manifestCid,
    tile: manifest,
    ...(tile.generator === undefined ? {} : { generator: tile.generator }),
    createdAt: now
  };
  const reference =
    rkey === undefined
      ? await createRecord(account, TILE, record)
      : v.parse(
          strongRef,
          await procedure(account.handle, "com.atproto.repo.putRecord", {
            repo: account.did,
            collection: TILE,
            rkey,
            record: { $type: TILE, ...record }
          })
        );
  return { ...reference, manifestCid };
};

/** Takes away the tile at `rkey`. One that is not there is left not there: a PDS answers the same for both. Its files go when the PDS next clears the blobs no record names. */
export const removeTile = async (
  account: Session,
  rkey: string
): Promise<void> => {
  await procedure(account.handle, "com.atproto.repo.deleteRecord", {
    repo: account.did,
    collection: TILE,
    rkey
  });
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
