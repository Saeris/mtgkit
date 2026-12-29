import { encode } from "@atcute/cbor";
import { CODEC_DCBOR, create, toString } from "@atcute/cid";
import {
  DECK,
  DECK_VERSION,
  deck as deckSchema,
  deckVersion as versionSchema,
  type Deck,
  type DeckVersion
} from "@mtgkit/lexicons";
import { mocks } from "@mtgkit/lexicons/mocks";
import { did as didOf } from "@saeris/valicon";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  clientOf,
  deleteDeck,
  inSpace,
  listDecks,
  listVersions,
  MoveError,
  moveDeck,
  openSpace,
  originOf,
  PdsError,
  procedure,
  query,
  readDeckVersion,
  sameDeck,
  saveDeck,
  spaceAt,
  tid,
  updateDeck,
  type Call,
  type Handler,
  type Session
} from "../pds.ts";

const body = v.object({
  repo: v.optional(v.string()),
  space: v.optional(v.string()),
  spaceType: v.optional(v.string()),
  skey: v.optional(v.string()),
  policy: v.optional(v.object({ $type: v.string() })),
  collection: v.optional(v.string()),
  rkey: v.optional(v.string()),
  swapRecord: v.optional(v.string()),
  record: v.optional(v.unknown()),
  writes: v.optional(
    v.array(
      v.object({
        $type: v.optional(v.string()),
        collection: v.string(),
        rkey: v.string(),
        value: v.optional(v.unknown())
      })
    )
  )
});

const answer = (value: unknown, status = 200): Response =>
  Response.json(value, { status });

const noSpace = (space = ""): Response =>
  answer({ error: "SpaceNotFound", message: `Space not found: ${space}` }, 404);

/** A repository as a PDS keeps one, and no more of a PDS than the deck functions ask of it: each record as it is now, under its collection and key, with the CID of its content. And the account's spaces, which a PDS keeps beside it and answers for as the protocol's lexicons say and Terrarium's PDS does: a space has to be made before anything is written to it, its list gives each record's key and not its address, and a write to it has no version to write over. `calls` is every method asked, in order; `put` and `all` are of the repository, or of `space`. */
const repository = (
  did: string,
  // A PDS need not say what each of several writes left, and this one does not.
  { quiet = false }: { quiet?: boolean } = {}
): {
  account: Session;
  calls: string[];
  /** Has the next call of a method fail, as a server that is down for a moment does. */
  fail: (method: string) => void;
  put: (
    collection: string,
    rkey: string,
    value: unknown,
    space?: string
  ) => Promise<string>;
  all: (
    collection: string,
    space?: string
  ) => { rkey: string; value: unknown }[];
} => {
  const records = new Map<string, { cid: string; value: unknown }>();
  // Each space the account has made, by its address, with the account's records in it.
  const spaces = new Map<string, typeof records>();
  const calls: string[] = [];
  const failing = new Set<string>();
  let made = 0;
  const put = async (
    collection: string,
    rkey: string,
    value: unknown,
    space?: string
  ): Promise<string> => {
    const cid = toString(await create(CODEC_DCBOR, encode(value)));
    (space === undefined ? records : spaces.get(space))?.set(
      `${collection}/${rkey}`,
      { cid, value }
    );
    return cid;
  };
  // Newest first, as a PDS lists them: a record's key sorts as the moment it was made.
  const all = (
    collection: string,
    space?: string
  ): { rkey: string; value: unknown }[] =>
    [...((space === undefined ? records : spaces.get(space)) ?? [])]
      .filter(([key]) => key.startsWith(`${collection}/`))
      .map(([key, { value }]) => ({
        rkey: key.slice(collection.length + 1),
        value
      }))
      .toSorted((a, b) => (a.rkey < b.rkey ? 1 : -1));
  // Several writes at once, all of them or none: a create of what is there already is refused, and so is a write named as another place's.
  const several = async (
    namespace: string,
    held: typeof records,
    writes: NonNullable<v.InferOutput<typeof body>["writes"]>,
    space?: string
  ): Promise<Response> => {
    const kinds = writes.map(({ $type = "" }) =>
      $type.startsWith(`${namespace}.applyWrites#`)
        ? $type.slice($type.indexOf("#") + 1)
        : ""
    );
    if (
      kinds.some((kind) => kind !== "create" && kind !== "delete") ||
      writes.some(
        ({ collection, rkey }, index) =>
          kinds[index] === "create" && held.has(`${collection}/${rkey}`)
      )
    ) {
      return answer({ error: "InvalidRequest" }, 400);
    }
    const results: unknown[] = [];
    for (const [index, { collection, rkey, value }] of writes.entries()) {
      if (kinds[index] === "delete") {
        held.delete(`${collection}/${rkey}`);
        results.push({});
      } else {
        // oxlint-disable-next-line no-await-in-loop -- in the order they were sent
        results.push({ cid: await put(collection, rkey, value, space) });
      }
    }
    return answer(quiet ? {} : { results });
  };
  const methods: Record<
    string,
    (
      asked: v.InferOutput<typeof body>,
      params: URLSearchParams
    ) => Promise<Response>
  > = {
    "com.atproto.repo.createRecord": async ({
      collection = "",
      rkey,
      record
    }) => {
      made += 1;
      const key = rkey ?? tid(Date.UTC(2026, 11, 24) + made, 0);
      const cid = await put(collection, key, record);
      return answer({ uri: `at://${did}/${collection}/${key}`, cid });
    },
    "com.atproto.repo.putRecord": async ({
      collection = "",
      rkey = "",
      swapRecord,
      record
    }) => {
      const was = records.get(`${collection}/${rkey}`)?.cid;
      if (swapRecord !== undefined && swapRecord !== was) {
        return answer({ error: "InvalidSwap" }, 400);
      }
      const cid = await put(collection, rkey, record);
      return answer({ uri: `at://${did}/${collection}/${rkey}`, cid });
    },
    "com.atproto.repo.applyWrites": async ({ writes = [] }) =>
      several("com.atproto.repo", records, writes),
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.repo.getRecord": async (_asked, params) => {
      const found = records.get(
        `${params.get("collection")}/${params.get("rkey")}`
      );
      return found
        ? answer({
            uri: `at://${did}/${params.get("collection")}/${params.get("rkey")}`,
            ...found
          })
        : answer({ error: "RecordNotFound" }, 400);
    },
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.repo.listRecords": async (_asked, params) => {
      const collection = params.get("collection") ?? "";
      const cursor = params.get("cursor");
      const limit = Number(params.get("limit"));
      const after = all(collection).filter(
        ({ rkey }) => cursor === null || rkey < cursor
      );
      const page = after.slice(0, limit);
      return answer({
        ...(after.length > limit ? { cursor: page.at(-1)?.rkey } : {}),
        records: page.map(({ rkey, value }) => ({
          uri: `at://${did}/${collection}/${rkey}`,
          cid: records.get(`${collection}/${rkey}`)?.cid,
          value
        }))
      });
    },
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.space.createSpace": async ({ spaceType = "", skey = "" }) => {
      const space = `at:space/${did}/${spaceType}/${skey}`;
      if (spaces.has(space)) {
        return answer({ error: "SpaceAlreadyExists" }, 409);
      }
      spaces.set(space, new Map());
      return answer({ space });
    },
    "com.atproto.space.createRecord": async ({
      space = "",
      collection = "",
      rkey,
      record
    }) => {
      if (!spaces.has(space)) {
        return noSpace(space);
      }
      made += 1;
      const key = rkey ?? tid(Date.UTC(2026, 11, 24) + made, 0);
      const cid = await put(collection, key, record, space);
      return answer({ uri: `${space}/${did}/${collection}/${key}`, cid });
    },
    "com.atproto.space.putRecord": async ({
      space = "",
      collection = "",
      rkey = "",
      swapRecord,
      record
    }) => {
      if (!spaces.has(space)) {
        return noSpace(space);
      }
      // The method has no such field, and a PDS that reads its input strictly refuses one it does not know.
      if (swapRecord !== undefined) {
        return answer({ error: "InvalidRequest" }, 400);
      }
      const cid = await put(collection, rkey, record, space);
      return answer({ uri: `${space}/${did}/${collection}/${rkey}`, cid });
    },
    "com.atproto.space.applyWrites": async ({ space = "", writes = [] }) => {
      const held = spaces.get(space);
      return held
        ? several("com.atproto.space", held, writes, space)
        : noSpace(space);
    },
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.space.getRecord": async (_asked, params) => {
      const space = params.get("space") ?? "";
      const collection = params.get("collection");
      const rkey = params.get("rkey");
      const held = spaces.get(space);
      if (!held) {
        return noSpace(space);
      }
      const found = held.get(`${collection}/${rkey}`);
      return found
        ? answer({ uri: `${space}/${did}/${collection}/${rkey}`, ...found })
        : answer({ error: "RecordNotFound" }, 400);
    },
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.space.listRecords": async (_asked, params) => {
      const space = params.get("space") ?? "";
      const held = spaces.get(space);
      if (!held) {
        return noSpace(space);
      }
      const collection = params.get("collection") ?? "";
      // A space's cursor names the collection too, and is whatever the PDS made it to whoever hands it back.
      const cursor = params.get("cursor")?.slice(collection.length + 1);
      const limit = Number(params.get("limit"));
      const after = all(collection, space).filter(
        ({ rkey }) => cursor === undefined || rkey < cursor
      );
      const page = after.slice(0, limit);
      return answer({
        ...(after.length > limit
          ? { cursor: `${collection}/${page.at(-1)?.rkey}` }
          : {}),
        records: page.map(({ rkey, value }) => ({
          collection,
          rkey,
          cid: held.get(`${collection}/${rkey}`)?.cid,
          value
        }))
      });
    }
  };
  return {
    calls,
    fail: (method) => {
      failing.add(method);
    },
    put,
    all,
    account: {
      did,
      handle: async (pathname, init) => {
        const { pathname: path, searchParams } = new URL(
          pathname,
          "https://pds.test"
        );
        const method = path.replace("/xrpc/", "");
        calls.push(method);
        if (failing.delete(method)) {
          return answer({ error: "InternalServerError" }, 500);
        }
        const asked =
          typeof init?.body === "string"
            ? v.parse(body, JSON.parse(init.body))
            : { repo: did };
        return (
          (await methods[method]?.(asked, searchParams)) ??
          answer({ error: "MethodNotImplemented" }, 501)
        );
      }
    }
  };
};

