import { createCardIndex, type CardIndex } from "@mtgkit/scrykit/dataset";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { settle, spender, type Spender, type Spent } from "../budgets.ts";
import {
  CARD_KEPT,
  cardBy,
  cardPath,
  isOracleId,
  pageOf,
  type CardKept
} from "../card.ts";
import { buildIndex, objectsOf } from "./card-index.ts";

const AT = new URL("https://upkeep.test/cards/anything");
// Llanowar Elves, which the index has four printings of, and the one of them that stands for it.
const ELVES = "68954295-54e3-4303-a6bc-fc4547a4e3a3";
const STANDS = "5368ce20-0970-4630-8c46-439db2231a39";
// An id written as one is, of no card.
const NOBODY = "00000000-0000-4000-8000-000000000000";
// Uro, Titan of Nature's Wrath, which three formats have banned.
const URO = "ee302659-59ed-4eef-babe-451b9ccf7f14";

let objects: Map<string, string | Uint8Array>;
/** The index's objects, built once for every test here. */
const built = async (): Promise<void> => {
  objects = await objectsOf(await buildIndex());
};

/** The index over R2 as its reader sees it, and the day's budget, with every read and every charge noted in the order they were made. */
const sources = (
  refuse = false
): { index: CardIndex; budget: Spender; events: string[] } => {
  const events: string[] = [];
  let spent: Spent = {};
  const real = spender(async (charges) => {
    if (refuse) {
      return { refused: ["r2-reads"], nearly: [] };
    }
    const settled = settle(spent, charges, new Date());
    ({ spent } = settled);
    return { refused: settled.refused, nearly: settled.nearly };
  });
  return {
    events,
    index: createCardIndex({
      // oxlint-disable-next-line typescript/require-await -- a store answers with a promise.
      get: async (key) => {
        events.push(`read ${key}`);
        return objects.get(key) ?? null;
      }
    }),
    budget: {
      spend: async (charges) => {
        events.push(`charge ${charges["r2-reads"] ?? 0}`);
        return real.spend(charges);
      },
      spent: real.spent,
      refund: (charges, at) => {
        events.push(`refund ${charges["r2-reads"] ?? 0}`);
        real.refund(charges, at);
      }
    }
  };
};

/** What the events say was read, and what of the charges was kept. */
const tally = (events: string[]): { kept: number; reads: number } => {
  let kept = 0;
  let reads = 0;
  for (const event of events) {
    const [what, amount] = event.split(" ");
    if (what === "read") {
      reads += 1;
    } else {
      kept += what === "refund" ? -Number(amount) : Number(amount);
    }
  }
  return { kept, reads };
};

const named = (key: RequestInfo | URL): string =>
  key instanceof Request ? key.url : key.toString();

/** A data centre's cache, as much of it as a card is kept with. */
const cache = (): CardKept & { held: Map<string, Response> } => {
  const held = new Map<string, Response>();
  return {
    held,
    // oxlint-disable-next-line typescript/require-await -- the Cache API answers with a promise.
    match: async (key) => held.get(named(key))?.clone(),
    // oxlint-disable-next-line typescript/require-await -- as above.
    put: async (key, response) => {
      held.set(named(key), response);
    }
  };
};

