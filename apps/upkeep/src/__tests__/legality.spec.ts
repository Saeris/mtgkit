import { describe, expect, it } from "vite-plus/test";
import {
  besideOf,
  checkOf,
  declaredFirst,
  declaredOf,
  legalityOf,
  playedIn
} from "../legality.ts";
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

// Why a deck is not legal in a format is read in a small card beside the formats it is legal in. A deck is most often kept out of a format by many cards for one reason, so the reasons are given by kind with their cards, and not as a sentence a card.
describe("a deck against every format", () => {
  const [commander] = commanderDeck.slots;
  const all = legalityOf(commanderDeck, cards);
  const of = (format: string): (typeof all)[number] | undefined =>
    all.find((one) => one.format === format);

  it("has nothing keeping it out of a format it is legal in", () => {
    expect(of("commander")).toEqual({
      format: "commander",
      name: "Commander",
      legal: true,
      count: 0,
      shape: [],
      faults: []
    });
  });

  it("says what is wrong with the deck itself in sentences, and what is wrong with its cards as one line a kind: the first six cards, and how many more", () => {
    const modern = of("modern");
    const kept = commanderDeck.slots.length;
    // Every card is outside Modern, and the commander is one more fault: a Modern deck has none.
    expect(modern).toMatchObject({ legal: false, count: kept + 1 });
    expect(modern?.shape).toEqual([]);
    expect(modern?.faults.map(({ code }) => code)).toEqual([
      "unexpected-commander",
      "not-legal"
    ]);
    const [named, outside] = modern?.faults ?? [];
    expect(named).toEqual({
      code: "unexpected-commander",
      cards: [commander?.card["name"]],
      more: 0
    });
    expect(outside?.cards).toHaveLength(6);
    expect(outside?.more).toBe(kept - 6);
    // A deck of a hundred cards is short of nothing in Modern, and one of fifty-nine is: that is the deck's, and not a card's.
    const short = legalityOf(
      { ...commanderDeck, slots: commanderDeck.slots.slice(0, 20) },
      cards
    ).find((one) => one.format === "modern");
    expect(short?.shape).toEqual([
      "A Modern deck has at least 60 cards. This one has 19."
    ]);
    expect(short?.faults.map(({ code }) => code)).not.toContain("deck-size");
  });

  it("says how many of a card the deck has where how many is what is wrong, counted as the format counts them", () => {
    const doubled = {
      ...commanderDeck,
      slots: [
        ...commanderDeck.slots.map((slot) =>
          slot.card["name"] === "Counterspell" ? { ...slot, quantity: 2 } : slot
        ),
        // A Commander deck has no sideboard, so a third copy there is not one of the deck's.
        ...commanderDeck.slots
          .filter((slot) => slot.card["name"] === "Counterspell")
          .map((slot) => ({ ...slot, section: "sideboard" }))
      ]
    };
    expect(
      legalityOf(doubled, cards)
        .find((one) => one.format === "commander")
        ?.faults.find(({ code }) => code === "too-many-copies")
    ).toEqual({
      code: "too-many-copies",
      cards: ["2 Counterspell"],
      more: 0
    });
  });

  it("is nothing before Scryfall's cards are had, when every card would be called unknown", () => {
    expect(legalityOf(commanderDeck, [])).toEqual([]);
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

const keys = (formats: readonly { format: string }[]): string[] =>
  formats.map(({ format }) => format);

// A deck says which format it is for (the record's `format`), and it is then a deck of that format to everything that lists or names it: the list of everyone's decks, its tile, its page.
describe("the format a deck says it is for", () => {
  // Legal in Brawl and in Commander, as most Commander decks of new cards are.
  const both = catalogue.cards.map((card) => ({
    ...card,
    legalities: { brawl: "legal", commander: "legal", modern: "not_legal" }
  }));
  const all = legalityOf(commanderDeck, both);

  it("is the only one the deck is played in, where it is legal in it, and every one it is legal in where it does not say", () => {
    expect(keys(playedIn({ format: "commander" }, all))).toEqual(["commander"]);
    // Nothing says what a deck that does not say is for, so it is played wherever it is legal.
    expect(keys(playedIn({}, all))).toEqual(["brawl", "commander"]);
  });

  it("is played nowhere by a deck that is not legal in it, or that nothing can check", () => {
    // Legal in two others, and still not a Modern deck.
    expect(playedIn({ format: "modern" }, all)).toEqual([]);
    // No rules here say what a cube's deck is.
    expect(playedIn({ format: "cube" }, all)).toEqual([]);
    // And with no card known, nothing was checked at all.
    expect(playedIn({}, legalityOf(commanderDeck, []))).toEqual([]);
  });

  it("is named before the others, which stay in the order they were in", () => {
    const legal = all.filter((one) => one.legal);
    expect(keys(declaredFirst({ format: "commander" }, legal))).toEqual([
      "commander",
      "brawl"
    ]);
    expect(keys(declaredFirst({}, legal))).toEqual(["brawl", "commander"]);
    // One that is not among them moves nothing.
    expect(keys(declaredFirst({ format: "cube" }, legal))).toEqual([
      "brawl",
      "commander"
    ]);
  });

  it("is called what Scryfall's key for it reads as, whether or not its rules are known here, and is nothing for a deck that does not say", () => {
    expect(declaredOf({ format: "standardbrawl" })).toEqual({
      format: "standardbrawl",
      name: "Standard Brawl"
    });
    // No rules here, and still what the deck is for.
    expect(declaredOf({ format: "paupercommander" })?.name).toBe(
      "Pauper Commander"
    );
    expect(declaredOf({ format: "cube" })?.name).toBe("Cube");
    expect(declaredOf({})).toBeUndefined();
  });
});
