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
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  deleteDeck,
  inSpace,
  listDecks,
  listVersions,
  openSpace,
  originOf,
  PdsError,
  readDeckVersion,
  sameDeck,
  saveDeck,
  spaceAt,
  tid,
  updateDeck,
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
        rkey: v.string()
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
  did: string
): {
  account: Session;
  calls: string[];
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
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.repo.applyWrites": async ({ writes = [] }) => {
      for (const { collection, rkey } of writes) {
        records.delete(`${collection}/${rkey}`);
      }
      return answer({});
    },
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
    // oxlint-disable-next-line typescript/require-await -- a method answers as the others do
    "com.atproto.space.applyWrites": async ({ space = "", writes = [] }) => {
      const held = spaces.get(space);
      if (!held) {
        return noSpace(space);
      }
      if (
        writes.some(
          ({ $type }) => $type !== "com.atproto.space.applyWrites#delete"
        )
      ) {
        return answer({ error: "InvalidRequest" }, 400);
      }
      for (const { collection, rkey } of writes) {
        held.delete(`${collection}/${rkey}`);
      }
      return answer({});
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

const card = (name: string, quantity: number): Deck["slots"][number] => ({
  section: "mainboard",
  quantity,
  card: { $type: "dev.mtgkit.test.defs#cardRef", name }
});

const phoenix: Deck = {
  $type: DECK,
  name: "Izzet Phoenix",
  slots: [card("Arclight Phoenix", 4), card("Opt", 4)],
  createdAt: "2026-12-20T10:00:00.000Z"
};

const alice = "did:plc:ewvi7nxzyoun6zhxrhs64oiz";
const bob = "did:plc:z72i7hdynmk6r22z27h6tvur";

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
      uri: `at://${alice}/${DECK_VERSION}/${rkey}`,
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
        slots: deck.slots.map(({ quantity, section, card: named }) => ({
          card: named,
          quantity,
          section
        }))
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
    expect(deck?.head?.uri).toBe(
      `at://${alice}/${DECK_VERSION}/${pds.all(DECK_VERSION)[0]?.rkey}`
    );
    expect(deck?.head).not.toEqual(was?.head);
  });

  // A copy made by a tool that keeps no versions still says what it was copied from. Its first version, made here, is made from that: made from nothing, the lineage the deck's own record states would stop at the deck.
  it("makes the first version of a copy with no history from what the copy says it was copied from", async () => {
    const pds = repository(alice);
    const forkedFrom = {
      uri: `at://did:plc:z72i7hdynmk6r22z27h6tvur/${DECK}/3mcrzzzzzzz2b`,
      cid: "bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a"
    };
    await pds.put(DECK, "3mcrzzzzzzz2a", { ...phoenix, forkedFrom });

    await updateDeck(
      pds.account,
      "3mcrzzzzzzz2a",
      (deck) => ({ ...deck, name: "Phoenix, renamed" }),
      "2026-12-24T09:00:00.000Z"
    );

    const [, first] = versions(pds);
    expect(first?.parents).toEqual([forkedFrom]);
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
    expect(latest?.parents.map(({ uri }) => keyOf(uri))).toEqual([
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
  it("makes a copy's first version from the version copied, in another repository, and has the copy say so", async () => {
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

    expect(origin).toEqual(decks(theirs)[0]?.head);
    expect(keyOf(origin.uri)).toBe(theirs.all(DECK_VERSION)[0]?.rkey);
    expect(decks(mine)[0]?.forkedFrom).toEqual(origin);
    expect(versions(mine)[0]?.parents).toEqual([origin]);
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
  it("writes a private deck and its history to the space alone, each naming the other where it is", async () => {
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
    expect(deck?.head?.uri).toMatch(
      new RegExp(`^${personal}/${alice}/${DECK_VERSION}/`, "u")
    );
    expect(second?.parents.map(({ uri }) => uri)).toEqual([
      `${personal}/${alice}/${DECK_VERSION}/${pds.all(DECK_VERSION, personal)[1]?.rkey}`
    ]);
    expect(first?.parents).toEqual([]);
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

describe("whether a deck has changed", () => {
  const again: Deck = {
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    slots: [
      {
        quantity: 4,
        card: {
          name: "Arclight Phoenix",
          $type: "dev.mtgkit.test.defs#cardRef"
        },
        section: "mainboard"
      },
      card("Opt", 4)
    ],
    name: "Izzet Phoenix",
    $type: DECK
  };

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
