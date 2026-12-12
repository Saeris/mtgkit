import type { Deck } from "@mtgkit/lexicons";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCards, fetchCatalogue } from "../catalogue.ts";

const slot = (card: Deck["slots"][number]["card"]): Deck["slots"][number] => ({
  card,
  quantity: 1,
  section: "mainboard"
});

describe("looking up the cards of a saved deck", () => {
  // A line with no set is saved as a card and not a printing, under Scryfall's whole name for it. Scryfall's lookup does not find "Lovestruck Beast // Heart's Desire" by that name, so a deck typed by hand would show such a card with no cost, text or picture, and be legal nowhere.
  it("asks for a card that is not a printing by its Oracle id, or by the first of its names", async () => {
    const asked: unknown[] = [];
    const scryfall: typeof fetch = async (_, init) => {
      asked.push(
        typeof init?.body === "string" ? JSON.parse(init.body) : init?.body
      );
      return Response.json({ data: [] });
    };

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
          slot({ $type: "dev.mtgkit.test.defs#cardRef", name: "Fire // Ice" })
        ],
        createdAt: "2026-12-11T00:00:00.000Z"
      },
      scryfall,
      "https://scryfall.test"
    );

    expect(asked).toEqual([
      {
        identifiers: [
          { set: "grn", collector_number: "91" },
          { oracle_id: "a1e7c1a8-7f4f-4f0c-9b9f-6d5d2a0b6c11" },
          { name: "Fire" }
        ]
      }
    ]);
  });

  describe("a deck of more than 75 distinct cards", () => {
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
      const scryfall: typeof fetch = async () => {
        sent.push(Date.now());
        open += 1;
        most = Math.max(most, open);
        // As long as Scryfall takes to answer, which is time another request could be sent in.
        await new Promise((resolve) => {
          setTimeout(resolve, 100);
        });
        open -= 1;
        return Response.json({ data: [] });
      };

      const looked = fetchCards(
        {
          $type: "dev.mtgkit.test.deck",
          slots: Array.from({ length: 151 }, (_, number) =>
            slot({
              $type: "dev.mtgkit.test.defs#printingRef",
              scryfallId: `printing-${number}`,
              set: "tst",
              collectorNumber: String(number + 1),
              lang: "en",
              name: `Card ${number + 1}`
            })
          ),
          createdAt: "2026-12-11T00:00:00.000Z"
        },
        scryfall,
        "https://scryfall.test"
      );
      await vi.runAllTimersAsync();
      await looked;

      expect(sent).toHaveLength(3);
      expect(most).toBe(1);
      const gaps = sent.slice(1).map((at, page) => at - (sent[page] ?? 0));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(500);
    });
  });
});

// Scryfall, as far as an import asks it and as strictly as it answers: no sets of its own, the cards it is given, and a refusal of the whole request when one printing in it is written as none of its printings are.
const scryfallWith =
  (cards: unknown[], asked: unknown[] = []): typeof fetch =>
  async (input, init) => {
    if (typeof input === "string" && input.endsWith("/sets")) {
      return Response.json({ data: [] });
    }
    const identifiers: Record<string, string>[] =
      typeof init?.body === "string" ? JSON.parse(init.body).identifiers : [];
    asked.push(...identifiers);
    const refused = identifiers.find(
      ({ set }) => set !== undefined && (set.length < 3 || set.length > 6)
    );
    return refused
      ? Response.json(
          {
            object: "error",
            status: 400,
            details: `A \`set\` identifier must be between 3-6 characters: ${refused["set"]}`
          },
          { status: 400 }
        )
      : Response.json({ data: cards });
  };

const opt = {
  id: "323db259-d35e-467d-9a46-4adcb2fc107c",
  oracle_id: "5e8c3d1c-8a0e-4c0f-9e0a-4a8f2d1f6b11",
  name: "Opt",
  set: "xln",
  collector_number: "65",
  lang: "en",
  layout: "normal",
  mana_cost: "{U}",
  cmc: 1,
  type_line: "Instant",
  color_identity: ["U"]
};

describe("looking up the cards of an Arena export", () => {
  // Scryfall refuses a request whole, so before this one line with a set code it would not take (a list from another tool, a typing slip) meant no card of the deck was found, and the import failed as if Scryfall were down.
  it("does not let one printing Scryfall would refuse take the rest of the deck with it", async () => {
    const asked: unknown[] = [];

    const { cards } = await fetchCatalogue(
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
      scryfallWith([opt], asked),
      "https://scryfall.test"
    );

    expect(asked).toEqual([{ set: "xln", collector_number: "65" }]);
    expect(cards.map(({ name }) => name)).toEqual(["Opt"]);
  });

  // The set codes are over half a megabyte that changes when a set is released, and Scryfall asks its clients to keep a copy. Asked for again on every import, they were one more request that could fail of the two an import made.
  it("asks for the cards alone when it is given the set codes, and translates Arena's codes with them", async () => {
    const paths: string[] = [];
    const asked: unknown[] = [];
    const answering = scryfallWith([opt], asked);
    const scryfall: typeof fetch = async (input, init) => {
      paths.push(
        new URL(input instanceof Request ? input.url : input).pathname
      );
      return answering(input, init);
    };
    const kept = [{ code: "dom", arena_code: "dar" }];

    const { sets } = await fetchCatalogue(
      {
        blocks: [
          {
            header: "Deck",
            lines: [
              {
                quantity: 4,
                name: "Opt",
                set: "DAR",
                collectorNumber: "60",
                raw: "4 Opt (DAR) 60"
              }
            ]
          }
        ]
      },
      scryfall,
      "https://scryfall.test",
      kept
    );

    expect(paths).toEqual(["/cards/collection"]);
    // Dominaria is DAR on Arena and dom on Scryfall: asked for as DAR, the card would not be found.
    expect(asked).toEqual([{ set: "dom", collector_number: "60" }]);
    expect(sets).toBe(kept);
  });

  // The Jurassic World lands on Arena are cards of two whole sides, and Scryfall puts such a card's mana value, type and Oracle id on its sides alone. A deck with one of them in it could not be imported at all while the card was refused for lacking them.
  it("reads a card of two whole sides, whose mana value and type are on its sides", async () => {
    const side = {
      name: "Plains",
      oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99",
      mana_cost: "",
      cmc: 0,
      type_line: "Basic Land — Plains",
      oracle_text: "({T}: Add {W}.)"
    };

    const { cards } = await fetchCatalogue(
      {
        blocks: [
          {
            header: "Deck",
            lines: [
              {
                quantity: 1,
                name: "Plains",
                set: "REX",
                collectorNumber: "21",
                raw: "1 Plains (REX) 21"
              }
            ]
          }
        ]
      },
      scryfallWith([
        {
          id: "6620b5f4-b1e5-4d1b-bbf2-c6ad9c8284c5",
          name: "Plains // Plains",
          set: "rex",
          collector_number: "21",
          lang: "en",
          layout: "reversible_card",
          color_identity: ["W"],
          card_faces: [side, side]
        }
      ]),
      "https://scryfall.test"
    );

    expect(cards).toMatchObject([
      {
        name: "Plains // Plains",
        oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99",
        cmc: 0,
        type_line: "Basic Land — Plains // Basic Land — Plains"
      }
    ]);
  });
});
