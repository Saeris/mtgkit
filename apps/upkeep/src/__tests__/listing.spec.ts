import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AT_ONCE,
  dueOf,
  EVERY,
  readOf,
  inParts,
  refreshed,
  shownOf,
  stale,
  type Kept,
  type Listed,
  type Sources
} from "../listing.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");

// A deck record, as an account's server lists it: `cards` of one card in the main deck, and one beside it that the count is not of.
const record = (
  rkey: string,
  {
    cid = `cid-${rkey}`,
    name = `Deck ${rkey}`,
    cards = 60,
    savedAt = "2026-12-20T00:00:00Z"
  }: { cid?: string; name?: string; cards?: number; savedAt?: string } = {}
): { rkey: string; cid: string; value: unknown } => ({
  rkey,
  cid,
  value: {
    $type: "dev.mtgkit.test.deck",
    name,
    slots: [
      ...(cards > 0
        ? [
            {
              card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Island" },
              quantity: cards,
              section: "mainboard"
            }
          ]
        : []),
      {
        card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Negate" },
        quantity: 3,
        section: "sideboard"
      }
    ],
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: savedAt
  }
});

// A deck as it is kept, legal in `format` unless it is said to be legal in none.
const listed = (
  did: string,
  rkey: string,
  at: number,
  format: string | false = "Pioneer"
): Listed => ({
  did,
  rkey,
  cid: `cid-${rkey}`,
  name: `Deck ${rkey}`,
  cards: 60,
  at,
  colours: [],
  ...(format === false
    ? { formats: [] }
    : { format, formats: [format.toLowerCase()] }),
  plays: ["Island", "Negate"]
});

// The network, with the accounts a relay names and each account's records. An account with no entry cannot be asked.
const network = (
  accounts: Record<string, Awaited<ReturnType<Sources["records"]>> | undefined>,
  relay: Sources["accounts"] = async () => ({ dids: Object.keys(accounts) })
): Sources & { looked: () => number; asked: () => string[] } => {
  let looked = 0;
  const asked: string[] = [];
  return {
    accounts: relay,
    records: async (did) => {
      asked.push(did);
      const found = accounts[did];
      if (found === undefined) {
        throw new Error(`${did} does not answer`);
      }
      return found;
    },
    look: async () => {
      looked += 1;
      return {
        colours: ["U"],
        format: "Pioneer",
        formats: ["pioneer"],
        plays: ["Island", "Negate"]
      };
    },
    looked: () => looked,
    asked: () => asked
  };
};

describe("which accounts are read", () => {
  it("reads an account never read before any that has been, then the one read longest ago", () => {
    // A request may ask only so much of the network, so the list is read a few accounts at a time: the ones nothing is known of first, and nobody's decks left stale for another's to be read twice.
    expect(
      dueOf(
        [
          { did: "did:plc:recent", read: 300 },
          { did: "did:plc:old", read: 100 },
          { did: "did:plc:new", read: 0 },
          { did: "did:plc:older", read: 50 }
        ],
        3
      )
    ).toEqual(["did:plc:new", "did:plc:older", "did:plc:old"]);
  });
});

describe("when the list is read again", () => {
  it("is shown as it was for ten minutes, and then read again behind a visit", () => {
    // Every reading asks other people's servers, up to 41 requests of them: one for each visit would be as many readings as the front page has visitors.
    expect(stale(NOW, NOW + EVERY, false)).toBe(false);
    expect(stale(NOW, NOW + EVERY + 1, false)).toBe(true);
  });

  it("is read again at the next visit while accounts the relay named are still unread", () => {
    // A reading reaches eight accounts. Waiting ten minutes between readings, a list that has just heard of a hundred accounts would be two hours in the making.
    expect(stale(NOW, NOW + 1, true)).toBe(true);
  });
});

