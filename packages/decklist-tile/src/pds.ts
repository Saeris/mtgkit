// A deck and its tile on a PDS, over XRPC: the deck as a dev.mtgkit.test.deck record, the tile as an ing.dasl.masl record whose files are blobs (the lexicon appendix of https://dasl.ing/tiles.html), and a post that carries the tile into a feed.
// A deck's history is on the PDS too, since a PDS keeps a record only as it is now: every save that changes a deck writes the deck as it then is as a dev.mtgkit.test.deckVersion record, which names the version it was made from, and the deck's record names the last of them (`head`). A copy of someone's deck names what it was copied from in the same way, so decks copied from one another are one history across repositories, as forks are in git.
// A deck is not always for everyone. Where a session names a space (`inSpace`), the deck and its versions are written to that space and not to the repository: the same records, under the same keys and with the same CIDs, on the same server, read only by whoever the space's policy lets in (atproto's permissioned data, `com.atproto.space.*`). A record's address says which it is in, `at://<did>/…` or `at:space/<authority>/<type>/<key>/<did>/…`, so whatever reads a record by its address reads it from either.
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
import {
  DECK,
  DECK_VERSION,
  deck as deckSchema,
  deckVersion as versionSchema,
  type Deck,
  type DeckVersion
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
  parents: StrongRef[],
  at: string,
  message?: string
): Promise<StrongRef> =>
  createRecord(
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
    forkedFrom === undefined ? [] : [forkedFrom],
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
): StrongRef =>
  deck.head === undefined
    ? { uri, cid }
    : { uri: deck.head.uri, cid: deck.head.cid };

/** Reads a deck record back, from the PDS that holds it, with the version read: its CID, which a change made from what was read names (`updateDeck`'s `from`). Reading a deck in a repository needs no session: records there are public, so reader() will do. One in a space (an `at:space/…` address) is read by whoever its policy lets in, so `handle` is theirs. */
export const readDeckVersion = async (
  handle: Handler,
  uri: string
): Promise<{ deck: Deck; cid: string }> => {
  const { home, collection, rkey } = located(uri);
  const { value, cid } = v.parse(
    v.object({ value: deckSchema, cid: v.string() }),
    await query(handle, `${home.methods}.getRecord`, {
      ...home.where,
      collection,
      rkey
    })
  );
  return { deck: value, cid };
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
  const { value, cid } = v.parse(
    v.object({ value: deckSchema, cid: v.string() }),
    await query(account.handle, `${home.methods}.getRecord`, {
      ...home.where,
      collection: DECK,
      rkey
    })
  );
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
      value.forkedFrom === undefined ? [] : [value.forkedFrom],
      value.updatedAt ?? value.createdAt
    ));
  const head = await keepVersion(
    account,
    rkey,
    next,
    [{ uri: was.uri, cid: was.cid }],
    now,
    message
  );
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
      const parsed = v.safeParse(deckSchema, value);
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

/**
 * The versions of a deck, the last saved first, with whether that is all of them. A repository keeps every deck's versions in one collection, so the collection is read, a hundred records to a request, until the deck's first version is met (it was made from nothing, or from a record somewhere else, and nothing of the deck is older) or there are no more. `pages` is as many requests as the reading may make: a repository with more versions than that answers with the newest of the deck's, and `whole` says the oldest may be missing. Reading a repository needs no session. With `space`, the deck is the one in that space, whose versions are there with it.
 */
export const listVersions = async (
  handle: Handler,
  repo: string,
  rkey: string,
  { pages = 10, space }: { pages?: number; space?: string | undefined } = {}
): Promise<{ versions: ListedVersion[]; whole: boolean }> => {
  const home = homeOf(repo, space);
  // Where the deck's own versions are: a parent anywhere else is what the deck was copied from.
  const here = home.uri(DECK_VERSION, "");
  const first = ({ parents }: DeckVersion): boolean =>
    parents.every(({ uri }) => !uri.startsWith(here));
  const page = async (
    left: number,
    cursor?: string
  ): Promise<{ versions: ListedVersion[]; whole: boolean }> => {
    const { records, cursor: next } = await pageOf(
      handle,
      home,
      DECK_VERSION,
      cursor
    );
    const versions = records.flatMap(({ uri, cid, value }): ListedVersion[] => {
      const parsed = v.safeParse(versionSchema, value);
      return parsed.success && parsed.output.deck === rkey
        ? [{ uri, cid, version: parsed.output }]
        : [];
    });
    if (
      next === undefined ||
      records.length === 0 ||
      versions.some(({ version }) => first(version))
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

/** Reads one version of a deck, from the PDS that holds it, with its CID. Reading one in a repository needs no session; one in a space is read as `readDeckVersion` reads a deck there. */
export const readVersion = async (
  handle: Handler,
  uri: string
): Promise<ListedVersion> => {
  const { home, collection, rkey } = located(uri);
  const { value, cid } = v.parse(
    v.object({ value: versionSchema, cid: v.string() }),
    await query(handle, `${home.methods}.getRecord`, {
      ...home.where,
      collection,
      rkey
    })
  );
  return { uri, cid, version: value };
};

// As many writes as a PDS takes in one call.
const WRITES = 200;

/** Deletes a deck, by its record key (the last part of its URI), and every version of it: a deck's history is the deck's, and left behind it would be records that nothing shows and their owner could not find to delete. The deck and its versions go in one write, all of it or none, where there are no more of them than a PDS takes in one. A copy someone made of the deck is theirs, and stays: what it says it was copied from is then no longer there. */
export const deleteDeck = async (
  account: Session,
  rkey: string
): Promise<void> => {
  const home = homeOf(account.did, account.space);
  const { versions } = await listVersions(account.handle, account.did, rkey, {
    space: account.space
  });
  const writes = [
    { collection: DECK, rkey },
    ...versions.map(({ uri }) => ({
      collection: DECK_VERSION,
      rkey: uri.slice(uri.lastIndexOf("/") + 1)
    }))
  ].map((write) => ({
    $type: `${home.methods}.applyWrites#delete`,
    ...write
  }));
  for (let from = 0; from < writes.length; from += WRITES) {
    // One after another: the deck is in the first, and what follows it is only more of its versions.
    // oxlint-disable-next-line no-await-in-loop
    await procedure(account.handle, `${home.methods}.applyWrites`, {
      ...home.where,
      writes: writes.slice(from, from + WRITES)
    });
  }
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
