import { describe, expect, it } from "vitest";
import {
  addressOf,
  answerOf,
  askedOf,
  coloured,
  coloursOf,
  EVERYTHING,
  folded,
  matchOf,
  narrowed,
  PAGE,
  termsOf,
  type Asked
} from "../browse.ts";
import type { Listed } from "../listing.ts";

// A deck of the list. What is not said of it is what most decks here are: sixty cards, legal in Modern, of one account.
const deck = (
  name: string,
  {
    at = 0,
    colours = [],
    formats = ["modern"],
    plays = [],
    handle = "alice.test",
    did = "did:plc:alice"
  }: Partial<Listed> = {}
): Listed => ({
  did,
  ...(handle === "" ? {} : { handle }),
  rkey: name.toLowerCase().replaceAll(" ", "-"),
  cid: `cid-${name}`,
  name,
  cards: 60,
  at,
  colours,
  format: "Modern",
  formats,
  plays
});

const phoenix = deck("Izzet Phoenix", {
  at: 30,
  colours: ["U", "R"],
  formats: ["pioneer", "modern"],
  plays: ["Arclight Phoenix", "Lightning Bolt", "Opt", "Steam Vents"]
});
const burn = deck("Friday night", {
  at: 20,
  colours: ["R"],
  plays: ["Lightning Bolt", "Boltwave", "Goblin Guide", "Mountain"],
  handle: "bob.example",
  did: "did:plc:bob"
});
const elves = deck("elves", {
  at: 10,
  colours: ["G"],
  formats: ["modern", "legacy"],
  plays: ["Llanowar Elves", "Forest"]
});
const karn = deck("Artifacts", {
  at: 5,
  colours: [],
  formats: ["vintage"],
  plays: ["Sol Ring", "Lim-Dûl's Vault"],
  handle: ""
});
const all = [elves, karn, phoenix, burn];

const asking = (asked: Partial<Asked>): Asked => ({ ...EVERYTHING, ...asked });
const names = (asked: Partial<Asked>): string[] =>
  answerOf(all, asking(asked)).decks.map(({ name }) => name);

describe("what an address asks of the list", () => {
  it("is every deck, the newest first, where it asks for nothing", () => {
    expect(askedOf({})).toEqual(EVERYTHING);
    expect(names({})).toEqual([
      "Izzet Phoenix",
      "Friday night",
      "elves",
      "Artifacts"
    ]);
  });

  it("is read from its query, and whatever of it the list cannot be asked is taken as not asked", () => {
    // An address is what anyone types or a link carries, and the page that answers it is the list. A format there is none of, an order there is none of or a count that is no count must not be an error page, nor an empty list that says no deck is legal in "moden".
    expect(
      askedOf({
        q: "  bolt ",
        format: "modern",
        c: "ru",
        only: "1",
        sort: "name",
        shown: "120"
      })
    ).toEqual({
      q: "bolt",
      format: "modern",
      // In Magic's order, however the address had them.
      colours: ["U", "R"],
      only: true,
      sort: "name",
      shown: 120
    });
    expect(
      askedOf({
        format: "moden",
        c: "xyz",
        only: "yes",
        sort: "best",
        shown: "-3"
      })
    ).toEqual(EVERYTHING);
    expect(askedOf({ shown: "61.5" }).shown).toBe(PAGE);
    // Nor may an address ask for more than a page can be made of: the list is searched and drawn by a Worker with a hundredth of a second to do it in.
    expect(askedOf({ shown: "1000000" }).shown).toBe(600);
    expect(askedOf({ q: "x".repeat(500) }).q).toHaveLength(200);
  });

  it("has one address for one search, and the list's own for a search for nothing", () => {
    // The address is what is shared, kept and said to be the page's own (its canonical link): the same search spelt two ways would be two pages to whatever follows links.
    expect(addressOf(EVERYTHING)).toBe("/decks");
    expect(addressOf({})).toBe("/decks");
    const asked = askedOf({ sort: "name", c: "RU", q: "bolt", only: "1" });
    expect(addressOf(asked)).toBe("/decks?q=bolt&c=ur&only=1&sort=name");
    // And an address leads back to what made it.
    expect(
      askedOf(
        Object.fromEntries(new URLSearchParams(addressOf(asked).slice(7)))
      )
    ).toEqual(asked);
    // "Only these" is of the colours chosen: with none, or with no colour at all, it says nothing and is not in the address.
    expect(addressOf({ only: true })).toBe("/decks");
    expect(addressOf({ only: true, colours: ["C"] })).toBe("/decks?c=c");
    expect(addressOf({ shown: PAGE * 2 })).toBe("/decks?shown=120");
  });

  it("is narrowed by words, a format or colours, and not by the order it is in", () => {
    // What the page says of the list ("3 of 40 decks", and the way back to all of them) is said only of a list something was left out of.
    expect(narrowed(asking({ sort: "name", shown: 120 }))).toBe(false);
    expect(narrowed(asking({ q: "bolt" }))).toBe(true);
    expect(narrowed(asking({ format: "modern" }))).toBe(true);
    expect(narrowed(asking({ colours: ["C"] }))).toBe(true);
  });
});

