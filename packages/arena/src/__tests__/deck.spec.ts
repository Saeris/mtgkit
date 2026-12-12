import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deck as deckSchema } from "@mtgkit/lexicons";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import type { Catalogue } from "../catalogue.ts";
import { exportArena, importArena } from "../deck.ts";
import catalogueJson from "../__fixtures__/catalogue.json" with { type: "json" };

const catalogue: Catalogue = catalogueJson;
const fixture = (name: string): string =>
  readFileSync(join(import.meta.dirname, "../__fixtures__", name), "utf8");
const now = "2026-12-10T22:00:00.000Z";

describe("importing an Arena export", () => {
  const gyruda = importArena(fixture("grixis-gyruda.txt"), catalogue, now);

  it("makes a record the deck lexicon accepts", () => {
    expect(v.is(deckSchema, gyruda)).toBe(true);
    expect(gyruda).toMatchObject({
      name: "Grixis Gyruda",
      source: { tool: "mtga" }
    });
  });

  // Arena's DAR is Scryfall's dom: the record must hold Scryfall's code, or no other tool could resolve it.
  it("resolves Arena's set codes to Scryfall printings", () => {
    expect(gyruda.slots[0]).toEqual({
      section: "mainboard",
      quantity: 4,
      card: {
        $type: "dev.mtgkit.test.defs#printingRef",
        scryfallId: "116ce944-6871-4f51-a889-d9c4a5d7cff2",
        set: "dom",
        collectorNumber: "81",
        lang: "en",
        name: "Cast Down",
        oracleId: "cdaab6b0-1a2d-4809-8e6b-56013acd8f78"
      }
    });
  });

  // The rules have one companion, outside the game; Arena prints it twice. Two slots would count it twice in the sideboard.
  it("stores a companion once, though Arena lists it under Companion and Sideboard", () => {
    const gyrudas = gyruda.slots.filter(({ card }) =>
      String(card["name"]).startsWith("Gyruda")
    );

    expect(gyrudas).toHaveLength(1);
    expect(gyrudas[0]).toMatchObject({ section: "companion", quantity: 1 });
  });

  // Arena names an adventure, transforming or modal card by its front face, which the printing's name alone cannot write back.
  it("keeps the source line only where the record's fields would write a different one", () => {
    const phoenix = importArena(fixture("izzet-phoenix.txt"), catalogue, now);
    const kept = phoenix.slots.flatMap(({ sourceLine }) => sourceLine ?? []);

    expect(kept).toEqual([
      "4 Picklock Prankster (WOE) 64",
      "2 Brazen Borrower (ELD) 39",
      "4 Riverglide Pathway (ZNR) 264",
      "2 Thing in the Ice (SIR) 95"
    ]);
  });

  it("keeps a card Scryfall does not have, by name", () => {
    const { slots } = importArena("Deck\n3 Black Lotus Petal", catalogue, now);

    expect(slots).toEqual([
      {
        section: "mainboard",
        quantity: 3,
        card: {
          $type: "dev.mtgkit.test.defs#cardRef",
          name: "Black Lotus Petal"
        }
      }
    ]);
  });

  it("refuses text that is not a decklist, naming the line", () => {
    expect(() => importArena("Deck\nfour Islands", catalogue, now)).toThrow(
      /Line 2 is not a card/
    );
  });
});

describe("exporting a record to Arena", () => {
  // The point of the record: a deck saved to a PDS can be pasted back into the game unchanged.
  it.each(["grixis-gyruda.txt", "izzet-phoenix.txt"])(
    "writes %s back byte for byte",
    (name) => {
      const text = fixture(name);

      expect(exportArena(importArena(text, catalogue, now), catalogue)).toBe(
        text
      );
    }
  );

  it("reads a deck without headers as a mainboard and, after a blank line, a sideboard", () => {
    const { slots } = importArena(
      "4 Opt (XLN) 65\n\n2 Abrade (VOW) 139",
      catalogue,
      now
    );

    expect(slots.map(({ section }) => section)).toEqual([
      "mainboard",
      "sideboard"
    ]);
  });

  // A source line describes the slot as it was imported. After an edit it would bring the old quantity back.
  it("stops using a source line once the slot no longer says what it says", () => {
    const deck = importArena(
      "Deck\n2 Brazen Borrower (ELD) 39",
      catalogue,
      now
    );
    const edited = {
      ...deck,
      slots: deck.slots.map((slot) => ({ ...slot, quantity: 3 }))
    };

    expect(exportArena(deck, catalogue)).toBe(
      "Deck\n2 Brazen Borrower (ELD) 39"
    );
    expect(exportArena(edited, catalogue)).toBe(
      "Deck\n3 Brazen Borrower // Petty Theft (ELD) 39"
    );
  });
});