describe("the list", () => {
  it("is of everyone's decks together, the last saved first", () => {
    const kept: Kept[] = [
      {
        did: "did:plc:a",
        read: NOW,
        decks: [listed("did:plc:a", "a1", 10), listed("did:plc:a", "a2", 40)]
      },
      { did: "did:plc:b", read: NOW, decks: [listed("did:plc:b", "b1", 30)] }
    ];
    expect(shownOf(kept).map(({ rkey }) => rkey)).toEqual(["a2", "b1", "a1"]);
  });

  it("is of the decks that are legal in a format, and of no other", () => {
    // A deck record is whatever its owner saved, and a handful of cards saved to try the app out is one: on 26 December 2026 such a deck was in the list beside the real ones. A list for anyone to browse is of decks that can be played. One the card index could not answer for is not known to be, so it waits too.
    const kept: Kept[] = [
      {
        did: "did:plc:a",
        read: NOW,
        decks: [
          listed("did:plc:a", "handful", 40, false),
          listed("did:plc:a", "playable", 30),
          { ...listed("did:plc:a", "unknown", 20, false), unseen: true }
        ]
      }
    ];
    expect(shownOf(kept).map(({ rkey }) => rkey)).toEqual(["playable"]);
  });

  it("is kept in parts no larger than one value may be, in its order, with nothing left out", () => {
    // The whole list is kept, to be had again in a few reads by an object that has just woken, and a value a Durable Object keeps has a size it may not pass: a list of a few thousand decks is past it. Cut by count, a part of decks with long lists of cards would be too large, so it is cut by what the decks come to.
    const decks = Array.from({ length: 7 }, (_, at) =>
      listed("did:plc:a", `deck-${at}`, 100 - at)
    );
    const [first] = decks;
    const size = JSON.stringify(first).length;
    const parts = inParts(decks, size * 3);
    expect(parts.map((part) => part.length)).toEqual([3, 3, 1]);
    expect(parts.flat()).toEqual(decks);
    for (const part of parts) {
      expect(JSON.stringify(part).length).toBeLessThanOrEqual(size * 3 + 8);
    }
    // A deck larger than a part by itself is still kept, alone: left out, it would be a deck that is in nobody's list for being long.
    expect(inParts(decks, 1).map((part) => part.length)).toEqual([
      1, 1, 1, 1, 1, 1, 1
    ]);
    expect(inParts([], size)).toEqual([]);
  });
});