describe("the colours a deck is asked for by", () => {
  it("are each once, in Magic's order, whatever was asked", () => {
    expect(coloursOf("gwGx")).toEqual(["W", "G"]);
    expect(coloursOf("")).toEqual([]);
  });

  it("are a colour or no colour, whichever was asked for last", () => {
    // A deck has colours or has none, so a search for both finds nothing. The page's buttons are ticked one at a time: ticking a colour after colourless means the colour, and colourless after a colour means colourless.
    expect(coloursOf("cu")).toEqual(["U"]);
    expect(coloursOf("urc")).toEqual(["C"]);
    expect(coloursOf("c")).toEqual(["C"]);
  });

  it("find the decks that have all of them, and with only, no other", () => {
    // "Blue and red" asks for the decks with both in them, which a four-colour deck is one of; "only these" asks for Izzet.
    const four = { colours: ["W", "U", "B", "R"] };
    expect(coloured(four, ["U", "R"], false)).toBe(true);
    expect(coloured(four, ["U", "R"], true)).toBe(false);
    expect(coloured(phoenix, ["U", "R"], true)).toBe(true);
    expect(coloured(phoenix, ["U", "G"], false)).toBe(false);
    expect(coloured(phoenix, [], true)).toBe(true);
    // A deck of no colour is found by asking for none, and by nothing else.
    expect(coloured(karn, ["C"], false)).toBe(true);
    expect(coloured(phoenix, ["C"], false)).toBe(false);
    expect(names({ colours: ["R"] })).toEqual([
      "Izzet Phoenix",
      "Friday night"
    ]);
    expect(names({ colours: ["R"], only: true })).toEqual(["Friday night"]);
    expect(names({ colours: ["C"] })).toEqual(["Artifacts"]);
  });
});

describe("the words searched for", () => {
  it("are read without case, accents or the kind of apostrophe", () => {
    // A card's name is typed as a keyboard types it, and found as Scryfall spells it.
    expect(folded("Lim-Dûl’s Vault")).toBe("lim-dul's vault");
    expect(names({ q: "lim-dul's" })).toEqual(["Artifacts"]);
    expect(names({ q: "ELVES" })).toEqual(["elves"]);
  });

  it("are each a word, and what is between quotation marks is one", () => {
    expect(termsOf('  Bolt "sol ring"  guide ')).toEqual([
      "bolt",
      "sol ring",
      "guide"
    ]);
    // A mark not yet closed is someone still typing, whose words so far are searched for.
    expect(termsOf('"sol ri')).toEqual(["sol ri"]);
    expect(termsOf('""')).toEqual([]);
    expect(termsOf("")).toEqual([]);
  });

  it("are looked for in a deck's name, in whose it is and in the cards it plays, and all of them must be found", () => {
    expect(names({ q: "phoenix" })).toEqual(["Izzet Phoenix"]);
    // By its owner, with the @ a handle is written with or without it.
    expect(names({ q: "bob.example" })).toEqual(["Friday night"]);
    expect(names({ q: "@bob" })).toEqual(["Friday night"]);
    // An account with no handle is found by its DID, which is what its tile says.
    expect(names({ q: "did:plc:alice" })).toContain("Artifacts");
    // By a card: both decks that play it, whatever they are called.
    expect(names({ q: "lightning bolt" })).toEqual([
      "Izzet Phoenix",
      "Friday night"
    ]);
    // Every word: one in the name and one among the cards is a deck found, and a word found nowhere is a deck not found.
    expect(names({ q: "izzet opt" })).toEqual(["Izzet Phoenix"]);
    expect(names({ q: "izzet goblin" })).toEqual([]);
    // Words apart are found apart; quoted, together.
    expect(names({ q: "bolt lightning" })).toHaveLength(2);
    expect(names({ q: '"bolt lightning"' })).toEqual([]);
  });

  it("say which cards they found in a deck, where its name did not have them", () => {
    // A deck called "Friday night" in a search for a card says nothing of why it is there. Its tile says the card. A deck found by its own name needs no saying.
    expect(matchOf(burn, ["goblin"])).toEqual(["Goblin Guide"]);
    expect(matchOf(phoenix, ["phoenix"])).toEqual([]);
    expect(matchOf(phoenix, ["izzet", "opt"])).toEqual(["Opt"]);
    // The card the word is most of, where it is in more than one.
    expect(matchOf(burn, ["bolt"])).toEqual(["Boltwave"]);
    expect(matchOf(phoenix, ["bolt"])).toEqual(["Lightning Bolt"]);
    expect(matchOf(burn, ["nothing"])).toBeUndefined();
    // No more than a tile has a line for, and each once.
    expect(
      matchOf(burn, ["bolt", "goblin", "guide", "mountain", "lightning"])
    ).toEqual(["Boltwave", "Goblin Guide", "Mountain"]);
    const [found] = answerOf(all, asking({ q: "goblin" })).decks;
    expect(found?.matched).toEqual(["Goblin Guide"]);
    expect(answerOf(all, asking({ q: "phoenix" })).decks[0]).not.toHaveProperty(
      "matched"
    );
  });
});

