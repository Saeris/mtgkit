import type { Deck } from "@mtgkit/lexicons";
import { describe, expect, it } from "vitest";
import { fetchCards } from "../catalogue.ts";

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
});