describe("an account's decks", () => {
  it("lists a deck by its name, the size of its main deck, whose it is and how it looks", async () => {
    const sources = network({
      "did:plc:a": { handle: "alice.test", records: [record("one")] }
    });
    await expect(readOf("did:plc:a", undefined, NOW, sources)).resolves.toEqual(
      {
        did: "did:plc:a",
        read: NOW,
        decks: [
          {
            did: "did:plc:a",
            handle: "alice.test",
            rkey: "one",
            cid: "cid-one",
            name: "Deck one",
            // The sideboard's three are not the deck's size.
            cards: 60,
            at: Date.parse("2026-12-20T00:00:00Z"),
            colours: ["U"],
            format: "Pioneer",
            // Every format it is legal in, and the cards it plays, which a search of the list is asked of (src/browse.ts).
            formats: ["pioneer"],
            plays: ["Island", "Negate"]
          }
        ]
      }
    );
  });

  it("looks up again a deck that was kept before its cards were, though it has not changed", async () => {
    // A deck read before the list could be searched was kept without the cards it plays or the formats it is legal in. It has not changed, so nothing would ever look it up again, and it would be a deck that no search by a card and no format finds, for as long as its owner leaves it alone.
    const sources = network({ "did:plc:a": { records: [record("one")] } });
    const { plays: _, formats: __, ...old } = listed("did:plc:a", "one", 5);
    const after = await readOf(
      "did:plc:a",
      { did: "did:plc:a", read: NOW - 1000, decks: [old] },
      NOW,
      sources
    );
    expect(sources.looked()).toBe(1);
    expect(after.decks[0]).toMatchObject({
      formats: ["pioneer"],
      plays: ["Island", "Negate"],
      // It keeps its place in the list: it has not been saved again.
      at: 5
    });
  });

  it("leaves out a deck with no cards, and a record that is no deck", async () => {
    // A deck is saved the moment it is started, with no cards, and another tool may write anything under the same collection: neither is something to show a visitor, and neither has cards to look up.
    const sources = network({
      "did:plc:a": {
        records: [
          record("empty", { cards: 0 }),
          { rkey: "other", cid: "cid-other", value: { $type: "something" } },
          record("real")
        ]
      }
    });
    const { decks } = await readOf("did:plc:a", undefined, NOW, sources);
    expect(decks.map(({ rkey }) => rkey)).toEqual(["real"]);
    expect(sources.looked()).toBe(1);
  });

  it("takes a deck that says it was saved on a day still to come as saved now", async () => {
    // The date is the record's own word, which whoever wrote it may set to anything: taken as it is, a deck dated next year would be first in everyone's list until then.
    const sources = network({
      "did:plc:a": {
        records: [record("soon", { savedAt: "2027-12-25T00:00:00Z" })]
      }
    });
    const { decks } = await readOf("did:plc:a", undefined, NOW, sources);
    expect(decks[0]?.at).toBe(NOW);
  });

  it("looks nothing up for a deck that has not changed since it was read, and says whose it is as they are now called", async () => {
    // Looking a deck's cards up reads the card index, which is budgeted (src/budgets.ts): the list is read again every few minutes, and nearly every deck in it is as it was.
    const first = network({
      "did:plc:a": { handle: "alice.test", records: [record("one")] }
    });
    const before = await readOf("did:plc:a", undefined, NOW, first);
    const again = network({
      "did:plc:a": {
        handle: "alice.example",
        records: [record("one"), record("two")]
      }
    });
    const after = await readOf("did:plc:a", before, NOW + 1000, again);
    // Only the new one.
    expect(again.looked()).toBe(1);
    expect(after.decks.map(({ rkey, handle }) => [rkey, handle])).toEqual([
      ["one", "alice.example"],
      ["two", "alice.example"]
    ]);
    // An account that has lost its handle is not still called by it.
    const nameless = await readOf(
      "did:plc:a",
      after,
      NOW + 2000,
      network({ "did:plc:a": { records: [record("one")] } })
    );
    expect(nameless.decks).toHaveLength(1);
    expect(nameless.decks[0]).not.toHaveProperty("handle");
  });

  it("keeps a deck that is legal nowhere without showing it, and does not look it up again until it changes", async () => {
    // Left out of what is kept, it would be looked up at every reading, and a lookup reads the card index, which is budgeted (src/budgets.ts): the decks nobody is shown would be the ones that cost the most.
    const records = { records: [record("handful", { cards: 4 })] };
    const sources: Sources & { looked: () => number } = {
      ...network({ "did:plc:a": records }),
      look: async () => ({ colours: ["U"], formats: [], plays: ["Island"] })
    };
    const nowhere = network({ "did:plc:a": records });
    const before = await readOf("did:plc:a", undefined, NOW, sources);
    expect(before.decks.map(({ rkey }) => rkey)).toEqual(["handful"]);
    expect(shownOf([before])).toEqual([]);
    const after = await readOf("did:plc:a", before, NOW + 1000, nowhere);
    expect(nowhere.looked()).toBe(0);
    expect(shownOf([after])).toEqual([]);
    // Saved again with the cards a format asks for, it is looked up, and shown.
    const grown = network({
      "did:plc:a": { records: [record("handful", { cid: "cid-grown" })] }
    });
    const later = await readOf("did:plc:a", after, NOW + 2000, grown);
    expect(grown.looked()).toBe(1);
    expect(shownOf([later]).map(({ rkey }) => rkey)).toEqual(["handful"]);
  });

  it("does not show a deck whose cards cannot be looked up, and looks it up again the next time", async () => {
    // The card index is somewhere else, and may not answer (src/cards.ts). A deck read while it does not cannot be said to be legal anywhere, so it is not shown; kept as it was read until it was next saved, it would be out of the list for good.
    const dated = {
      records: [record("one", { savedAt: "2027-12-25T00:00:00Z" })]
    };
    const without: Sources = {
      ...network({ "did:plc:a": dated }),
      look: async () => {
        throw new Error("the card index cannot answer");
      }
    };
    const before = await readOf("did:plc:a", undefined, NOW, without);
    expect(before.decks).toEqual([
      {
        did: "did:plc:a",
        rkey: "one",
        cid: "cid-one",
        name: "Deck one",
        cards: 60,
        at: NOW,
        colours: [],
        unseen: true
      }
    ]);
    expect(shownOf([before])).toEqual([]);
    const sources = network({ "did:plc:a": dated });
    const after = await readOf("did:plc:a", before, NOW + 1000, sources);
    expect(sources.looked()).toBe(1);
    // In the place it had: looked up again is not saved again, and a deck dated to come would otherwise go to the top of the list each time.
    expect(after.decks[0]).toMatchObject({
      colours: ["U"],
      format: "Pioneer",
      at: NOW
    });
    expect(after.decks[0]).not.toHaveProperty("unseen");
    expect(shownOf([after])).toHaveLength(1);
    // And is not looked up a third time.
    await readOf("did:plc:a", after, NOW + 2000, sources);
    expect(sources.looked()).toBe(1);
  });

  it("reads a deck again once it has been saved again", async () => {
    const before = await readOf(
      "did:plc:a",
      undefined,
      NOW,
      network({ "did:plc:a": { records: [record("one")] } })
    );
    const sources = network({
      "did:plc:a": {
        records: [record("one", { cid: "cid-changed", name: "Renamed" })]
      }
    });
    const after = await readOf("did:plc:a", before, NOW, sources);
    expect(sources.looked()).toBe(1);
    expect(after.decks[0]?.name).toBe("Renamed");
  });
});