describe("what a search is answered with", () => {
  it("is the decks legal in the format asked for, whichever of their formats that is", () => {
    // A deck legal in Pioneer is legal in Modern too, and is a Modern deck to whoever is looking for one: kept by the first format it is legal in alone, the list would hide it from them.
    expect(names({ format: "modern" })).toEqual([
      "Izzet Phoenix",
      "Friday night",
      "elves"
    ]);
    expect(names({ format: "pioneer" })).toEqual(["Izzet Phoenix"]);
    expect(names({ format: "standard" })).toEqual([]);
  });

  it("counts the decks of each format among those the rest of the search finds", () => {
    // The formats offered are those with something to see, each with how many: of the search as it is, so that a format said to have three decks shows three when it is chosen.
    const {
      formats,
      total,
      all: every
    } = answerOf(all, asking({ format: "legacy", colours: ["R"] }));
    expect(total).toBe(0);
    expect(every).toBe(4);
    expect(formats).toEqual([
      { key: "pioneer", name: "Pioneer", count: 1 },
      { key: "modern", name: "Modern", count: 2 },
      // The one asked for is among them though it has none, so that what was chosen is there to be seen chosen.
      { key: "legacy", name: "Legacy", count: 0 }
    ]);
    expect(
      answerOf(all, EVERYTHING).formats.map(({ key, count }) => [key, count])
    ).toEqual([
      ["pioneer", 1],
      ["modern", 3],
      ["legacy", 1],
      ["vintage", 1]
    ]);
  });

  it("is in the order asked for", () => {
    // By name as a person reads names: "elves" is not after every name with a capital.
    expect(names({ sort: "name" })).toEqual([
      "Artifacts",
      "elves",
      "Friday night",
      "Izzet Phoenix"
    ]);
    // Two of one name, the newer first.
    const twins = [deck("Twin", { at: 1 }), { ...deck("twin", { at: 2 }) }];
    expect(
      answerOf(twins, asking({ sort: "name" })).decks.map(({ at }) => at)
    ).toEqual([2, 1]);
  });

  it("puts the best rated first by what many people say of a deck, and not by what one does", () => {
    const rated = (
      name: string,
      count: number,
      sum: number,
      at = 0
    ): Listed => ({
      ...deck(name, {
        at,
        formats: name === "Disliked" ? ["legacy"] : ["modern"]
      }),
      rated: { count, sum }
    });
    const decks = [
      deck("Unrated and old", { at: 1 }),
      // One person's five stars, three people's four and two thirds, forty people's four and a third, twenty people's two and a half.
      rated("One fan", 1, 10),
      rated("Disliked", 20, 100),
      rated("Well liked", 40, 344),
      deck("Unrated and new", { at: 2 }),
      rated("A few fans", 3, 28)
    ];
    const order = (asked: Partial<Asked>): string[] =>
      answerOf(decks, asking({ sort: "rated", ...asked })).decks.map(
        ({ name }) => name
      );

    // By the mean alone the one fan's deck would be first and the forty's third.
    expect(order({})).toEqual([
      "Well liked",
      "A few fans",
      "One fan",
      "Disliked",
      // Those nobody has rated are not below a deck people rated badly for any reason of theirs: they come after, the newest first.
      "Unrated and new",
      "Unrated and old"
    ]);
    // What a deck's ratings are weighed against is the ratings of every deck there is, and not of the decks a search happens to find: the same three decks are in the same order with the fourth filtered away.
    expect(order({ format: "modern" }).slice(0, 3)).toEqual([
      "Well liked",
      "A few fans",
      "One fan"
    ]);
    // Two that stand the same, the newer first.
    expect(
      answerOf(
        [rated("Older", 2, 16, 1), rated("Newer", 2, 16, 2)],
        asking({ sort: "rated" })
      ).decks.map(({ name }) => name)
    ).toEqual(["Newer", "Older"]);
  });

  it("shows as many as were asked for, and says how many there are", () => {
    const many = Array.from({ length: PAGE + 5 }, (_, at) =>
      deck(`Deck ${at}`, { at })
    );
    const first = answerOf(many, EVERYTHING);
    expect(first.decks).toHaveLength(PAGE);
    expect(first.total).toBe(PAGE + 5);
    // The newest are the first page, and the rest are there for the asking.
    expect(first.decks[0]?.name).toBe(`Deck ${PAGE + 4}`);
    expect(answerOf(many, asking({ shown: PAGE * 2 })).decks).toHaveLength(
      PAGE + 5
    );
  });

  it("leaves the list as it was", () => {
    // The list is kept by the object that answers every search of it: one that put it in another order would give the next search a list in that order.
    answerOf(all, asking({ sort: "name", q: "bolt" }));
    answerOf(all, asking({ sort: "name" }));
    // As it was made at the top of this file, whatever the searches before this one asked.
    expect(all.map(({ name }) => name)).toEqual([
      "elves",
      "Artifacts",
      "Izzet Phoenix",
      "Friday night"
    ]);
    expect(phoenix).not.toHaveProperty("matched");
  });
});