const made = mocks();

// A slot as any tool may have written it, with whatever else a slot may say.
const written = made.slot({ card: made.cardRef() });

// Slots alike in all but the card and its count, so that what a test finds changed is what it changed.
const card = (name: string, quantity: number): Deck["slots"][number] => ({
  ...written,
  section: "mainboard",
  quantity,
  card: { ...written.card, name }
});

// A deck with all a deck may say, as a tool that keeps no history wrote it: at no version, a copy of nothing and never changed, each of which a save or a test gives it. Its format is one no test changes it to.
const phoenix: Deck = made.deck({
  name: "Izzet Phoenix",
  format: "pioneer",
  slots: [card("Arclight Phoenix", 4), card("Opt", 4)],
  head: undefined,
  forkedFrom: undefined,
  updatedAt: undefined
});

const identity = v.pipe(v.string(), didOf());
const alice = made.mock(identity);
const bob = made.mock(identity);

// The hash of a record that is nowhere here.
const { cid: elsewhere } = made.strongRef();

// A value with its fields in the other order, which is the same value to whoever reads it.
const reordered = <T extends object>(value: T): T =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the same fields with the same values
  Object.fromEntries(Object.entries(value).toReversed()) as T;

const keyOf = (uri: string): string => uri.slice(uri.lastIndexOf("/") + 1);
const versions = (of: {
  all: (collection: string) => { value: unknown }[];
}): DeckVersion[] =>
  of.all(DECK_VERSION).map(({ value }) => v.parse(versionSchema, value));
const decks = (of: {
  all: (collection: string) => { value: unknown }[];
}): Deck[] => of.all(DECK).map(({ value }) => v.parse(deckSchema, value));
const writes = (calls: readonly string[]): string[] =>
  calls.filter(
    (method) =>
      !method.endsWith(".getRecord") && !method.endsWith(".listRecords")
  );

