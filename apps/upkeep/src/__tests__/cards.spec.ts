import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parseArena } from "@mtgkit/arena";
import { exportArena, importArena, scryfallSet } from "@mtgkit/arena/deck";
import {
  fetchCatalogue,
  fetchSets,
  fromScryfall,
  type Identifier,
  type LookUp
} from "@mtgkit/decklist-tile/decks";
import { createScryfall, type Scryfall } from "@mtgkit/scrykit";
import { createCardIndex, type Storage } from "@mtgkit/scrykit/dataset";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  settle,
  spender,
  type Charges,
  type Spender,
  type Spent
} from "../budgets.ts";
import { cardsFrom, mostReads } from "../cards.ts";
import {
  buildIndex,
  objectsOf,
  scryfallCards,
  scryfallSets
} from "./card-index.ts";

// An Arena export of cards the index has, one line of them named without a set, and one card it does not have: Ancient Tomb, which only Scryfall's API can give.
const arena = [
  "Deck",
  "4 Llanowar Elves (DAR) 168",
  "2 Fire // Ice (MH2) 290",
  "1 Delver of Secrets (ISD) 51",
  "1 Plains (REX) 21",
  "1 Uro, Titan of Nature's Wrath",
  "1 Ancient Tomb (UMA) 236"
].join("\n");

// Ancient Tomb as Scryfall's API answered for it, from @mtgkit/scrykit's own fixtures.
const ancientTomb = (): Record<string, unknown> => {
  const { data }: { data: Record<string, unknown>[] } = JSON.parse(
    readFileSync(
      join(
        dirname(
          createRequire(import.meta.url).resolve("@mtgkit/scrykit/package.json")
        ),
        "src/client/__fixtures__/card-collection.json"
      ),
      "utf8"
    )
  );
  const found = data.find(({ name }) => name === "Ancient Tomb");
  if (found === undefined) {
    throw new Error("The fixture has no Ancient Tomb");
  }
  return found;
};

let objects: Map<string, string | Uint8Array>;
let cards: Record<string, unknown>[];
let sets: unknown;

// Scryfall's API, as far as these lookups ask it: /sets, and the cards it has of those asked for, whole, as it answers. What it was asked for is noted, by path and by the identifiers sent.
const scryfallWith = (): {
  client: Scryfall;
  asked: string[];
  identifiers: Identifier[];
} => {
  const asked: string[] = [];
  const identifiers: Identifier[] = [];
  const client = createScryfall({
    userAgent: "upkeep-tests/0.0",
    sleep: async () => {},
    fetch: async (input, init) => {
      const { pathname } = new URL(input);
      asked.push(pathname);
      if (pathname === "/sets") {
        return Response.json(sets);
      }
      const sent: Identifier[] =
        typeof init.body === "string" ? JSON.parse(init.body).identifiers : [];
      identifiers.push(...sent);
      return Response.json({
        object: "list",
        data: cards.filter((card) =>
          sent.some((identifier) =>
            "set" in identifier
              ? identifier.set === card["set"] &&
                identifier.collector_number === card["collector_number"]
              : "name" in identifier
                ? String(card["name"]).split(" // ")[0] === identifier.name
                : false
          )
        )
      });
    }
  });
  return { client, asked, identifiers };
};

// R2 as the index's reader sees it, with every read noted in order alongside what the budget was charged, so that a test can say which came first.
const stored = (
  events: string[],
  objectsIn: Map<string, string | Uint8Array> = objects
): Storage => ({
  get: async (key) => {
    events.push(`read ${key}`);
    return objectsIn.get(key) ?? null;
  }
});

// The app's budgets as an instance of the Worker spends them, against a count in memory, with every charge and refund noted.
const budgetOf = (
  events: string[],
  ask: (
    charges: Charges
  ) => ReturnType<Parameters<typeof spender>[0]> = (() => {
    let spent: Spent = {};
    return async (charges) => {
      const settled = settle(spent, charges, new Date());
      ({ spent } = settled);
      return { refused: settled.refused, nearly: settled.nearly };
    };
  })()
): Spender => {
  const real = spender(ask);
  return {
    spend: async (charges) => {
      events.push(`charge ${charges["r2-reads"] ?? 0}`);
      return real.spend(charges);
    },
    spent: real.spent,
    refund: (charges, at) => {
      events.push(`refund ${charges["r2-reads"] ?? 0}`);
      real.refund(charges, at);
    }
  };
};

