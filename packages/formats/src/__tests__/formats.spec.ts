import { describe, expect, it } from "vitest";
import {
  check,
  checkAll,
  formats,
  legalIn,
  type Card,
  type Entry
} from "../index.ts";

const everywhere = Object.fromEntries(formats.map(({ key }) => [key, "legal"]));

/** A card as Scryfall would describe it, legal everywhere unless `legalities` says otherwise. */
const card = (
  name: string,
  { legalities, ...more }: Partial<Card> = {}
): Card => ({
  name,
  type_line: "Instant",
  color_identity: [],
  legalities: { ...everywhere, ...legalities },
  ...more
});

const of = (quantity: number, facts: Card): Entry => ({
  quantity,
  name: facts.name,
  card: facts
});

const island = card("Island", { type_line: "Basic Land — Island" });

/** `count` cards that are no trouble anywhere: four each of as many spells as it takes. A sideboard's are other cards than the deck's (`called`). */
const filler = (count: number, copies = 4, called = "Spell"): Entry[] =>
  Array.from({ length: Math.ceil(count / copies) }, (_, at) =>
    of(Math.min(copies, count - at * copies), card(`${called} ${at + 1}`))
  );

const codes = (deck: Parameters<typeof check>[0], format: string): string[] =>
  checkAll(deck)
    .find((verdict) => verdict.format === format)
    ?.problems.map(({ code }) => code) ?? ["no such format"];

/** What keeps a deck this card leads, and nothing else is wrong with, out of Commander. */
const ledBy = (name: string, type: string): string[] =>
  codes(
    {
      commander: [of(1, card(name, { type_line: type }))],
      mainboard: filler(99, 1)
    },
    "commander"
  );