describe("a deck's history, kept in its owner's repository", () => {
  // A repository keeps a record as it is now. What a deck was is only ever known if it was written down, as a record of its own, at the time: and the first time is when the deck is made.
  it("keeps a new deck as its first version, which was made from nothing and which the deck names", async () => {
    const pds = repository(alice);

    const saved = await saveDeck(pds.account, phoenix);

    const [deck, ...others] = decks(pds);
    const [first, ...more] = versions(pds);
    expect([others, more]).toEqual([[], []]);
    expect(first).toMatchObject({
      deck: keyOf(saved.uri),
      parents: [],
      name: "Izzet Phoenix",
      slots: phoenix.slots,
      createdAt: phoenix.createdAt
    });
    // The deck's record says which version it is, by the hash of that version's content: a reference that names that content and no later one.
    const rkey = pds.all(DECK_VERSION)[0]?.rkey ?? "";
    expect(deck?.head).toEqual({
      rkey,
      cid: await pds.put(DECK_VERSION, rkey, pds.all(DECK_VERSION)[0]?.value)
    });
  });

  // Pressing save with nothing changed is not a change: a version for each press would bury the deck's real changes, and the deck would say it was changed on a day it was not.
  it("writes nothing when a save leaves the deck the same deck", async () => {
    const pds = repository(alice);
    const saved = await saveDeck(pds.account, phoenix);
    const before = pds.calls.length;

    // The same deck, as a page sends it back: every field there, in whatever order the page had them.
    const result = await updateDeck(
      pds.account,
      keyOf(saved.uri),
      (deck) => ({
        ...deck,
        name: "Izzet Phoenix",
        slots: deck.slots.map(
          ({ quantity, section, card: named, ...rest }) => ({
            ...rest,
            card: named,
            quantity,
            section
          })
        )
      }),
      "2026-12-24T09:00:00.000Z"
    );

    expect(result).toEqual({ ...saved, changed: false });
    expect(writes(pds.calls.slice(before))).toEqual([]);
    expect(versions(pds)).toHaveLength(1);
    expect(decks(pds)[0]?.updatedAt).toBeUndefined();
  });

  // A version says what it was made from, as a commit names its parent: followed back, the versions are the deck's history, in order, whatever order a server lists them in.
  it("keeps a changed deck as a version made from the one before, with what its owner said of the change", async () => {
    const pds = repository(alice);
    const saved = await saveDeck(pds.account, phoenix);
    const [was] = decks(pds);

    const result = await updateDeck(
      pds.account,
      keyOf(saved.uri),
      (deck) => ({ ...deck, slots: [card("Arclight Phoenix", 4)] }),
      "2026-12-24T09:00:00.000Z",
      { message: "Cut the Opts" }
    );

    expect(result.changed).toBe(true);
    const [latest, first] = versions(pds);
    expect(latest).toMatchObject({
      deck: keyOf(saved.uri),
      parents: [was?.head],
      message: "Cut the Opts",
      slots: [card("Arclight Phoenix", 4)],
      createdAt: "2026-12-24T09:00:00.000Z"
    });
    // The first version is the deck as it was: nothing of it was written over.
    expect(first?.slots).toEqual(phoenix.slots);
    const [deck] = decks(pds);
    expect(deck?.updatedAt).toBe("2026-12-24T09:00:00.000Z");
    expect(deck?.head?.rkey).toBe(pds.all(DECK_VERSION)[0]?.rkey);
    expect(deck?.head).not.toEqual(was?.head);
  });

  // What a deck was copied from is somewhere else, and may be somewhere not everyone reads. A version says nothing of it, so that a version is the same record wherever its deck is kept; the deck's own record says it, where it can be taken away if the deck is ever made public and its source is not, and goes on saying it through every change.
  it("leaves what a copy was copied from to the copy's own record, and out of its versions", async () => {
    const pds = repository(alice);
    const forkedFrom = made.strongRef();
    await pds.put(DECK, "3mcrzzzzzzz2a", { ...phoenix, forkedFrom });

    await updateDeck(
      pds.account,
      "3mcrzzzzzzz2a",
      (deck) => ({ ...deck, name: "Phoenix, renamed" }),
      "2026-12-24T09:00:00.000Z"
    );

    const [, first] = versions(pds);
    expect(first?.parents).toEqual([]);
    expect(decks(pds)[0]?.forkedFrom).toEqual(forkedFrom);
  });

  // A form sends the note's field whether or not anything was typed in it. A version with a note that says nothing would be shown as one that has a note.
  it("keeps no note with a version where the note given says nothing", async () => {
    const pds = repository(alice);
    const saved = await saveDeck(pds.account, phoenix, { message: "" });

    await updateDeck(
      pds.account,
      keyOf(saved.uri),
      (deck) => ({ ...deck, name: "Phoenix, renamed" }),
      "2026-12-24T09:00:00.000Z",
      { message: "" }
    );

    expect(versions(pds).map((each) => "message" in each)).toEqual([
      false,
      false
    ]);
  });

  // A deck saved before versions were kept, or by a tool that keeps none, has no version to make its first change from. Were the change its first version, what the deck was before it would be in no record at all.
  it("keeps what a deck with no history was, before its first change, as the version that change was made from", async () => {
    const pds = repository(alice);
    await pds.put(DECK, "3mcrzzzzzzz2a", phoenix);

    await updateDeck(
      pds.account,
      "3mcrzzzzzzz2a",
      (deck) => ({ ...deck, name: "Phoenix, renamed" }),
      "2026-12-24T09:00:00.000Z"
    );

    const [latest, first] = versions(pds);
    expect(first).toMatchObject({
      parents: [],
      name: "Izzet Phoenix",
      createdAt: phoenix.createdAt
    });
    expect(latest).toMatchObject({ name: "Phoenix, renamed" });
    expect(latest?.parents.map(({ rkey }) => rkey)).toEqual([
      pds.all(DECK_VERSION)[1]?.rkey
    ]);
  });

  // The deck was changed somewhere else after the page that is saving read it. The save is refused, and must leave nothing behind: a version of a change that never reached the deck would be in its history as something that happened.
  it("keeps no version of a change that is refused because the deck was changed elsewhere", async () => {
    const pds = repository(alice);
    const saved = await saveDeck(pds.account, phoenix);
    await updateDeck(
      pds.account,
      keyOf(saved.uri),
      (deck) => ({ ...deck, name: "Changed elsewhere" }),
      "2026-12-24T09:00:00.000Z"
    );

    await expect(
      updateDeck(
        pds.account,
        keyOf(saved.uri),
        (deck) => ({ ...deck, name: "Changed here" }),
        "2026-12-24T09:05:00.000Z",
        { from: saved.cid }
      )
    ).rejects.toMatchObject({ code: "InvalidSwap" });
    await expect(
      updateDeck(
        pds.account,
        "nothing",
        (deck) => deck,
        "2026-12-24T09:05:00.000Z"
      )
    ).rejects.toBeInstanceOf(PdsError);

    expect(versions(pds).map(({ name }) => name)).toEqual([
      "Changed elsewhere",
      "Izzet Phoenix"
    ]);
  });

  // A copy says where it came from in both places a reader looks: its record, for good, and its first version, as that version's parent. So a history followed back from any copy reaches the deck it was copied from, in whoever's repository that is.
  it("has a copy say which version it was copied from, by that version's address in the other repository", async () => {
    const theirs = repository(bob);
    const mine = repository(alice);
    const source = await saveDeck(theirs.account, phoenix);
    const origin = originOf(
      source.uri,
      await readDeckVersion(theirs.account.handle, source.uri)
    );

    await saveDeck(
      mine.account,
      { ...phoenix, createdAt: "2026-12-24T09:00:00.000Z" },
      { forkedFrom: origin }
    );

    // The deck names its version by key, since the version is wherever the deck is. A copy is somewhere else, and names it by where it is.
    expect(origin).toEqual({
      uri: `at://${bob}/${DECK_VERSION}/${theirs.all(DECK_VERSION)[0]?.rkey}`,
      cid: decks(theirs)[0]?.head?.cid
    });
    expect(decks(mine)[0]?.forkedFrom).toEqual(origin);
    expect(versions(mine)[0]?.parents).toEqual([]);
    // Nothing is written to the repository copied from: a copy is its maker's.
    expect(writes(theirs.calls)).toHaveLength(2);
  });

  // A deck another tool wrote has no version to name. The copy names the deck's own record, as it was when it was copied.
  it("says a copy of a deck with no versions was made from the deck's own record, as it then was", async () => {
    const theirs = repository(bob);
    const cid = await theirs.put(DECK, "3mcrzzzzzzz2a", phoenix);
    const uri = `at://${bob}/${DECK}/3mcrzzzzzzz2a`;

    expect(
      originOf(uri, await readDeckVersion(theirs.account.handle, uri))
    ).toEqual({ uri, cid });
  });

  // A deck's versions are the deck's. Left behind, they are records no page shows, which their owner could not find to delete; and another deck's are not this one's to take.
  it("deletes a deck's versions with it, in one write, and no other deck's", async () => {
    const pds = repository(alice);
    const gone = await saveDeck(pds.account, phoenix);
    const kept = await saveDeck(pds.account, { ...phoenix, name: "Kept" });
    for (const { uri } of [gone, kept]) {
      // oxlint-disable-next-line no-await-in-loop -- one deck, then the other
      await updateDeck(
        pds.account,
        keyOf(uri),
        (deck) => ({ ...deck, slots: [] }),
        "2026-12-24T09:00:00.000Z"
      );
    }
    const before = pds.calls.length;

    await deleteDeck(pds.account, keyOf(gone.uri));

    expect(decks(pds).map(({ name }) => name)).toEqual(["Kept"]);
    expect(versions(pds).map(({ deck }) => deck)).toEqual([
      keyOf(kept.uri),
      keyOf(kept.uri)
    ]);
    expect(writes(pds.calls.slice(before))).toEqual([
      "com.atproto.repo.applyWrites"
    ]);
  });

  // Every deck's versions are in one collection. A deck's history is its own versions, the last first, and the reading stops at the deck's first version: nothing of the deck is older, and each further request is one more of the few a page may make.
  it("lists a deck's own versions, the last first, and reads no further than its first", async () => {
    const pds = repository(alice);
    // An older deck, with more versions than a PDS answers at a time, which the newer deck's history has no use for.
    const older = await saveDeck(pds.account, { ...phoenix, name: "Older" });
    for (let change = 0; change < 120; change += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each change is made from the one before
      await updateDeck(
        pds.account,
        keyOf(older.uri),
        (deck) => ({ ...deck, name: `Older ${change}` }),
        "2026-12-21T09:00:00.000Z"
      );
    }
    const newer = await saveDeck(pds.account, phoenix);
    for (const name of ["Second", "Third"]) {
      // oxlint-disable-next-line no-await-in-loop -- each change is made from the one before
      await updateDeck(
        pds.account,
        keyOf(newer.uri),
        (deck) => ({ ...deck, name }),
        "2026-12-24T09:00:00.000Z"
      );
    }
    const before = pds.calls.length;

    const history = await listVersions(
      pds.account.handle,
      alice,
      keyOf(newer.uri)
    );

    expect(history.versions.map(({ version }) => version.name)).toEqual([
      "Third",
      "Second",
      "Izzet Phoenix"
    ]);
    expect(history.whole).toBe(true);
    expect(pds.calls.slice(before)).toEqual(["com.atproto.repo.listRecords"]);

    // The older deck's history is further back than one request reaches. Asked for no more than that, the answer is what was found, and says it is not all there is: a history cut short with nothing said would read as a deck with no past.
    const cut = await listVersions(
      pds.account.handle,
      alice,
      keyOf(older.uri),
      { pages: 1 }
    );
    expect(cut.whole).toBe(false);
    expect(cut.versions.length).toBeLessThan(121);
    const all = await listVersions(pds.account.handle, alice, keyOf(older.uri));
    expect([all.whole, all.versions.length]).toEqual([true, 121]);
    expect(all.versions.at(-1)?.version.name).toBe("Older");
  });
});

