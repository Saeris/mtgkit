import { describe, expect, it } from "vite-plus/test";
import { besideOf, checkOf } from "../legality.ts";
import { catalogue, commanderDeck } from "./commander-deck.ts";

// Scryfall's word on each card, which the fixture's cards are without: legal in Commander, and in nothing else.
const cards = catalogue.cards.map((card) => ({
  ...card,
  legalities: { commander: "legal", modern: "not_legal" }
}));

// The key that changes where cards are added goes between the deck and what the format has beside it: a Commander deck has no sideboard, and its commander is the first card it is given.
describe("the board beside the deck", () => {
  it("is the commander's in a format that has one, and the sideboard in any other, in none, and in one not known here", () => {
    expect(besideOf("commander")).toBe("commander");
    expect(besideOf("brawl")).toBe("commander");
    expect(besideOf("modern")).toBe("sideboard");
    expect(besideOf("")).toBe("sideboard");
    expect(besideOf("oathbreaker")).toBe("sideboard");
  });
});

// A deck being built is not legal in anything until its last card is in, so "not legal" says nothing while it is built: what is said is how far along it is, and what would still be wrong with every card in.
describe("a deck checked against the format it is built for", () => {
  it("is counted as the format counts it, its commander among the hundred, and has nothing wrong when it is legal", () => {
    expect(checkOf(commanderDeck, cards, "commander")).toEqual({
      format: "commander",
      name: "Commander",
      legal: true,
      count: 100,
      size: 100,
      problems: [],
      wrong: new Map()
    });
  });

  it("says what is wrong by the card it is wrong with, and leaves how many cards there are to the count", () => {
    const [commander] = commanderDeck.slots;
    const doubled = {
      ...commanderDeck,
      slots: [
        ...commanderDeck.slots.map((slot) =>
          slot.card["name"] === "Counterspell" ? { ...slot, quantity: 2 } : slot
        ),
        // The commander found by a search and added again, as the deck's first card.
        ...(commander === undefined
          ? []
          : [{ ...commander, section: "mainboard" }])
      ]
    };
    const check = checkOf(doubled, cards, "commander");
    expect(check?.legal).toBe(false);
    expect(check?.count).toBe(102);
    expect(check?.problems).toEqual([
      "A Commander deck can have 1 of Atraxa, Praetors' Voice, and this one has 2.",
      "A Commander deck can have 1 of Counterspell, and this one has 2."
    ]);
    expect(check?.wrong.get("Counterspell")).toBe(
      "A Commander deck can have 1 of Counterspell, and this one has 2."
    );
    expect(check?.wrong.has("Forest")).toBe(false);
  });

  it("says what is wrong with a card of two faces by its front face too, which is the name its row in the list has", () => {
    // Counterspell as it would be named were it a card that turns over, in the deck twice.
    const called = "Counterspell // Spellcounter";
    const slots = commanderDeck.slots.map((slot) =>
      slot.card["name"] === "Counterspell"
        ? { ...slot, card: { ...slot.card, name: called } }
        : slot
    );
    const doubled = {
      ...commanderDeck,
      slots: [...slots, ...slots.filter(({ card }) => card["name"] === called)]
    };
    const turned = cards.map((card) =>
      card.name === "Counterspell" ? { ...card, name: called } : card
    );
    const check = checkOf(doubled, turned, "commander");
    const said =
      "A Commander deck can have 1 of Counterspell // Spellcounter, and this one has 2.";
    expect(check?.problems).toEqual([said]);
    expect(check?.wrong.get("Counterspell")).toBe(said);
    expect(check?.wrong.get("Counterspell // Spellcounter")).toBe(said);
  });

  it("is short of a format that asks for at least so many, and not legal with only that wrong", () => {
    const check = checkOf(
      {
        ...commanderDeck,
        slots: commanderDeck.slots.filter(
          (slot) => slot.card["name"] === "Forest"
        )
      },
      cards.map((card) => ({ ...card, legalities: { modern: "legal" } })),
      "modern"
    );
    expect(check).toMatchObject({
      name: "Modern",
      legal: false,
      count: 5,
      size: 60,
      problems: []
    });
  });

  it("is no check where there is nothing to check by: no format chosen, one whose deck-building rules are not known here, and before Scryfall's cards are had, when every card would be called unknown", () => {
    expect(checkOf(commanderDeck, cards, "")).toBeUndefined();
    expect(checkOf(commanderDeck, cards, "oathbreaker")).toBeUndefined();
    expect(checkOf(commanderDeck, [], "commander")).toBeUndefined();
  });
});
