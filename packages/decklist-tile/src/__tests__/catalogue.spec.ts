import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Deck } from "@mtgkit/lexicons";
import { createScryfall } from "@mtgkit/scrykit";
import type { Identifier } from "@mtgkit/scrykit/dataset";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCards, fetchCatalogue, fromScryfall } from "../catalogue.ts";

// Whole cards as Scryfall's API gives them: lines of its default_cards file, which @mtgkit/scrykit's own tests read.
const scryfallCards: Record<string, unknown>[] = readFileSync(
  join(
    dirname(
      createRequire(import.meta.url).resolve("@mtgkit/scrykit/package.json")
    ),
    "src/dataset/__fixtures__/default-cards.jsonl"
  ),
  "utf8"
)
  .split("\n")
  .filter((line) => line !== "")
  .map((line) => JSON.parse(line));

const slot = (card: Deck["slots"][number]["card"]): Deck["slots"][number] => ({
  card,
  quantity: 1,
  section: "mainboard"
});

describe("looking up the cards of a saved deck", () => {
  // A line with no set is saved as a card and not a printing, under Scryfall's whole name for it. Scryfall's lookup does not find "Lovestruck Beast // Heart's Desire" by that name, so a deck typed by hand would show such a card with no cost, text or picture, and be legal nowhere.
  it("asks for a card that is not a printing by its Oracle id, or by the first of its names", async () => {
    const asked: Identifier[][] = [];

    await fetchCards(
      {
        $type: "dev.mtgkit.test.deck",
        slots: [
          slot({
            $type: "dev.mtgkit.test.defs#printingRef",
            scryfallId: "787de9ce-02c5-4a17-a88b-d38e83dbeb0b",
            set: "grn",
            collectorNumber: "91",
            lang: "en",
            name: "Arclight Phoenix"
          }),
          slot({
            $type: "dev.mtgkit.test.defs#cardRef",
            name: "Lovestruck Beast // Heart's Desire",
            oracleId: "a1e7c1a8-7f4f-4f0c-9b9f-6d5d2a0b6c11"
          }),
          slot({ $type: "dev.mtgkit.test.defs#cardRef", name: "Fire // Ice" }),
          // The same printing in another section of the deck: one card, asked for once, as Scryfall would otherwise find and count it twice.
          {
            ...slot({
              $type: "dev.mtgkit.test.defs#printingRef",
              scryfallId: "787de9ce-02c5-4a17-a88b-d38e83dbeb0b",
              set: "grn",
              collectorNumber: "91",
              lang: "en",
              name: "Arclight Phoenix"
            }),
            section: "sideboard"
          }
        ],
        createdAt: "2026-12-11T00:00:00.000Z"
      },
      async (identifiers) => {
        asked.push(identifiers);
        return [];
      }
    );

    expect(asked).toEqual([
      [
        { set: "grn", collector_number: "91" },
        { oracle_id: "a1e7c1a8-7f4f-4f0c-9b9f-6d5d2a0b6c11" },
        { name: "Fire" }
      ]
    ]);
  });
});