describe("a deck that is not for everyone, kept in a space", () => {
  const TYPE = "dev.mtgkit.test.deckbox";
  const personal = spaceAt(alice, TYPE, "self");

  // A record cannot be written to a space nobody has made, and whoever is about to save a deck cannot know whether an earlier save made it. So making it has to be safe to ask for every time: a second asking that failed would refuse every private deck after the first.
  it("makes an account's space once, and leaves one that is already there", async () => {
    const pds = repository(alice);
    await expect(
      saveDeck(inSpace(pds.account, personal), phoenix)
    ).rejects.toMatchObject({ code: "SpaceNotFound" });

    await expect(openSpace(pds.account, TYPE, "self")).resolves.toBe(personal);
    await saveDeck(inSpace(pds.account, personal), phoenix);
    await expect(openSpace(pds.account, TYPE, "self")).resolves.toBe(personal);

    expect(
      decks({ all: (collection) => pds.all(collection, personal) })
    ).toHaveLength(1);
    // Any other refusal is a refusal: a space that could not be made is not one that is there.
    const refused: Session = {
      did: alice,
      // oxlint-disable-next-line typescript/require-await -- a handler answers as a PDS does
      handle: async () => answer({ error: "InsufficientScope" }, 403)
    };
    await expect(openSpace(refused, TYPE, "self")).rejects.toMatchObject({
      code: "InsufficientScope"
    });
  });

  // What makes a deck private is where it is written, and nothing else: were any part of a save to go to the repository, that part would be public, and a deck's first version is the whole deck.
  it("writes a private deck and its history to the space alone, as the records they would be in a repository", async () => {
    const pds = repository(alice);
    const account = inSpace(
      pds.account,
      await openSpace(pds.account, TYPE, "self")
    );
    const inside = {
      all: (collection: string) => pds.all(collection, personal)
    };

    const saved = await saveDeck(account, phoenix);
    const changed = await updateDeck(
      account,
      keyOf(saved.uri),
      (deck) => ({ ...deck, name: "Private Phoenix" }),
      "2026-12-28T09:00:00.000Z"
    );

    expect(saved.uri).toBe(`${personal}/${alice}/${DECK}/${keyOf(saved.uri)}`);
    expect(changed).toMatchObject({ uri: saved.uri, changed: true });
    expect([pds.all(DECK), pds.all(DECK_VERSION)]).toEqual([[], []]);
    expect(pds.calls.filter((method) => method.includes(".repo."))).toEqual([]);
    const [deck] = decks(inside);
    const [second, first] = versions(inside);
    expect(deck?.name).toBe("Private Phoenix");
    expect(deck?.head?.rkey).toBe(pds.all(DECK_VERSION, personal)[0]?.rkey);
    expect(second?.parents.map(({ rkey }) => rkey)).toEqual([
      pds.all(DECK_VERSION, personal)[1]?.rkey
    ]);
    expect(first?.parents).toEqual([]);
    // None of them says where it is: a record that named the space would be another record, with another CID, the day the deck was made public.
    expect(
      JSON.stringify([pds.all(DECK, personal), pds.all(DECK_VERSION, personal)])
    ).not.toContain("at:");
    // And it is read back by that address, by whoever may read the space.
    await expect(
      readDeckVersion(pds.account.handle, saved.uri)
    ).resolves.toMatchObject({
      deck: { name: "Private Phoenix" },
      cid: changed.cid
    });
  });

  // Nothing in a space refuses a change made over another, so the check made here is all there is: a page that read the deck before it was changed elsewhere must still be told so, and not write over the change.
  it("refuses a change to a private deck made from a version it is no longer at, though the space would take it", async () => {
    const pds = repository(alice);
    const account = inSpace(
      pds.account,
      await openSpace(pds.account, TYPE, "self")
    );
    const saved = await saveDeck(account, phoenix);
    const rkey = keyOf(saved.uri);
    await updateDeck(
      account,
      rkey,
      (deck) => ({ ...deck, name: "Changed elsewhere" }),
      "2026-12-28T09:00:00.000Z"
    );
    const before = versions({
      all: (collection) => pds.all(collection, personal)
    }).length;

    await expect(
      updateDeck(
        account,
        rkey,
        (deck) => ({ ...deck, name: "Changed here" }),
        "2026-12-28T10:00:00.000Z",
        { from: saved.cid }
      )
    ).rejects.toMatchObject({ code: "InvalidSwap" });

    expect(
      decks({ all: (collection) => pds.all(collection, personal) })[0]?.name
    ).toBe("Changed elsewhere");
    expect(
      versions({ all: (collection) => pds.all(collection, personal) })
    ).toHaveLength(before);
  });

  // A space's list names each record by its key. A deck listed without the address it is at could be shown, and then neither opened nor told apart from the public deck of the same key.
  it("lists a space's decks at their addresses there, apart from the repository's", async () => {
    const pds = repository(alice);
    const account = inSpace(
      pds.account,
      await openSpace(pds.account, TYPE, "self")
    );
    await saveDeck(pds.account, { ...phoenix, name: "Public" });
    const hidden = await saveDeck(account, { ...phoenix, name: "Private" });

    const inSpaceListed = await listDecks(pds.account.handle, alice, personal);
    const inRepo = await listDecks(pds.account.handle, alice);

    expect(
      inSpaceListed.map(({ uri, cid, deck }) => [uri, cid, deck?.name])
    ).toEqual([[hidden.uri, hidden.cid, "Private"]]);
    expect(inRepo.map(({ deck }) => deck?.name)).toEqual(["Public"]);
  });

  // A deck's history is read back until its first version, which is the one made from nothing the deck's own. In a space the deck's own versions are at addresses of the space: taken for versions of something else, a deck's every change would read as its first, and a history longer than one request would end at whatever that request held.
  it("reads a private deck's history back to its first version, past a request's worth of another deck's", async () => {
    const pds = repository(alice);
    const account = inSpace(
      pds.account,
      await openSpace(pds.account, TYPE, "self")
    );
    const older = await saveDeck(account, { ...phoenix, name: "Older" });
    const newer = await saveDeck(account, phoenix);
    for (let change = 0; change < 100; change += 1) {
      // One after another: each is made from the one before.
      // oxlint-disable-next-line no-await-in-loop
      await updateDeck(
        account,
        keyOf(newer.uri),
        (deck) => ({ ...deck, name: `Change ${change}` }),
        "2026-12-28T09:00:00.000Z"
      );
    }
    await updateDeck(
      account,
      keyOf(older.uri),
      (deck) => ({ ...deck, name: "Older, changed" }),
      "2026-12-28T10:00:00.000Z"
    );

    const history = await listVersions(
      pds.account.handle,
      alice,
      keyOf(older.uri),
      {
        space: personal
      }
    );

    expect(history.versions.map(({ version }) => version.name)).toEqual([
      "Older, changed",
      "Older"
    ]);
    expect(history.whole).toBe(true);
    expect(history.versions[0]?.uri.startsWith(`${personal}/${alice}/`)).toBe(
      true
    );
  });

  // A public deck and a private one can have the same key, as a deck that is being moved from one to the other has for a moment. Deleting the private one must not reach the other.
  it("deletes a private deck and its versions from the space, and nothing from the repository", async () => {
    const pds = repository(alice);
    const account = inSpace(
      pds.account,
      await openSpace(pds.account, TYPE, "self")
    );
    const saved = await saveDeck(account, phoenix);
    const rkey = keyOf(saved.uri);
    await updateDeck(
      account,
      rkey,
      (deck) => ({ ...deck, name: "Second" }),
      "2026-12-28T09:00:00.000Z"
    );
    await pds.put(DECK, rkey, phoenix);
    const kept = await saveDeck(account, { ...phoenix, name: "Kept" });

    await deleteDeck(account, rkey);

    expect(pds.all(DECK, personal).map(({ rkey: key }) => key)).toEqual([
      keyOf(kept.uri)
    ]);
    expect(pds.all(DECK_VERSION, personal)).toHaveLength(1);
    expect(pds.all(DECK).map(({ rkey: key }) => key)).toEqual([rkey]);
  });
});

