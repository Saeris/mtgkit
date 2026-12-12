import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { deck, documents } from "../index.ts";

const printing = {
  $type: "dev.mtgkit.test.defs#printingRef",
  scryfallId: "116ce944-6871-4f51-a889-d9c4a5d7cff2",
  set: "dom",
  collectorNumber: "81",
  lang: "en",
  name: "Cast Down",
  oracleId: "cdaab6b0-1a2d-4809-8e6b-56013acd8f78"
};

const record = (slots: unknown[]): unknown => ({
  $type: "dev.mtgkit.test.deck",
  slots,
  createdAt: "2026-12-09T20:14:03Z"
});

describe("dev.mtgkit.test.deck", () => {
  it("accepts the deck SPEC.md §4.2 gives as its example", () => {
    const example = {
      $type: "dev.mtgkit.test.deck",
      name: "Grixis Gyruda",
      slots: [
        { section: "mainboard", quantity: 4, card: printing },
        {
          section: "companion",
          quantity: 1,
          card: {
            $type: "dev.mtgkit.test.defs#printingRef",
            scryfallId: "97eb1804-6fd8-4917-af36-87fdfce39d3a",
            set: "iko",
            collectorNumber: "221",
            lang: "en",
            name: "Gyruda, Doom of Depths",
            oracleId: "25eaa977-ca85-4f8d-8be5-9297a3edb14f"
          }
        }
      ],
      source: { tool: "mtga", importedAt: "2026-12-09T20:14:03Z" },
      createdAt: "2026-12-09T20:14:03Z"
    };

    expect(v.parse(deck, example)).toEqual(example);
  });

  // An Arena export without an About block has no name, and a round trip must not invent one.
  it("accepts a deck with no name and no cards", () => {
    expect(v.is(deck, record([]))).toBe(true);
  });

  // A line without a set and number names a card, not a printing.
  it("accepts a card known only by name", () => {
    const slot = {
      section: "mainboard",
      quantity: 4,
      card: { $type: "dev.mtgkit.test.defs#cardRef", name: "Lightning Bolt" }
    };

    expect(v.is(deck, record([slot]))).toBe(true);
  });

  // The vocabularies are open so that a section Wizards adds later does not make every deck that uses it invalid.
  it("accepts a section outside the known values", () => {
    const slot = { section: "dungeons", quantity: 1, card: printing };

    expect(v.is(deck, record([slot]))).toBe(true);
  });

  // The card union is open: a custom-card reference from a later version must survive in a reader that does not know it.
  it("keeps a card of a type it does not know", () => {
    const card = {
      $type: "dev.mtgkit.test.defs#customCardRef",
      rkey: "3n4ddh66f3222"
    };
    const parsed = v.parse(
      deck,
      record([{ section: "mainboard", quantity: 1, card }])
    );

    expect(parsed.slots[0]?.card).toEqual(card);
  });

  it("refuses a slot with no copies", () => {
    const slot = { section: "mainboard", quantity: 0, card: printing };

    expect(v.is(deck, record([slot]))).toBe(false);
  });

  // 36 bytes exactly: a truncated id would resolve to nothing, silently.
  it("refuses a Scryfall id of the wrong length", () => {
    const card = { ...printing, scryfallId: printing.scryfallId.slice(1) };

    expect(
      v.is(deck, record([{ section: "mainboard", quantity: 1, card }]))
    ).toBe(false);
  });
});

describe("the generated Lexicon documents", () => {
  // The JSON is what other apps and a PDS read. If it drifts from the schemas, records this package accepts could be refused elsewhere.
  it("are what the schemas convert to now", () => {
    for (const document of documents) {
      const file = join(
        import.meta.dirname,
        "../generated/lexicons",
        `${document.id.replaceAll(".", "/")}.json`
      );

      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(document);
    }
  });

  it("declare the deck as a record keyed by TID whose slots refer to the shared definitions", () => {
    const [, deckDocument] = documents;

    expect(deckDocument).toMatchObject({
      id: "dev.mtgkit.test.deck",
      defs: {
        main: { type: "record", key: "tid" },
        slot: {
          properties: {
            card: {
              type: "union",
              refs: [
                "dev.mtgkit.test.defs#cardRef",
                "dev.mtgkit.test.defs#printingRef"
              ]
            },
            section: { type: "ref", ref: "dev.mtgkit.test.defs#section" }
          }
        }
      }
    });
  });
});