describe("looking up cards on Scryfall", () => {
  describe("more than 75 distinct cards", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    // Scryfall takes two requests a second at /cards/collection, and a client that sends more is refused everything for the next 30 seconds: every import and every deck page in that time. Sent together, the three pages of a deck of 151 cards were three at once.
    it("is asked for a page at a time, half a second apart", async () => {
      const sent: number[] = [];
      let open = 0;
      let most = 0;
      const scryfall = createScryfall({
        userAgent: "decklist-tile-tests/0.0",
        fetch: async () => {
          sent.push(Date.now());
          open += 1;
          most = Math.max(most, open);
          // As long as Scryfall takes to answer, which is time another request could be sent in.
          await new Promise((resolve) => {
            setTimeout(resolve, 100);
          });
          open -= 1;
          return Response.json({ object: "list", data: [] });
        }
      });

      const looked = fromScryfall(scryfall)(
        Array.from({ length: 151 }, (_, number) => ({
          set: "tst",
          collector_number: String(number + 1)
        }))
      );
      await vi.runAllTimersAsync();
      await looked;

      expect(sent).toHaveLength(3);
      expect(most).toBe(1);
      const gaps = sent.slice(1).map((at, page) => at - (sent[page] ?? 0));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(500);
    });
  });

  // The Jurassic World lands on Arena are cards of two whole sides, and Scryfall puts such a card's mana value, type and Oracle id on its sides alone. A deck with one of them in it could not be imported at all while the card was refused for lacking them.
  it("reads a card of two whole sides, whose mana value and type are on its sides", async () => {
    const plains = scryfallCards.find(
      (found) => found["layout"] === "reversible_card"
    );
    const scryfall = createScryfall({
      userAgent: "decklist-tile-tests/0.0",
      fetch: async () => Response.json({ object: "list", data: [plains] })
    });

    await expect(
      fromScryfall(scryfall)([{ set: "rex", collector_number: "21" }])
    ).resolves.toMatchObject([
      {
        name: "Plains // Plains",
        oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99",
        cmc: 0,
        type_line: "Basic Land — Plains // Basic Land — Plains"
      }
    ]);
  });

  // A deck keeps a few of a card's fields and throws the rest away, so the rest is not read: reading all of them took twice as long, on a Worker allowed 10 ms of CPU time a request, and a field Scryfall leaves out or changes that a deck never reads would have refused the card, and every other card asked for with it.
  it("reads only what a deck keeps of a card, and refuses none for a field it never reads", async () => {
    const {
      keywords: _keywords,
      reserved: _reserved,
      prints_search_uri: _search,
      ...elves
    } = scryfallCards.find(
      (found) => found["set"] === "dom" && found["collector_number"] === "168"
    ) ?? {};
    const scryfall = createScryfall({
      userAgent: "decklist-tile-tests/0.0",
      fetch: async () =>
        Response.json({
          object: "list",
          // Fields the whole card must have are missing, and one is of a kind Scryfall's documentation does not give it.
          data: [{ ...elves, prices: "none" }]
        })
    });

    const [found, ...more] = await fromScryfall(scryfall)([
      { set: "dom", collector_number: "168" }
    ]);

    expect(more).toEqual([]);
    expect(found).toMatchObject({
      name: "Llanowar Elves",
      set: "dom",
      collector_number: "168",
      mana_cost: "{G}"
    });
    expect(found).not.toHaveProperty("prices");
  });

  // Nothing to ask is no request: a deck whose every card was found elsewhere spends none of Scryfall's two a second.
  it("asks nothing for no cards", async () => {
    const fetch = vi.fn<(input: string) => Promise<Response>>();
    const scryfall = createScryfall({
      userAgent: "decklist-tile-tests/0.0",
      fetch
    });

    await expect(fromScryfall(scryfall)([])).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("looking up the cards of an Arena export", () => {
  // Scryfall refuses a request whole, so before this one line with a set code it would not take (a list from another tool, a typing slip) meant no card of the deck was found, and the import failed as if Scryfall were down.
  it("does not let one printing Scryfall would refuse take the rest of the deck with it", async () => {
    const asked: Identifier[] = [];

    await fetchCatalogue(
      {
        blocks: [
          {
            header: "Deck",
            lines: [
              {
                quantity: 4,
                name: "Opt",
                set: "XLN",
                collectorNumber: "65",
                raw: "4 Opt (XLN) 65"
              },
              {
                quantity: 4,
                name: "Island",
                set: "UNFINITY",
                collectorNumber: "236",
                raw: "4 Island (UNFINITY) 236"
              },
              {
                quantity: 1,
                name: "Plains",
                set: "M19",
                collectorNumber: "26100000000",
                raw: "1 Plains (M19) 26100000000"
              }
            ]
          }
        ]
      },
      [],
      async (identifiers) => {
        asked.push(...identifiers);
        return [];
      }
    );

    expect(asked).toEqual([{ set: "xln", collector_number: "65" }]);
  });

  // Scryfall does not find "Fire // Ice" by that name, where the card index does, so a line that named it without a set was a card found or not by whichever of the two was asked; and an import refuses a card it does not find. Asked by its first name, both find it, and the importer matches the line to it by the whole name.
  it("asks for a card of two names by its first, as Scryfall finds it", async () => {
    const asked: Identifier[] = [];

    await fetchCatalogue(
      {
        blocks: [
          {
            header: "Deck",
            lines: [
              { quantity: 2, name: "Fire // Ice", raw: "2 Fire // Ice" },
              { quantity: 4, name: "Opt", raw: "4 Opt" }
            ]
          }
        ]
      },
      [],
      async (identifiers) => {
        asked.push(...identifiers);
        return [];
      }
    );

    expect(asked).toEqual([{ name: "Fire" }, { name: "Opt" }]);
  });

  // Dominaria is DAR on Arena and dom on Scryfall: asked for as DAR, the card would not be found.
  it("translates Arena's set codes with the set codes it is given", async () => {
    const asked: Identifier[] = [];
    const sets = [{ code: "dom", arena_code: "dar" }];

    const catalogue = await fetchCatalogue(
      {
        blocks: [
          {
            header: "Deck",
            lines: [
              {
                quantity: 4,
                name: "Llanowar Elves",
                set: "DAR",
                collectorNumber: "168",
                raw: "4 Llanowar Elves (DAR) 168"
              }
            ]
          }
        ]
      },
      sets,
      async (identifiers) => {
        asked.push(...identifiers);
        return [];
      }
    );

    expect(asked).toEqual([{ set: "dom", collector_number: "168" }]);
    expect(catalogue.sets).toBe(sets);
  });
});