describe("the card of a card's page", () => {
  beforeAll(built);

  // A page anyone can open is opened as often as anyone likes: R2 is read for a card once in each data centre, and not once a visit.
  it("reads a card from the index once, and from the data centre's copy after that, by the printing a search shows for it", async () => {
    const from = sources();
    const kept = cache();

    const first = await cardBy(from, ELVES, AT, kept);
    const reads = tally(from.events).reads;
    const again = await cardBy(from, ELVES, AT, kept);

    expect(first).toMatchObject({
      id: STANDS,
      oracle_id: ELVES,
      name: "Llanowar Elves"
    });
    expect(again).toEqual(first);
    // The pointer, the manifest, the shard that has the id, and the chunk that has the printing.
    expect(reads).toBe(4);
    expect(tally(from.events).reads).toBe(reads);
    // One copy for the card, whatever address its page was opened by, kept for as long as is said.
    expect([...kept.held.keys()]).toEqual([
      `https://upkeep.test/cards/kept/${ELVES}`
    ]);
    expect(kept.held.values().next().value?.headers.get("Cache-Control")).toBe(
      `max-age=${CARD_KEPT}`
    );
  });

  // R2 bills past its free tier with no cap that can be set: nothing is read that the day's budget was not charged for first, and the count is never lower than what was read.
  it("charges the day's reads before it reads any, and keeps what it read of the charge", async () => {
    const from = sources();

    await cardBy(from, ELVES, AT, cache());

    expect(from.events[0]).toBe("charge 8");
    expect(tally(from.events)).toEqual({ kept: 4, reads: 4 });
  });

  // That the index has no such card and that it cannot say are two answers: the page of the first is not there, and the page of the second is there and cannot be shown just now.
  it("answers that there is no such card apart from that it cannot answer", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const kept = cache();
    const spent = sources(true);

    await expect(cardBy(sources(), NOBODY, AT, kept)).resolves.toBeNull();
    // Nothing is kept of an address that is no card's: there is no end of them.
    expect(kept.held.size).toBe(0);
    await expect(cardBy(spent, ELVES, AT, kept)).resolves.toBeUndefined();
    // With the day's reads spent, nothing is read.
    expect(tally(spent.events).reads).toBe(0);
    await expect(
      cardBy({ ...sources(), index: undefined }, ELVES, AT, kept)
    ).resolves.toBeUndefined();
    warn.mockRestore();
  });

  it("gives a card this data centre has kept though the day's reads are spent", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const kept = cache();
    await cardBy(sources(), ELVES, AT, kept);
    const spent = sources(true);

    await expect(cardBy(spent, ELVES, AT, kept)).resolves.toMatchObject({
      id: STANDS
    });
    expect(spent.events).toEqual([]);
    warn.mockRestore();
  });

  it("reads again a copy that is not a card, which nothing but a change to what is kept would leave there", async () => {
    const kept = cache();
    kept.held.set(
      `https://upkeep.test/cards/kept/${ELVES}`,
      Response.json({ name: 1 })
    );

    await expect(cardBy(sources(), ELVES, AT, kept)).resolves.toMatchObject({
      id: STANDS
    });
  });
});

/** What the page of the card `oracle` shows. */
const shown = async (
  oracle: string
): Promise<ReturnType<typeof pageOf> | undefined> => {
  const found = await cardBy(sources(), oracle, AT, cache());
  return found ? pageOf(found) : undefined;
};

describe("what a card's page shows", () => {
  beforeAll(built);

  it("names the page by the card's own id, written as Scryfall writes one", () => {
    expect(cardPath(ELVES)).toBe(`/cards/${ELVES}`);
    expect(isOracleId(ELVES)).toBe(true);
    // An address is one card's page: the same id in capitals, or with anything after it, is not another.
    expect(isOracleId(ELVES.toUpperCase())).toBe(false);
    expect(isOracleId(`${ELVES}/edit`)).toBe(false);
    expect(isOracleId("search")).toBe(false);
  });

  // The pictures of a page anyone can open, of any of 35,000 cards, are not this app's copies, each of which is a write to R2 the first time it is asked for: they are asked of Scryfall's image host by whoever looks.
  it("shows the card's faces with Scryfall's own pictures, and keeps none", async () => {
    const page = await shown(ELVES);

    expect(page).toMatchObject({
      oracle: ELVES,
      name: "Llanowar Elves",
      scryfall: "https://scryfall.com/card/fdc/213",
      picture: `https://cards.scryfall.io/normal/front/5/3/${STANDS}.jpg`
    });
    expect(page?.faces).toEqual([
      {
        name: "Llanowar Elves",
        cost: ["{G}"],
        type: "Creature — Elf Druid",
        text: "{T}: Add {G}.",
        stats: "1/1",
        image: expect.stringMatching(
          new RegExp(
            String.raw`^https://cards\.scryfall\.io/grid/front/5/3/${STANDS}\.webp`,
            "u"
          )
        )
      }
    ]);
  });

  it("says how the card stands in each format a deck is built for here, in the order they are listed in", async () => {
    const page = await shown(URO);

    expect(page?.standings.map(({ name }) => name).slice(0, 3)).toEqual([
      "Standard",
      "Alchemy",
      "Pioneer"
    ]);
    expect(
      Object.fromEntries(
        (page?.standings ?? []).map(({ key, standing }) => [key, standing])
      )
    ).toMatchObject({
      standard: "Not legal",
      modern: "Banned",
      commander: "Legal"
    });
  });

  // What unfurls a link reads a line of words and a picture, and draws no symbols.
  it("says the card in a line, and leads on to what it is and what it does", async () => {
    const page = await shown(ELVES);

    expect(page?.says).toBe("Creature — Elf Druid: {T}: Add {G}.");
    expect(page?.like).toEqual(["t=elf", "t=druid"]);
    expect(page?.tint).toBe("#93b483");
  });
});