describe("a deck's formats", () => {
  it("names every sixty-card format for sixty cards that are legal everywhere, the narrowest pool first", () => {
    // The first format named is the one a deck is most likely built for: a Standard deck is also a Modern one, and saying Modern first would hide that.
    expect(legalIn({ mainboard: filler(60) })).toEqual([
      "standard",
      "alchemy",
      "pioneer",
      "historic",
      "modern",
      "timeless",
      "legacy",
      "vintage",
      "pauper"
    ]);
  });

  it("keeps a deck out of the one format that bans a card of it, and names the card", () => {
    const cruise = card("Treasure Cruise", {
      legalities: { modern: "banned" }
    });
    const deck = { mainboard: [...filler(56), of(4, cruise)] };

    expect(check(deck, "modern")).toMatchObject({
      legal: false,
      problems: [
        {
          code: "banned",
          card: "Treasure Cruise",
          message: "Treasure Cruise is banned in Modern."
        }
      ]
    });
    // A ban is a format's own: the deck is still what it was everywhere else.
    expect(check(deck, "pioneer").legal).toBe(true);
  });

  it("keeps a deck out of a format a card of it was never in", () => {
    const old = card("Brainstorm", { legalities: { standard: "not_legal" } });

    expect(
      codes({ mainboard: [...filler(56), of(4, old)] }, "standard")
    ).toEqual(["not-legal"]);
  });

  it("takes one copy of a restricted card, between the deck and its sideboard, and not two", () => {
    const lotus = card("Black Lotus", {
      legalities: { vintage: "restricted" }
    });

    expect(
      check({ mainboard: [...filler(59), of(1, lotus)] }, "vintage").legal
    ).toBe(true);
    expect(
      codes(
        { mainboard: [...filler(59), of(1, lotus)], sideboard: [of(1, lotus)] },
        "vintage"
      )
    ).toEqual(["restricted"]);
  });

  it("counts four of a card between the deck and its sideboard, and any number of a basic land or of a card that says so", () => {
    const opt = card("Opt");
    const rats = card("Relentless Rats", {
      oracle_text: "A deck can have any number of cards named Relentless Rats."
    });
    const dwarves = card("Seven Dwarves", {
      oracle_text: "A deck can have up to seven cards named Seven Dwarves."
    });

    expect(
      codes(
        { mainboard: [...filler(56), of(4, opt)], sideboard: [of(1, opt)] },
        "standard"
      )
    ).toEqual(["too-many-copies"]);
    expect(
      check(
        { mainboard: [of(20, island), of(33, rats), of(7, dwarves)] },
        "standard"
      ).legal
    ).toBe(true);
    expect(
      codes({ mainboard: [of(52, island), of(8, dwarves)] }, "standard")
    ).toEqual(["too-many-copies"]);
  });

  it("counts a card printed under two interchangeable names as the one card it is, and calls it what the list calls it first", () => {
    // Rule 201.3b: for deck construction, cards with interchangeable names have the same name. Scryfall gives every printing the card's one name, and a list may have the name on the printing; counted by the list's names, a deck could have eight of the card, or two in Commander.
    const greymond = card("Greymond, Avacyn's Stalwart", {
      type_line: "Legendary Creature — Human Soldier"
    });
    const rick = (quantity: number): Entry => ({
      ...of(quantity, greymond),
      name: "Rick, Steadfast Leader"
    });

    expect(
      check({ mainboard: [...filler(56), rick(2), of(2, greymond)] }, "legacy")
        .legal
    ).toBe(true);
    expect(
      check(
        { mainboard: [...filler(57), rick(3)], sideboard: [of(2, greymond)] },
        "legacy"
      ).problems
    ).toMatchObject([
      { code: "too-many-copies", card: "Rick, Steadfast Leader" }
    ]);
    expect(
      codes(
        {
          commander: [of(1, greymond)],
          mainboard: [...filler(98, 1), rick(1)]
        },
        "commander"
      )
    ).toEqual(["too-many-copies"]);
  });

  it("takes what one line of a list knows of a card for its other lines of the same name", () => {
    // A double-faced card's own name is both its faces', and a list may say only the front one: the line with no card data is still of that card, and is not a card nobody knows.
    const fable = card(
      "Fable of the Mirror-Breaker // Reflection of Kiki-Jiki"
    );
    const called = "Fable of the Mirror-Breaker";

    expect(
      codes(
        {
          mainboard: [...filler(58), { quantity: 2, name: called }],
          sideboard: [{ quantity: 3, name: called, card: fable }]
        },
        "modern"
      )
    ).toEqual(["too-many-copies"]);
  });

  it("wants sixty cards and no more than fifteen beside them, the companion among the fifteen", () => {
    const companion = [of(1, card("Lurrus of the Dream-Den"))];

    expect(codes({ mainboard: filler(59) }, "standard")).toEqual(["deck-size"]);
    expect(
      check(
        {
          mainboard: filler(60),
          sideboard: filler(14, 4, "Answer"),
          companion
        },
        "standard"
      ).legal
    ).toBe(true);
    expect(
      codes(
        {
          mainboard: filler(60),
          sideboard: filler(15, 4, "Answer"),
          companion
        },
        "standard"
      )
    ).toEqual(["sideboard-size"]);
  });

  it("wants a commander deck to be a hundred cards with its commander, one of each, in the commander's colours", () => {
    const niv = card("Niv-Mizzet, Parun", {
      type_line: "Legendary Creature — Dragon Wizard",
      color_identity: ["U", "R"]
    });
    const commander = [of(1, niv)];
    const growth = card("Rampant Growth", { color_identity: ["G"] });

    expect(
      legalIn({ commander, mainboard: [...filler(79, 1), of(20, island)] })
    ).toEqual(["brawl", "commander"]);
    // Ninety-nine is the number that is easy to miss by one, either way.
    expect(
      codes(
        { commander, mainboard: [...filler(80, 1), of(20, island)] },
        "commander"
      )
    ).toEqual(["deck-size"]);
    expect(
      codes(
        {
          commander,
          mainboard: [...filler(77, 1), of(2, card("Opt")), of(20, island)]
        },
        "commander"
      )
    ).toEqual(["too-many-copies"]);
    expect(
      codes(
        {
          commander,
          mainboard: [...filler(78, 1), of(1, growth), of(20, island)]
        },
        "commander"
      )
    ).toEqual(["colour-identity"]);
    // What a list keeps beside a commander deck is not played, so it is not judged.
    expect(
      check(
        {
          commander,
          mainboard: [...filler(79, 1), of(20, island)],
          sideboard: [of(3, growth)]
        },
        "commander"
      ).legal
    ).toBe(true);
  });

  it("does not take a card that is not legendary for a commander, or a deck with no commander for a commander deck", () => {
    const bear = card("Grizzly Bears", { type_line: "Creature — Bear" });

    expect(
      codes({ commander: [of(1, bear)], mainboard: filler(99, 1) }, "commander")
    ).toEqual(["not-a-commander"]);
    expect(codes({ mainboard: filler(100, 1) }, "commander")).toEqual([
      "no-commander"
    ]);
  });

  it("takes a double-faced card for a commander by its front face, which is all of it a deck has", () => {
    // Rule 712.6a: anywhere but on the battlefield and the stack, a double-faced card has only its front face's characteristics. A battle that turns into a legendary creature is not legendary when the deck is built.
    expect(
      ledBy(
        "Invasion of Fiora // Marchesa, Resolute Monarch",
        "Battle — Siege // Legendary Creature — Human Noble"
      )
    ).toEqual(["not-a-commander"]);
    expect(
      ledBy(
        "Nicol Bolas, the Ravager // Nicol Bolas, the Arisen",
        "Legendary Creature — Elder Dragon // Legendary Planeswalker — Bolas"
      )
    ).toEqual([]);
  });

  it("does not take a deck with a commander for a sixty-card format", () => {
    const leader = card("Niv-Mizzet, Parun", {
      type_line: "Legendary Creature — Dragon Wizard"
    });

    expect(
      codes({ commander: [of(1, leader)], mainboard: filler(60) }, "standard")
    ).toEqual(["unexpected-commander"]);
  });

  it("answers for no format when it does not know a card, and says which", () => {
    // A deck with a card nobody can vouch for is not shown as legal anywhere: a wrong yes is worse than a no that says why.
    const deck = {
      mainboard: [...filler(56), { quantity: 4, name: "Mystery Card" }]
    };

    expect(legalIn(deck)).toEqual([]);
    expect(check(deck, "legacy").problems).toEqual([
      {
        code: "unknown-card",
        card: "Mystery Card",
        message:
          "Mystery Card is not a card Scryfall knows, so nothing can be said for it."
      }
    ]);
  });
});