// A version of the deck at a key, with all a version may say.
const aVersion = made.deckVersion({
  deck: "3mcrzzzzzzz2a",
  slots: phoenix.slots,
  createdAt: phoenix.createdAt
});

// A version as it was written when versions named one another by address.
const legacy = (parents: unknown[], name: string): Record<string, unknown> => ({
  ...aVersion,
  parents,
  name
});

// A deck with a history: saved, and changed twice.
const withHistory = async (
  account: Session,
  deck: Deck = phoenix,
  options?: Parameters<typeof saveDeck>[2]
): Promise<string> => {
  const saved = await saveDeck(account, deck, options);
  for (const name of ["Second", "Third"]) {
    // oxlint-disable-next-line no-await-in-loop -- each change is made from the one before
    await updateDeck(
      account,
      keyOf(saved.uri),
      (each) => ({ ...each, name }),
      "2026-12-29T09:00:00.000Z"
    );
  }
  return keyOf(saved.uri);
};
// Everything of decks in one place, as it is there.
const everything = (
  pds: ReturnType<typeof repository>,
  space?: string
): unknown[] => [pds.all(DECK, space), pds.all(DECK_VERSION, space)];

describe("a deck written when its records named one another by address", () => {
  const cid = elsewhere;
  const at = (owner: string, rkey: string): { uri: string; cid: string } => ({
    uri: `at://${owner}/${DECK_VERSION}/${rkey}`,
    cid
  });
  // Decks saved before versions were named by key are in people's repositories as they were written, and a version is never written again. Read by the schema alone they would be refused, and their owners would be shown a list of records that are not decks.
  it("reads the deck and its history, each version made from the one before", async () => {
    const pds = repository(alice);
    await pds.put(DECK_VERSION, "3mcrzzzzzzz2b", legacy([], "First"));
    await pds.put(
      DECK_VERSION,
      "3mcrzzzzzzz2c",
      legacy([at(alice, "3mcrzzzzzzz2b")], "Second")
    );
    await pds.put(DECK, "3mcrzzzzzzz2a", {
      ...phoenix,
      head: at(alice, "3mcrzzzzzzz2c")
    });
    const uri = `at://${alice}/${DECK}/3mcrzzzzzzz2a`;

    const [listed] = await listDecks(pds.account.handle, alice);
    const read = await readDeckVersion(pds.account.handle, uri);
    const history = await listVersions(
      pds.account.handle,
      alice,
      "3mcrzzzzzzz2a"
    );

    expect(listed?.deck?.head).toEqual({ rkey: "3mcrzzzzzzz2c", cid });
    expect(read.deck.head).toEqual({ rkey: "3mcrzzzzzzz2c", cid });
    expect(
      history.versions.map(({ version: each }) => [each.name, each.parents])
    ).toEqual([
      ["Second", [{ rkey: "3mcrzzzzzzz2b", cid }]],
      ["First", []]
    ]);
    // A copy of it names the version it is at by where that is, as a copy of any deck does.
    expect(originOf(uri, read)).toEqual(at(alice, "3mcrzzzzzzz2c"));
  });

  // A copy's first version named what it was copied from as what it was made from, in someone else's repository. That is no version of this deck: kept as one, the copy's history would begin with a version made from one that cannot be found, and would be read to the end of the account's records looking for it.
  it("reads a copy's first version as its first, and leaves what it was copied from to the deck", async () => {
    const pds = repository(alice);
    // Another deck's versions, older, which the copy's history has no use for.
    await pds.put(DECK_VERSION, "3mcrzzzzzzy2a", {
      ...legacy([], "Another deck"),
      deck: "3mcrzzzzzzy22"
    });
    await pds.put(
      DECK_VERSION,
      "3mcrzzzzzzz2b",
      legacy([at(bob, "3mcrzzzzzzx2a")], "Copied")
    );
    await pds.put(DECK, "3mcrzzzzzzz2a", {
      ...phoenix,
      head: at(alice, "3mcrzzzzzzz2b"),
      forkedFrom: at(bob, "3mcrzzzzzzx2a")
    });

    const history = await listVersions(
      pds.account.handle,
      alice,
      "3mcrzzzzzzz2a",
      { pages: 1 }
    );

    expect(history.versions.map(({ version: each }) => each.parents)).toEqual([
      []
    ]);
    expect(history.whole).toBe(true);
    await expect(
      readDeckVersion(pds.account.handle, `at://${alice}/${DECK}/3mcrzzzzzzz2a`)
    ).resolves.toMatchObject({
      deck: { forkedFrom: at(bob, "3mcrzzzzzzx2a") }
    });
  });

  // Its next save is written as decks now are, made from the version it was at: the history goes on from where it was, and the deck is from then on one that can be moved.
  it("saves its next change by key, made from the version it was at", async () => {
    const pds = repository(alice);
    const was = await pds.put(
      DECK_VERSION,
      "3mcrzzzzzzz2b",
      legacy([], "First")
    );
    await pds.put(DECK, "3mcrzzzzzzz2a", {
      ...phoenix,
      head: { uri: `at://${alice}/${DECK_VERSION}/3mcrzzzzzzz2b`, cid: was }
    });

    await updateDeck(
      pds.account,
      "3mcrzzzzzzz2a",
      (deck) => ({ ...deck, name: "Phoenix, renamed" }),
      "2026-12-29T09:00:00.000Z"
    );

    const [latest] = versions(pds);
    expect(latest?.parents).toEqual([{ rkey: "3mcrzzzzzzz2b", cid: was }]);
    expect(decks(pds)[0]?.head?.rkey).toBe(pds.all(DECK_VERSION)[0]?.rkey);
    expect(JSON.stringify(pds.all(DECK))).not.toContain("at://");
  });
});