describe("reading the list again", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reads the accounts a relay newly names, keeps what it read, and remembers the rest for another time", async () => {
    // More accounts than one reading may ask: the rest are kept as unread, so that the next reading has them without the relay naming them again.
    const dids = Array.from(
      { length: AT_ONCE + 2 },
      (_, index) => `did:plc:${index}`
    );
    const sources = network(
      Object.fromEntries(
        dids.map((did) => [did, { records: [record(did.slice(-1))] }])
      ),
      async () => ({ dids, cursor: "next" })
    );
    const { all, changed, cursor } = await refreshed(
      [],
      undefined,
      NOW,
      sources
    );
    expect(sources.asked()).toEqual(dids.slice(0, AT_ONCE));
    expect(all.map(({ did }) => did)).toEqual(dids);
    expect(changed).toHaveLength(dids.length);
    expect(all.filter(({ read }) => read === 0).map(({ did }) => did)).toEqual(
      dids.slice(AT_ONCE)
    );
    expect(cursor).toBe("next");
  });

  it("reads an account that has just saved a deck here, however lately it was read and whoever else is waiting", async () => {
    // Someone who saves a deck and looks for it in the list should find it. Their account was read a moment ago, as their last save was, and more accounts than one reading may ask have never been read: by its turn alone it would be the last of them.
    const waiting = Array.from({ length: AT_ONCE }, (_, index): Kept => ({
      did: `did:plc:${index}`,
      read: 0,
      decks: []
    }));
    const sources = network(
      {
        ...Object.fromEntries(waiting.map(({ did }) => [did, { records: [] }])),
        "did:plc:saver": { records: [record("new")] },
        "did:plc:stranger": { records: [record("first")] }
      },
      async () => ({ dids: [] })
    );
    const { all } = await refreshed(
      [...waiting, { did: "did:plc:saver", read: NOW - 1, decks: [] }],
      undefined,
      NOW,
      sources,
      "did:plc:saver"
    );
    expect(sources.asked()).toContain("did:plc:saver");
    expect(sources.asked()).toHaveLength(AT_ONCE);
    expect(
      all
        .find(({ did }) => did === "did:plc:saver")
        ?.decks.map(({ rkey }) => rkey)
    ).toEqual(["new"]);
    // And one the relay has not named yet, saving here for the first time.
    const known = await refreshed(
      [],
      undefined,
      NOW,
      sources,
      "did:plc:stranger"
    );
    expect(known.all.map(({ did, decks }) => [did, decks.length])).toEqual([
      ["did:plc:stranger", 1]
    ]);
  });

  it("knows an account the relay names again for the one it has", async () => {
    // The relay's list is gone through again and again, and names the same accounts each time: taken for new, each would be listed twice and read before the accounts whose turn it is.
    const had = [listed("did:plc:a", "one", 5)];
    const sources = network({}, async () => ({
      dids: ["did:plc:a", "did:plc:a"]
    }));
    const { all, changed } = await refreshed(
      [{ did: "did:plc:a", read: NOW, decks: had }],
      undefined,
      NOW + EVERY,
      { ...sources, records: async () => ({ records: [] }) }
    );
    expect(all).toHaveLength(1);
    expect(changed).toHaveLength(1);
  });

  it("goes on from where the relay's list was left, and starts it again at its end", async () => {
    const from: (string | undefined)[] = [];
    const sources = network({}, async (cursor) => {
      from.push(cursor);
      return { dids: [] };
    });
    const result = await refreshed([], "halfway", NOW, sources);
    expect(from).toEqual(["halfway"]);
    expect(result).not.toHaveProperty("cursor");
  });

  it("reads the accounts it knows of when the relay does not answer", async () => {
    // A relay is somebody else's server. Without it no new account is heard of, and that is all: the decks already listed are still read again, and the relay is asked from the same place the next time.
    vi.spyOn(console, "error").mockReturnValue();
    const sources = network(
      { "did:plc:a": { records: [record("one")] } },
      async () => {
        throw new Error("the relay answered 503");
      }
    );
    const { all, cursor } = await refreshed(
      [{ did: "did:plc:a", read: 1, decks: [] }],
      "halfway",
      NOW,
      sources
    );
    expect(all[0]?.decks.map(({ rkey }) => rkey)).toEqual(["one"]);
    expect(cursor).toBe("halfway");
  });

  it("keeps the decks of an account that cannot be asked, and lets the others go first the next time", async () => {
    // An account's server that is down for an hour has not deleted its decks. It is marked as read all the same: left as unread, it would be asked first by every reading and keep an account that does answer from its turn.
    vi.spyOn(console, "error").mockReturnValue();
    const had = [listed("did:plc:down", "kept", 5)];
    const { all } = await refreshed(
      [{ did: "did:plc:down", read: 1, decks: had }],
      undefined,
      NOW,
      network({ "did:plc:down": undefined }, async () => ({ dids: [] }))
    );
    expect(all).toEqual([{ did: "did:plc:down", read: NOW, decks: had }]);
  });

  it("drops the decks of an account that is no longer there", async () => {
    // Where the account's server, or the directory, says there is nothing (src/public-decks.ts), every deck listed for it leads to a page that says there is no deck.
    const { all } = await refreshed(
      [
        {
          did: "did:plc:gone",
          read: 1,
          decks: [listed("did:plc:gone", "x", 5)]
        }
      ],
      undefined,
      NOW,
      network({ "did:plc:gone": { records: [] } }, async () => ({ dids: [] }))
    );
    expect(all).toEqual([{ did: "did:plc:gone", read: NOW, decks: [] }]);
  });
});
