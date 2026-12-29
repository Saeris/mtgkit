import { describe, expect, it } from "vitest";
import { indexFrom } from "../indexed.ts";
import { catalogue, commanderDeck } from "./commander-deck.ts";

// Scryfall's word on each card, which the fixture's cards are without.
const cards = catalogue.cards.map((card) => ({
  ...card,
  legalities: { brawl: "legal", commander: "legal", modern: "not_legal" }
}));

// What the list of everyone's decks keeps of a deck so that it can be searched (src/browse.ts): the list is asked for a format and for a card, and answers from what was kept when the deck was read, with no card looked up again.
describe("what a deck is found by", () => {
  it("is every format it is legal in, where it does not say which it is for, and its tile names the first", () => {
    // A deck legal in two formats, and for neither that it says, is a deck of each to whoever looks for one: kept under the first alone, a search for the other would not find it.
    const { format: _, ...unsaid } = commanderDeck;
    const found = indexFrom(unsaid, catalogue.sets, cards);
    expect(found.format).toBe("Brawl");
    expect(found.formats).toEqual(["brawl", "commander"]);
    // And nothing of a deck that is legal nowhere, which the list does not show.
    const nowhere = indexFrom(commanderDeck, catalogue.sets, catalogue.cards);
    expect(nowhere.formats).toEqual([]);
    expect(nowhere).not.toHaveProperty("format");
  });

  it("is the one format it says it is for, and no other it happens to be legal in", () => {
    // A Commander deck whose cards Brawl has too is not a Brawl deck: listed under Brawl it is in the way of whoever looks for one, and its tile would name a format nobody built it for.
    const found = indexFrom(commanderDeck, catalogue.sets, cards);
    expect(found.format).toBe("Commander");
    expect(found.formats).toEqual(["commander"]);
  });

  it("is nothing for a deck that is not legal in the format it says it is for, however many others would have it", () => {
    // It is not yet the deck it says it is, so it is not listed as one, nor as a deck of a format its owner did not mean.
    const modern = indexFrom(
      { ...commanderDeck, format: "modern" },
      catalogue.sets,
      cards
    );
    expect(modern.formats).toEqual([]);
    expect(modern).not.toHaveProperty("format");
    // And a format with no rules to check it by (a cube, a draft) is one nothing can say it is legal in.
    const cube = indexFrom(
      { ...commanderDeck, format: "cube" },
      catalogue.sets,
      cards
    );
    expect(cube.formats).toEqual([]);
  });

  it("is the name of each card it plays, once, its commander's among them and its maybeboard's not", () => {
    const [commander, other] = commanderDeck.slots;
    if (commander === undefined || other === undefined) throw new Error("no");
    const deck = {
      ...commanderDeck,
      slots: [
        ...commanderDeck.slots,
        // The same card again in another board, as a deck has a card in its main deck and its sideboard.
        { ...other, section: "sideboard" },
        // A card being thought about is not one the deck plays: a search for it that found this deck would find a deck without it.
        {
          ...other,
          section: "maybeboard",
          card: { name: "Only A Thought" } as typeof other.card
        },
        // A card Scryfall does not have is known by what its record calls it.
        { ...other, card: { name: "Known To Nobody" } as typeof other.card }
      ]
    };
    const { plays } = indexFrom(deck, catalogue.sets, cards);
    expect(commander.section).toBe("commander");
    expect(plays).toContain(String(commander.card["name"]));
    expect(plays).toContain("Counterspell");
    expect(plays).toContain("Known To Nobody");
    expect(plays).not.toContain("Only A Thought");
    expect(new Set(plays).size).toBe(plays.length);
    expect(plays).toHaveLength(
      new Set(commanderDeck.slots.map(({ card }) => card["name"])).size + 1
    );
  });
});