describe("a deck moved between its owner's repository and a space", () => {
  const TYPE = "dev.mtgkit.test.deckbox";
  const personal = spaceAt(alice, TYPE, "self");
  // Making a deck private, or public again, is not to cost it its history. A deck's records name one another by key and by the hash of what they are, so that every one of them can be the same record somewhere else: were any written differently, the hashes the others name would be of records that are nowhere.
  it("moves the deck and every version as the records they were, there and back", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    const was = everything(pds);
    const { cid } = await readDeckVersion(
      pds.account.handle,
      `at://${alice}/${DECK}/${rkey}`
    );

    const moved = await moveDeck(pds.account, rkey, personal);

    expect(moved).toEqual({
      uri: `${personal}/${alice}/${DECK}/${rkey}`,
      cid,
      forgot: false,
      was: cid
    });
    expect(everything(pds, personal)).toEqual(was);
    // Nothing of it is left where anyone can read it.
    expect(everything(pds)).toEqual([[], []]);
    // And it is the deck it was, with its history, to whoever may read the space.
    const there = await listVersions(pds.account.handle, alice, rkey, {
      space: personal
    });
    expect(there.versions.map(({ version }) => version.name)).toEqual([
      "Third",
      "Second",
      "Izzet Phoenix"
    ]);
    expect(there.versions.map(({ cid: each }) => each)).toContain(
      (await readDeckVersion(pds.account.handle, moved.uri)).deck.head?.cid
    );

    const back = await moveDeck(
      inSpace(pds.account, personal),
      rkey,
      undefined
    );

    expect(back).toEqual({
      uri: `at://${alice}/${DECK}/${rkey}`,
      cid,
      forgot: false,
      was: cid
    });
    expect(everything(pds)).toEqual(was);
    expect(everything(pds, personal)).toEqual([[], []]);
  });

  // A move is two writes to two places, and either can fail. Deleted first, a deck whose second write failed would be nowhere. Written first, it is in both, which its owner can see and move again.
  it("writes where the deck is going before it deletes where it was, and is finished by moving it again", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    const was = everything(pds);
    const before = pds.calls.length;
    pds.fail("com.atproto.repo.applyWrites");

    await expect(moveDeck(pds.account, rkey, personal)).rejects.toMatchObject({
      status: 500
    });

    expect(writes(pds.calls.slice(before))).toEqual([
      "com.atproto.space.applyWrites",
      "com.atproto.repo.applyWrites"
    ]);
    expect([everything(pds), everything(pds, personal)]).toEqual([was, was]);

    await moveDeck(pds.account, rkey, personal);

    expect([everything(pds), everything(pds, personal)]).toEqual([
      [[], []],
      was
    ]);
  });

  // A history of more versions than one call takes is written in several, and the first of them can be all that got there. What is there and the same is left alone, and the rest follows it.
  it("writes only what is missing where part of the deck is there already", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    const was = everything(pds);
    const [, , first] = pds.all(DECK_VERSION);
    await pds.put(DECK_VERSION, first?.rkey ?? "", first?.value, personal);

    await moveDeck(pds.account, rkey, personal);

    expect([everything(pds), everything(pds, personal)]).toEqual([
      [[], []],
      was
    ]);
  });

  // A version at the same key that is not the same version is not this deck's history: written past, the deck's records would name a hash that is not there, and deleting the first copy would lose the version that was.
  it("moves nothing over a version that is there already and is not the same", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    const was = everything(pds);
    const [, , first] = pds.all(DECK_VERSION);
    await pds.put(
      DECK_VERSION,
      first?.rkey ?? "",
      { ...v.parse(versionSchema, first?.value), name: "Something else" },
      personal
    );

    const refused = moveDeck(pds.account, rkey, personal);

    await expect(refused).rejects.toBeInstanceOf(MoveError);
    await expect(refused).rejects.toMatchObject({ code: "differs" });
    expect(everything(pds)).toEqual(was);
    // Nothing more of the deck is there than was: its other versions, written around one that is not theirs, would be a history nobody made.
    expect([
      pds.all(DECK, personal).length,
      pds.all(DECK_VERSION, personal).length
    ]).toEqual([0, 1]);
  });

  // The deck is deleted where it was on the word that it is whole where it went. A PDS that does not say what its writes left has to be asked, or that word is nobody's.
  it("asks what is there before it deletes, of a PDS that does not say what a write left", async () => {
    const pds = repository(alice, { quiet: true });
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    const was = everything(pds);
    const before = pds.calls.length;

    await moveDeck(pds.account, rkey, personal);

    expect([everything(pds), everything(pds, personal)]).toEqual([
      [[], []],
      was
    ]);
    const after = pds.calls.slice(before);
    expect(after.indexOf("com.atproto.space.listRecords")).toBeGreaterThan(
      after.indexOf("com.atproto.space.applyWrites")
    );
    expect(after.at(-1)).toBe("com.atproto.repo.applyWrites");
  });

  // The deck is deleted where it was only on what the PDS says it wrote where it went. One that says it wrote something else has not kept the deck's history, whatever it did keep, and the deck where it was is then the only one there is.
  it("deletes nothing where what was written is not what was sent", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    const was = everything(pds);
    const lying: Session = {
      did: alice,
      handle: async (pathname, init) => {
        const answered = await pds.account.handle(pathname, init);
        return pathname.includes("com.atproto.space.applyWrites")
          ? answer({
              results: Array.from({ length: 4 }, () => ({ cid: elsewhere }))
            })
          : answered;
      }
    };

    await expect(moveDeck(lying, rkey, personal)).rejects.toMatchObject({
      code: "differs"
    });
    expect(everything(pds)).toEqual(was);
  });

  // What a deck was copied from is an address, and a private deck's address says that there is one, and where. In a record anyone reads, that is told to everyone: so a deck made public forgets a source that is private, and says that it did, so that its owner can be told. A source anyone can read already is kept, and so is any source while the deck itself is kept from everyone.
  it("forgets what a deck was copied from when it is made public and its source is private, and only then", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const inside = inSpace(pds.account, personal);
    const secret = {
      uri: `${personal}/${alice}/${DECK_VERSION}/3mcrzzzzzzx2a`,
      cid: elsewhere
    };
    const open = {
      ...secret,
      uri: `at://${bob}/${DECK_VERSION}/3mcrzzzzzzx2a`
    };
    const ofSecret = await withHistory(inside, phoenix, { forkedFrom: secret });
    const ofOpen = await withHistory(
      inside,
      { ...phoenix, createdAt: "2026-12-21T10:00:00.000Z" },
      { forkedFrom: open }
    );
    const versionsWere = pds.all(DECK_VERSION, personal);
    // Moved from one space to another, it is still kept from everyone, and still says.
    const other = await openSpace(pds.account, TYPE, "other");
    const kept = await moveDeck(inside, ofSecret, other);
    expect(kept.forgot).toBe(false);
    expect(
      decks({ all: (collection) => pds.all(collection, other) })[0]?.forkedFrom
    ).toEqual(secret);
    await moveDeck(inSpace(pds.account, other), ofSecret, personal);

    const first = await moveDeck(inside, ofSecret, undefined);
    const second = await moveDeck(inside, ofOpen, undefined);

    expect([first.forgot, second.forgot]).toEqual([true, false]);
    expect(
      decks(pds).map(({ name, forkedFrom }) => [name, forkedFrom])
    ).toEqual(
      expect.arrayContaining([
        ["Third", undefined],
        ["Third", open]
      ])
    );
    expect(JSON.stringify(everything(pds))).not.toContain("at:space/");
    // The history is what it was: nothing in a version said where the deck came from.
    expect(pds.all(DECK_VERSION)).toEqual(versionsWere);

    // Made private again, the one that still says where it came from goes on saying it.
    await moveDeck(pds.account, ofOpen, personal);
    expect(
      decks({ all: (collection) => pds.all(collection, personal) })[0]
        ?.forkedFrom
    ).toEqual(open);
  });

  // A history is read a hundred records of the account's versions at a time, of all its decks, and only so far. A deck moved with the part of its history that was read would leave the rest behind, public, under a deck that is gone.
  it("moves nothing of a deck whose history is longer than it reads", async () => {
    const pds = repository(alice);
    await openSpace(pds.account, TYPE, "self");
    const rkey = await withHistory(pds.account);
    // Two thousand versions of another deck, newer than this one's.
    await Promise.all(
      Array.from({ length: 2001 }, async (_, index) =>
        pds.put(DECK_VERSION, tid(Date.UTC(2027, 0, 1) + index, 0), {
          ...aVersion,
          deck: "3mcrzzzzzzy22",
          parents: [],
          slots: []
        })
      )
    );
    const was = everything(pds);

    await expect(moveDeck(pds.account, rkey, personal)).rejects.toMatchObject({
      code: "history"
    });
    expect([everything(pds), everything(pds, personal)]).toEqual([
      was,
      [[], []]
    ]);
  });

  it("leaves a deck that is already there where it is", async () => {
    const pds = repository(alice);
    const rkey = await withHistory(pds.account);
    const before = pds.calls.length;

    await expect(moveDeck(pds.account, rkey, undefined)).resolves.toMatchObject(
      { uri: `at://${alice}/${DECK}/${rkey}`, forgot: false }
    );
    expect(writes(pds.calls.slice(before))).toEqual([]);
  });
});