// What the events say was charged and kept, and what was read.
const tally = (events: string[]): { kept: number; reads: number } =>
  events.reduce(
    ({ kept, reads }, event) => {
      const [what, amount] = event.split(" ");
      return what === "read"
        ? { kept, reads: reads + 1 }
        : {
            kept: kept + (what === "refund" ? -Number(amount) : Number(amount)),
            reads
          };
    },
    { kept: 0, reads: 0 }
  );

const printed = (
  found: { set: string; collector_number: string }[]
): string[] =>
  found
    .map(({ set, collector_number }) => `${set} ${collector_number}`)
    .toSorted();

const warned = (): ReturnType<typeof vi.spyOn> =>
  vi.spyOn(console, "warn").mockImplementation(() => {});
const failed = (): ReturnType<typeof vi.spyOn> =>
  vi.spyOn(console, "error").mockImplementation(() => {});

// The page still has its cards, from Scryfall, as it had before the index; and the log, which keeps text and not an error's message, says why the index was not used, once.
const asksScryfall = async (
  sources: Omit<Parameters<typeof cardsFrom>[0], "scryfall">,
  why: string
): Promise<string[]> => {
  const warn = warned();
  const scryfall = scryfallWith();
  const { lookUp } = cardsFrom({
    ...sources,
    scryfall: fromScryfall(scryfall.client)
  });

  const found = await lookUp([{ set: "dom", collector_number: "168" }]);
  await lookUp([{ set: "thb", collector_number: "229" }]);

  expect(printed(found)).toEqual(["dom 168"]);
  expect(scryfall.identifiers).toEqual([
    { set: "dom", collector_number: "168" },
    { set: "thb", collector_number: "229" }
  ]);
  expect(warn).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledWith(
    `Upkeep's card index could not answer, so Scryfall is asked: ${why}`
  );
  warn.mockRestore();
  return scryfall.asked;
};