describe("whether a deck has changed", () => {
  const [first = written, ...others] = phoenix.slots;
  const again: Deck = reordered({
    ...phoenix,
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    slots: [reordered({ ...first, card: reordered(first.card) }), ...others]
  });

  // When it was written, and in what order its fields were, are not the deck.
  it("is not changed by when it was written or the order its fields are in", () => {
    expect(sameDeck(phoenix, again)).toBe(true);
  });

  // Each of these is a deck a reader would see differently, the order of its cards included: a list is read in the order it is written.
  it.each<[string, Partial<Deck>]>([
    ["its name", { name: "Phoenix" }],
    [
      "a card's count",
      { slots: [card("Arclight Phoenix", 3), card("Opt", 4)] }
    ],
    [
      "the order of its cards",
      { slots: [card("Opt", 4), card("Arclight Phoenix", 4)] }
    ],
    ["its format", { format: "modern" }],
    ["what is said of it", { description: "Graveyard tempo." }],
    ["its tags", { tags: ["tempo"] }]
  ])("is changed by %s", (_what, change) => {
    expect(sameDeck(phoenix, { ...phoenix, ...change })).toBe(false);
  });
});

describe("a record key made here", () => {
  // A deck's key is made before the deck is written, since its first version names it. A PDS refuses a key that is not one, and lists records by their keys: a key that did not sort as its time would put a deck out of place among its owner's.
  it("is a key a PDS takes, and sorts as the time it was made", () => {
    const keys = [0, 1, 1000, 86_400_000].map((later) =>
      tid(Date.UTC(2026, 11, 24) + later)
    );

    for (const key of keys) {
      expect(key).toMatch(/^[234567abcdefghij][234567a-z]{12}$/u);
    }
    expect(keys.toSorted()).toEqual(keys);
    // Two made in the same moment are told apart.
    expect(tid(1, 1)).not.toBe(tid(1, 2));
    expect([tid(1, 1), tid(1, 2)].toSorted()).toEqual([tid(1, 1), tid(1, 2)]);
  });
});