describe("where a deck's cards come from", () => {
  beforeAll(async () => {
    objects = await objectsOf(await buildIndex());
    cards = [...(await scryfallCards()), ancientTomb()];
    sets = await scryfallSets();
  });

  describe("looking a deck's cards up", () => {
    // Scryfall's 429 shuts the app out of every lookup for 30 seconds, and its rate limits page says heavy lookups "must use the bulk data files". A deck whose every card is in the index is a deck that asks Scryfall nothing.
    it("asks Scryfall nothing when the index has every card", async () => {
      const events: string[] = [];
      const scryfall = scryfallWith();
      const { lookUp } = cardsFrom({
        index: createCardIndex(stored(events)),
        budget: budgetOf(events),
        scryfall: fromScryfall(scryfall.client)
      });

      const found = await lookUp([
        { set: "dom", collector_number: "168" },
        { name: "Uro, Titan of Nature's Wrath" }
      ]);

      expect(printed(found)).toEqual(["dom 168", "thb 229"]);
      expect(scryfall.asked).toEqual([]);
    });

    // A card spoiled since the last build is not in the index: it is asked of Scryfall, and nothing the index found is asked again.
    it("asks Scryfall for what the index does not have, and for nothing else", async () => {
      const scryfall = scryfallWith();
      const { lookUp } = cardsFrom({
        index: createCardIndex(stored([])),
        budget: budgetOf([]),
        scryfall: fromScryfall(scryfall.client)
      });

      const found = await lookUp([
        { set: "dom", collector_number: "168" },
        { set: "uma", collector_number: "236" }
      ]);

      expect(printed(found)).toEqual(["dom 168", "uma 236"]);
      expect(scryfall.identifiers).toEqual([
        { set: "uma", collector_number: "236" }
      ]);
    });

    // R2 bills every read past its free tier and nothing at Cloudflare stops it, so the app counts its reads itself and stops short. A read made before it is counted, or more reads than were counted, is a read the budget cannot stop.
    it("charges the budget before it reads, never less than it reads, and gives back what it did not read", async () => {
      const asked: Identifier[][] = [
        [{ set: "dom", collector_number: "168" }],
        [
          { set: "mh2", collector_number: "290" },
          { name: "Delver of Secrets" },
          { oracle_id: "ee302659-59ed-4eef-babe-451b9ccf7f14" },
          { id: "e419cd0b-2449-4cc5-9ead-b9e45e271700" },
          { set: "zzz", collector_number: "1" }
        ]
      ];
      for (const identifiers of asked) {
        const events: string[] = [];
        const { lookUp } = cardsFrom({
          // A reader of its own each time, so that each lookup reads the pointer and the manifest as a cold instance's does.
          index: createCardIndex(stored(events)),
          budget: budgetOf(events),
          scryfall: async () => []
        });

        // oxlint-disable-next-line no-await-in-loop -- one lookup at a time, each with its own events.
        await lookUp(identifiers);

        expect(events[0]).toBe(`charge ${mostReads(identifiers)}`);
        const { kept, reads } = tally(events);
        expect(reads).toBeGreaterThan(0);
        // Settled to what was read: what was charged and not read is not kept against the budget.
        expect(kept).toBe(reads);
      }
    });

    // The list of every card's name is read for an import's page and for an import that needs it: its reads are R2's too, and charged before they are made, as a lookup's are.
    it("charges the reads of the list of names before it reads them", async () => {
      const events: string[] = [];
      const index = cardsFrom({
        index: createCardIndex(stored(events)),
        budget: budgetOf(events),
        scryfall: async () => []
      });

      const live = await index.generation();
      const list = await index.names(live?.generation ?? "");

      expect(live).toEqual({ generation: "20261212T100627Z", names: 6 });
      expect(list?.split("\n")).toContain("Llanowar Elves");
      expect(events).toEqual([
        "charge 2",
        "read current.json",
        "read g/20261212T100627Z/manifest.json",
        "charge 1",
        "read g/20261212T100627Z/names.tsv"
      ]);
    });

    // The search file is the index's too: the editor's page is given its parts' addresses and fetches each once, and both are reads of R2, charged before they are made.
    it("charges the reads of the search file before it reads them, and gives a part as the bytes its SHA-256 names", async () => {
      const events: string[] = [];
      const index = cardsFrom({
        index: createCardIndex(stored(events)),
        budget: budgetOf(events),
        scryfall: async () => []
      });

      const search = await index.search();
      const ids = await index.searchPart("ids", search?.parts.ids.sha256 ?? "");

      expect(search?.cards).toBe(6);
      // Bytes, sixteen a card: as text they would not be the ids.
      expect(
        createHash("sha256")
          .update(ids ?? "")
          .digest("hex")
      ).toBe(search?.parts.ids.sha256);
      expect(ids).toHaveLength(6 * 16);
      // The pointer and the manifest are held from the first read, so the part is the one read made of the five charged.
      expect(events).toEqual([
        "charge 2",
        "read current.json",
        "read g/20261212T100627Z/manifest.json",
        "charge 5",
        "read g/20261212T100627Z/s/ids.bin"
      ]);
      await expect(index.searchPart("ids", "0".repeat(64))).resolves.toBeNull();
    });

    // When a publish lands while a lookup reads, the reader looks everything up again in the new generation: the most a lookup can read is twice what one pass reads.
    it("has charged enough for a lookup that a publish made read everything twice", async () => {
      const older = objects;
      const newer = await objectsOf(
        await buildIndex("2026-12-13T10:06:27.281+00:00")
      );
      const moving = new Map([...older, ...newer]);
      moving.set("current.json", older.get("current.json") ?? "");
      const events: string[] = [];
      let switched = false;
      const storage: Storage = {
        get: async (key) => {
          events.push(`read ${key}`);
          if (!switched && key.endsWith("manifest.json")) {
            switched = true;
            moving.set(
              "current.json",
              JSON.stringify({ generation: "20261213T100627Z" })
            );
            for (const old of older.keys()) {
              if (old.startsWith("g/20261212T100627Z/")) {
                moving.delete(old);
              }
            }
            return older.get(key) ?? null;
          }
          return moving.get(key) ?? null;
        }
      };
      const identifiers: Identifier[] = [
        { set: "dom", collector_number: "168" },
        { name: "Fire" }
      ];
      const { lookUp } = cardsFrom({
        index: createCardIndex(storage),
        budget: budgetOf(events),
        scryfall: async () => []
      });

      expect(printed(await lookUp(identifiers))).toEqual([
        "dom 168",
        "mh2 290"
      ]);
      const { reads } = tally(events);
      // The first pass's pointer, manifest, chunk and shard, and the second's pointer, manifest, shard and two chunks.
      expect(reads).toBe(9);
      expect(mostReads(identifiers)).toBeGreaterThanOrEqual(reads);
    });
  });

  describe("when the index cannot answer", () => {
    // A developer's machine, and a test, with no bucket bound for it.
    it("asks Scryfall when no bucket is bound for it", async () => {
      await expect(
        asksScryfall(
          { index: undefined, budget: budgetOf([]) },
          "no bucket is bound as CARDS"
        )
      ).resolves.toEqual(["/cards/collection", "/cards/collection"]);
    });

    // As in production until the Cards workflow's first publish: a bucket with nothing in it.
    it("asks Scryfall when nothing has been published to the bucket", async () => {
      const events: string[] = [];
      await asksScryfall(
        {
          index: createCardIndex(stored(events, new Map())),
          budget: budgetOf(events)
        },
        "The card index has no current.json: nothing has been published to this store"
      );
      // The pointer was looked for once, in the first lookup; the second asked the index nothing.
      expect(events.filter((event) => event.startsWith("read"))).toEqual([
        "read current.json"
      ]);
    });

    it("reads nothing, and asks Scryfall, once the budget for reads is spent", async () => {
      const events: string[] = [];
      const error = failed();
      await asksScryfall(
        {
          index: createCardIndex(stored(events)),
          budget: budgetOf(events, async () => ({
            refused: ["r2-reads"],
            nearly: []
          }))
        },
        "the budget r2-reads is spent"
      );
      error.mockRestore();
      expect(events.filter((event) => event.startsWith("read"))).toEqual([]);
    });

    // Such as once the Durable Objects' 100,000 requests for the day are gone: nothing is spent that cannot be counted.
    it("reads nothing, and asks Scryfall, when the budgets cannot be asked", async () => {
      const events: string[] = [];
      const error = failed();
      await asksScryfall(
        {
          index: createCardIndex(stored(events)),
          budget: budgetOf(events, async () => {
            throw new Error("Durable Object exceeded its daily limit");
          })
        },
        "the budgets could not be asked"
      );
      error.mockRestore();
      expect(events.filter((event) => event.startsWith("read"))).toEqual([]);
    });

    it("asks Scryfall when a read fails, and keeps what it charged", async () => {
      const events: string[] = [];
      await asksScryfall(
        {
          index: createCardIndex({
            get: async (key) => {
              events.push(`read ${key}`);
              throw new Error("R2 answered 500");
            }
          }),
          budget: budgetOf(events)
        },
        "R2 answered 500"
      );
      // How much it read before it failed is not known, so all of it stays counted.
      expect(events.some((event) => event.startsWith("refund"))).toBe(false);
    });
  });

  describe("a deck imported from the index or from Scryfall", () => {
    // The index keeps a trimmed card (@mtgkit/scrykit/dataset's `card`) where Scryfall answers with the whole of one. Were the two to differ, a deck would be saved, shown or judged legal differently depending on where its cards came from that day.
    it("is the same record, with the same cards", async () => {
      const scryfall = scryfallWith();
      const fromIndex = cardsFrom({
        index: createCardIndex(stored([])),
        budget: budgetOf([]),
        scryfall: fromScryfall(scryfall.client)
      });
      const fromApi: LookUp = fromScryfall(scryfall.client);
      const deck = parseArena(arena);
      const now = "2026-12-12T12:00:00.000Z";

      const indexed = await fetchCatalogue(
        deck,
        (await fromIndex.sets()) ?? [],
        fromIndex.lookUp
      );
      const asked = await fetchCatalogue(
        deck,
        await fetchSets(scryfall.client),
        fromApi
      );

      const byId = (catalogue: typeof indexed): typeof indexed.cards =>
        catalogue.cards.toSorted((a, b) => a.id.localeCompare(b.id));
      expect(byId(indexed)).toHaveLength(6);
      expect(byId(indexed)).toStrictEqual(byId(asked));
      expect(importArena(arena, indexed, now)).toStrictEqual(
        importArena(arena, asked, now)
      );
      // Arena's codes, translated with the index's set codes and with Scryfall's, come out the same both ways, every one of them.
      const record = importArena(arena, indexed, now);
      expect(exportArena(record, indexed)).toBe(exportArena(record, asked));
      for (const { arena_code: code } of asked.sets) {
        if (code !== undefined) {
          expect(scryfallSet(indexed.sets, code)).toBe(
            scryfallSet(asked.sets, code)
          );
        }
      }
      expect(scryfallSet(indexed.sets, "DAR")).toBe("dom");
    });
  });
});