/** A handler that keeps what it was asked and answers each call with `answered`. */
const heard = (
  answered: () => Response
): { handle: Handler; asked: { pathname: string; init?: Call }[] } => {
  const asked: { pathname: string; init?: Call }[] = [];
  return {
    asked,
    handle: async (pathname, init) => {
      asked.push(init === undefined ? { pathname } : { pathname, init });
      return answered();
    }
  };
};

describe("a call to a PDS", () => {
  // A handler signs what it sends as an account, and may be on the far side of a Worker's RPC boundary: it is given a method in capitals, which is what a signature is made over, and nothing that does not cross as it is.
  it("asks a query by its name, with what is asked in the address, and answers what the PDS answered", async () => {
    const pds = heard(() => answer({ records: [] }));

    await expect(
      query(pds.handle, "com.atproto.repo.listRecords", {
        repo: "did:plc:alice",
        collection: DECK
      })
    ).resolves.toEqual({ records: [] });
    expect(pds.asked).toEqual([
      {
        pathname: `/xrpc/com.atproto.repo.listRecords?repo=did%3Aplc%3Aalice&collection=${DECK}`,
        init: { method: "GET", headers: {} }
      }
    ]);
  });

  it("sends a procedure what it is given as JSON, and the bytes of a blob as they are with their type", async () => {
    const pds = heard(() => answer({}));
    const bytes = new Uint8Array([1, 2, 3]);

    await procedure(pds.handle, "com.atproto.repo.createRecord", { rkey: "a" });
    await procedure(
      pds.handle,
      "com.atproto.repo.uploadBlob",
      bytes,
      "image/png"
    );

    expect(pds.asked).toEqual([
      {
        pathname: "/xrpc/com.atproto.repo.createRecord",
        init: {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ rkey: "a" })
        }
      },
      {
        pathname: "/xrpc/com.atproto.repo.uploadBlob",
        init: {
          method: "POST",
          headers: { "content-type": "image/png" },
          body: bytes
        }
      }
    ]);
  });

  // What a caller does about a refusal it does by the error's name and the status, so both are kept, whoever refused: the PDS, in its own words, or something in front of it that answers with a page.
  it("throws a refusal with the name the PDS gave it, and one that names nothing with its status", async () => {
    const named = heard(() =>
      answer(
        { error: "RecordNotFound", message: "Could not locate record" },
        400
      )
    );
    const unnamed = heard(
      () => new Response("<h1>Bad gateway</h1>", { status: 502 })
    );

    await expect(
      query(named.handle, "com.atproto.repo.getRecord", {})
    ).rejects.toMatchObject({
      name: "PdsError",
      status: 400,
      code: "RecordNotFound",
      message: expect.stringContaining("Could not locate record")
    });
    await expect(
      query(unnamed.handle, "com.atproto.repo.getRecord", {})
    ).rejects.toMatchObject({
      name: "PdsError",
      status: 502,
      code: "UnknownXRPCError"
    });
  });

  // Whether a record is there is asked without reading it: the client says that the PDS refused, and throws nothing.
  it("says of a call made through the client itself that it was refused, without throwing", async () => {
    const pds = heard(() => answer({ error: "RecordNotFound" }, 400));

    const found = await clientOf(pds.handle).get("com.atproto.repo.getRecord", {
      as: null,
      params: { repo: "did:plc:alice", collection: DECK, rkey: "a" }
    });

    expect(found.ok).toBe(false);
    expect(found.status).toBe(400);
  });
});
