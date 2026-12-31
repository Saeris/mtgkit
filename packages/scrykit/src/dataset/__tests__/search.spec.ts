import { describe, expect, it } from "vitest";
import { describeQuery } from "../query.ts";
import {
  createCardSearch,
  writeSearch,
  type CardSearch,
  type SearchSource
} from "../search.ts";

const legal = { commander: "legal", standard: "not_legal", vintage: "legal" };

const source = (
  card: Partial<SearchSource> & { name: string }
): SearchSource => ({
  faces: [],
  cost: "",
  mv: 0,
  colors: [],
  identity: [],
  type: "",
  rarities: ["common"],
  legalities: legal,
  // An id of its own for each, from the end of its name, so that the ids are in another order than the names.
  id: `00000000-0000-4000-8000-${Buffer.from(card.name)
    .toString("hex")
    .padStart(12, "0")
    .slice(-12)}`,
  // And another for the card itself, in the order of the names turned round, so that a row's two ids are not told apart by luck.
  oracle: `11111111-1111-4111-8111-${Buffer.from(
    card.name.split("").toReversed().join("")
  )
    .toString("hex")
    .padStart(12, "0")
    .slice(-12)}`,
  twoSided: false,
  text: "",
  rank: undefined,
  power: [],
  toughness: [],
  loyalty: [],
  keywords: [],
  produces: [],
  layout: "normal",
  reserved: false,
  gameChanger: false,
  games: ["paper"],
  sets: ["tst"],
  year: 2020,
  ...card
});

const cards: SearchSource[] = [
  source({
    name: "Lightning Bolt",
    cost: "{R}",
    mv: 1,
    colors: ["R"],
    identity: ["R"],
    type: "Instant",
    rarities: ["common", "uncommon", "rare"],
    text: "Lightning Bolt deals 3 damage to any target.",
    rank: 12,
    games: ["paper", "mtgo"],
    sets: ["lea", "m10"],
    year: 1993
  }),
  source({
    name: "Bolt Bend",
    cost: "{3}{R}",
    mv: 4,
    colors: ["R"],
    identity: ["R"],
    type: "Instant",
    rarities: ["uncommon"],
    text: "This spell costs {3} less to cast if you control a creature with power 4 or greater.\nChange the target of target spell or ability with a single target.",
    rank: 900
  }),
  source({
    name: "Opt",
    cost: "{U}",
    mv: 1,
    colors: ["U"],
    identity: ["U"],
    type: "Instant",
    legalities: { ...legal, standard: "legal" },
    text: "Scry 1. (Look at the top card of your library. You may put that card on the bottom.)\nDraw a card.",
    rank: 300,
    keywords: ["Scry"],
    games: ["paper", "arena", "mtgo"],
    sets: ["inv", "dom"],
    year: 2000
  }),
  source({
    name: "Adaptive Automaton",
    cost: "{3}",
    mv: 3,
    type: "Artifact Creature — Construct",
    rarities: ["rare"],
    rank: 250,
    power: ["2"],
    toughness: ["2"],
    sets: ["m12"],
    year: 2011
  }),
  source({
    name: "Optimistic Scavenger",
    cost: "{W}",
    mv: 1,
    colors: ["W"],
    identity: ["W"],
    type: "Enchantment Creature — Human Scout",
    rarities: ["uncommon"],
    rank: 100,
    power: ["1"],
    toughness: ["1"],
    keywords: ["Eerie"],
    games: ["paper", "arena", "mtgo"],
    sets: ["dsk"],
    year: 2024
  }),
  source({
    name: "Sol Ring",
    cost: "{1}",
    mv: 1,
    type: "Artifact",
    rarities: ["uncommon", "mythic"],
    legalities: { ...legal, vintage: "restricted" },
    text: "{T}: Add {C}{C}.",
    rank: 1,
    produces: ["C"],
    sets: ["lea", "c21"],
    year: 1993
  }),
  source({
    name: "Lim-Dûl's Vault",
    cost: "{U}{B}",
    mv: 2,
    colors: ["U", "B"],
    identity: ["U", "B"],
    type: "Instant",
    rarities: ["uncommon"],
    rank: 4000,
    sets: ["all"],
    year: 1996
  }),
  source({
    name: "Kenrith, the Returned King",
    cost: "{4}{W}",
    mv: 5,
    colors: ["W"],
    identity: ["W", "U", "B", "R", "G"],
    type: "Legendary Creature — Human Noble",
    rarities: ["mythic"],
    rank: 700,
    power: ["5"],
    toughness: ["5"],
    games: ["paper", "arena", "mtgo"],
    sets: ["eld"],
    year: 2019
  }),
  source({
    name: "Delver of Secrets // Insectile Aberration",
    faces: ["Delver of Secrets", "Insectile Aberration"],
    cost: "{U}",
    mv: 1,
    colors: ["U"],
    identity: ["U"],
    type: "Creature — Human Wizard // Creature — Human Insect",
    twoSided: true,
    text: "At the beginning of your upkeep, look at the top card of your library. If an instant or sorcery card is revealed this way, transform Delver of Secrets.\nFlying",
    power: ["1", "3"],
    toughness: ["1", "2"],
    keywords: ["Flying", "Transform"],
    layout: "transform",
    sets: ["isd"],
    year: 2011
  }),
  source({
    name: "Lutri, the Spellchaser",
    cost: "{1}{U/R}{U/R}",
    mv: 3,
    colors: ["U", "R"],
    identity: ["U", "R"],
    type: "Legendary Creature — Elemental Otter",
    rarities: ["rare"],
    legalities: { ...legal, commander: "banned" },
    rank: 5000,
    power: ["3"],
    toughness: ["2"],
    keywords: ["Companion", "Flash"],
    games: ["paper", "arena", "mtgo"],
    sets: ["iko"],
    year: 2020
  })
];

const text = (part: string | Uint8Array): string =>
  typeof part === "string" ? part : new TextDecoder().decode(part);

const bytes = (part: string | Uint8Array): Uint8Array =>
  typeof part === "string" ? new TextEncoder().encode(part) : part;

const reader = (
  leave: { text?: true; rank?: true; more?: true } = {},
  of: SearchSource[] = cards
): CardSearch => {
  const parts = writeSearch(of);
  return createCardSearch({
    cards: text(parts.cards),
    ids: bytes(parts.ids),
    ...(leave.rank ? {} : { rank: text(parts.rank) }),
    ...(leave.text ? {} : { text: text(parts.text) }),
    ...(leave.more ? {} : { more: text(parts.more) })
  });
};

/** A land of no type but that, which says `said`. */
const plain = (name: string, said: string): SearchSource =>
  source({ name, type: "Land", text: said });

const found = (
  search: CardSearch,
  query: string,
  sort?: "name" | "mv" | "color"
): string[] =>
  search
    .search(query, sort === undefined ? {} : { sort })
    .rows.map((row) => search.card(row).name);

describe("the search file", () => {
  it("is the same bytes for the same cards in whatever order they were read, so that a part a day did not change is asked for by the same address", () => {
    expect(writeSearch(cards.toReversed())).toEqual(writeSearch(cards));
  });

  it("gives back each card as it was written, with the id of the printing whose picture stands for it", () => {
    const search = reader();
    const [row = -1] = search.search('!"lightning bolt"').rows;

    expect(search.cards).toBe(cards.length);
    expect(search.card(row)).toEqual({
      row,
      name: "Lightning Bolt",
      cost: "{R}",
      mv: 1,
      colors: "R",
      identity: "R",
      type: "Instant",
      rarities: "cur",
      twoSided: false,
      id: cards[0]?.id
    });
    expect(search.card(search.search("delver").rows[0] ?? -1).twoSided).toBe(
      true
    );
  });

  it("gives a card its Oracle id once the part with them is read, and none before, so that a page reads those bytes only where it names a card by it", () => {
    const parts = writeSearch(cards);
    const [row = -1] = reader().search('!"lightning bolt"').rows;

    expect(reader().card(row)).not.toHaveProperty("oracle");
    expect(
      createCardSearch({
        cards: text(parts.cards),
        oracles: bytes(parts.oracles)
      }).card(row)
    ).toMatchObject({ name: "Lightning Bolt", oracle: cards[0]?.oracle });
    // Not the printing's id, which the same row has in another part.
    expect(cards[0]?.oracle).not.toBe(cards[0]?.id);
  });

  it("refuses a card with no Oracle id, which could then be named by no address of its own", () => {
    expect(() => writeSearch([source({ name: "Opt", oracle: "" })])).toThrow(
      "Opt has no Oracle id"
    );
  });

  it("refuses parts that are not of one generation, whose rows would name other cards than the search found", () => {
    const parts = writeSearch(cards);
    const fewer = writeSearch(cards.slice(1));

    expect(() =>
      createCardSearch({
        cards: text(parts.cards),
        oracles: bytes(fewer.oracles)
      })
    ).toThrow("not of one generation");

    expect(() =>
      createCardSearch({ cards: text(parts.cards), ids: bytes(fewer.ids) })
    ).toThrow("not of one generation");
    expect(() =>
      createCardSearch({ cards: text(parts.cards), text: text(fewer.text) })
    ).toThrow("not of one generation");
    expect(() =>
      createCardSearch({ cards: text(parts.cards), more: text(fewer.more) })
    ).toThrow("not of one generation");
  });

  it("finds each column of the part fewer searches read by the name its first line gives it, so that a column added later, or moved, is no other layout to a reader that has gone out", () => {
    const parts = writeSearch(cards);
    const [head = "", ...rows] = text(parts.more).trimEnd().split("\n");
    const { columns }: { columns: string[] } = JSON.parse(head);
    const moved = [
      JSON.stringify({ columns: ["later", ...columns.toReversed()] }),
      ...rows.map((row) => ["?", ...row.split("\t").toReversed()].join("\t"))
    ].join("\n");
    const search = createCardSearch({
      cards: text(parts.cards),
      more: `${moved}\n`
    });

    expect(found(search, "pow>tou kw:flying set:isd year=2011")).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
  });

  // A card of two faces is called by its front in a list, in talk and on its own picture, so that is what is typed after the `!`: an exact name that only the two names together answered found nothing for the name anyone knows it by.
  it("finds a card of two faces by the exact name of either face, as by both together", () => {
    const search = reader();
    const delver = ["Delver of Secrets // Insectile Aberration"];

    expect(found(search, '!"Delver of Secrets"')).toEqual(delver);
    expect(found(search, '!"insectile aberration"')).toEqual(delver);
    expect(
      found(search, '!"Delver of Secrets // Insectile Aberration"')
    ).toEqual(delver);
    // Exactly, still: part of a face's name is not the face's name.
    expect(found(search, "!delver")).toEqual([]);
    // And turned away by either, as it is found by either.
    expect(found(search, '-!"Delver of Secrets" kw:flying set:isd')).toEqual(
      []
    );
  });

  it("lists the words of its cards' type lines, the one most cards have first and a card of two faces counted once, which is the order a search by type is finished in", () => {
    expect(reader().types.slice(0, 5)).toEqual([
      "creature",
      "instant",
      "human",
      "artifact",
      "legendary"
    ]);
    expect(reader().types).not.toContain("—");
    expect(reader().types).not.toContain("//");
  });

  it("lists the keyword abilities its cards have, the one most cards have first, which is the order a search by keyword is finished in, and none while the part that has them is not given", () => {
    const flyers = reader({}, [
      ...cards,
      source({ name: "Wind Drake", keywords: ["Flying"] })
    ]);
    expect(flyers.keywords).toEqual([
      "flying",
      "companion",
      "eerie",
      "flash",
      "scry",
      "transform"
    ]);
    expect(reader({ more: true }).keywords).toEqual([]);
  });

  it("refuses a file laid out another way than it reads", () => {
    expect(() =>
      createCardSearch({ cards: `${JSON.stringify({ format: 2 })}\n` })
    ).toThrow("format 2");
  });
});

// A name typed in a hurry has a letter missing or two the wrong way round, and a search that takes each word as it is finds nothing for it, which reads as "no such card". The search says how it would be spelt to find something, and whoever asked decides what to do with that.
describe("a search that finds nothing as it is spelt", () => {
  it("is spelt again as the cards spell it: a letter left out, two swapped, or a word still being typed with a slip in it", () => {
    const search = reader();
    expect(search.respell("lightnig bolt")).toBe("lightning bolt");
    expect(search.respell("Lightning Blot")).toBe("Lightning bolt");
    expect(search.respell("optimstic scavenger")).toBe("optimistic scavenger");
    // Not yet the whole word, and already wrong: it is finished as the word it was begun as.
    expect(search.respell("ligthn bolt")).toBe("lightning bolt");
    // As near Sol Ring's word as Kenrith, the Returned King's: the card more decks play is the likelier meant.
    expect(search.respell("ying")).toBe("ring");
    // A basic land is counted in no deck, so by how much it is played Swamp comes last: the word that is a card's whole name is taken before a word of a more played card's.
    const lands = reader({}, [
      source({ name: "Crib Swap", rank: 3 }),
      source({ name: "Swamp" })
    ]);
    expect(lands.respell("swmap")).toBe("swamp");
    // Two words that are each in some card's name and together in none: one of them was meant as another.
    expect(search.respell("returned ring")).toBe("returned king");
  });

  it("leaves the rest of the search as it was written, and finds something within what it is searched within, or offers nothing", () => {
    const search = reader();
    expect(search.respell("lightnig t:instant mv<=2")).toBe(
      "lightning t:instant mv<=2"
    );
    expect(search.respell("lightnig", { within: "c:r" })).toBe("lightning");
    // The only card the word is near is red: within blue, spelling it right finds nothing either.
    expect(search.respell("lightnig", { within: "c:u" })).toBeUndefined();
    expect(search.respell("lightnig mv>=5")).toBeUndefined();
  });

  it("leaves alone a word that is spelt as a card spells it, when the search found nothing for another reason: a card of another colour, or one the list searched does not hold, is not a slip of the hand", () => {
    const search = reader();
    // Sol Ring has the word, and is no creature: it is not the King that was meant.
    expect(search.respell("ring t:creature")).toBeUndefined();
    // Nor where the ring is not in the deck being looked through, though a king is.
    expect(
      search.respell("ring", { among: ["Kenrith, the Returned King", "Opt"] })
    ).toBeUndefined();
    // A word no name has is still a slip, and is still spelt again among the list's cards.
    expect(
      search.respell("kign", { among: ["Kenrith, the Returned King", "Opt"] })
    ).toBe("king");
    // A list given as something read once is read once, however many spellings are tried.
    expect(
      search.respell("lightnig", {
        among: new Set(["Lightning Bolt"]).values()
      })
    ).toBe("lightning");
  });

  it("finds no card for a name of a list that has no letters to compare, which a card named with a blank would otherwise be", () => {
    const blank = reader({}, [
      source({ name: "_____", type: "Creature" }),
      source({ name: "Opt", type: "Instant" })
    ]);
    const named = (names: string[]): string[] =>
      blank
        .search("", { among: names, sort: "name" })
        .rows.map((row) => blank.card(row).name);
    expect(named(["", "???", "稲妻"])).toEqual([]);
    // By its own name it is still found.
    expect(named(["_____"])).toEqual(["_____"]);
  });

  it("is written again with the values of its terms put right too, which are a slip as often as a name is and find nothing just the same", () => {
    const search = reader();
    expect(search.respell("t:instnat bolt")).toBe("t:instant bolt");
    expect(search.respell("mv=1 (t:instnat or t:sorcery)")).toBe(
      "mv=1 (t:instant or t:sorcery)"
    );
    // With the names, where both have slips.
    expect(search.respell("lightnig t:instnat")).toBe("lightning t:instant");
    // Only where it then finds something: put right, this one asks for an instant that costs nine.
    expect(search.respell("t:instnat mv>=9")).toBeUndefined();
    // And only what is a slip from a value: the start of one finds what it begins.
    expect(search.search("t:inst bolt").rows).not.toEqual([]);
    expect(search.respell("t:inst bolt")).toBeUndefined();
    const flyers = reader({}, [
      ...cards,
      source({ name: "Wind Drake", keywords: ["Flying"] })
    ]);
    expect(flyers.respell("kw:flyng")).toBe("kw:flying");
  });

  it("offers nothing where there is nothing to put right: a search that finds cards, one with no name in it, a word near no card's, and a word too short to be near only a few", () => {
    const search = reader();
    expect(search.respell("bolt")).toBeUndefined();
    expect(search.respell("t:goblin")).toBeUndefined();
    expect(search.respell("xyzzyq")).toBeUndefined();
    expect(search.respell("opx")).toBeUndefined();
    // A name asked for exactly, or turned away, is not a slip to put right.
    expect(search.respell('!"lightnig bolt"')).toBeUndefined();
    expect(search.respell("-lightnig t:goblin")).toBeUndefined();
  });
});

describe("searching", () => {
  it("answers with the cards Commander decks play most first, which is what a person typing part of a name is most likely after", () => {
    // Bolt Bend's name starts with the word, and Lightning Bolt is the card meant.
    expect(found(reader(), "bolt")).toEqual(["Lightning Bolt", "Bolt Bend"]);
    expect(found(reader(), "").slice(0, 2)).toEqual([
      "Sol Ring",
      "Lightning Bolt"
    ]);
    // A card with no rank comes after every card that has one.
    expect(found(reader(), "").at(-1)).toBe(
      "Delver of Secrets // Insectile Aberration"
    );
  });

  it("puts the card whose name the words spell before more played cards that only have them in their names", () => {
    // Optimistic Scavenger is played more than Opt, and has `opt` in its name.
    expect(found(reader(), "opt")).toEqual(["Opt", "Optimistic Scavenger"]);
  });

  it("puts the card one of whose faces the words spell before more played cards too, since a card of two faces is called by one of them as often as by both", () => {
    const split = reader({}, [
      source({ name: "Mossfire Valley", rank: 1 }),
      source({ name: "Fire // Ice", faces: ["Fire", "Ice"], rank: 2 }),
      source({ name: "Fire Diamond", rank: 3 })
    ]);
    // By how much each is played, Fire // Ice is between the two: it is first because `fire` is the whole name of its first half, and the others keep their order after it.
    expect(found(split, "fire")).toEqual([
      "Fire // Ice",
      "Mossfire Valley",
      "Fire Diamond"
    ]);
  });

  it("finds a name by its letters alone, whatever its accents, apostrophes and case", () => {
    expect(found(reader(), "lim duls")).toEqual(["Lim-Dûl's Vault"]);
  });

  it("answers by name, or by mana value, when asked to", () => {
    expect(found(reader(), "t:instant", "name")).toEqual([
      "Bolt Bend",
      "Lightning Bolt",
      "Lim-Dûl's Vault",
      "Opt"
    ]);
    expect(found(reader(), "t:instant", "mv")).toEqual([
      "Lightning Bolt",
      "Opt",
      "Lim-Dûl's Vault",
      "Bolt Bend"
    ]);
    // With no ranks read, the order is the names'.
    expect(found(reader({ rank: true }), "bolt")).toEqual([
      "Bolt Bend",
      "Lightning Bolt"
    ]);
  });

  it("takes a colour as at least that colour and an identity as at most, which is what a deck of those colours and a commander of that identity each allow", () => {
    expect(found(reader(), "c:u", "name")).toEqual([
      "Delver of Secrets // Insectile Aberration",
      "Lim-Dûl's Vault",
      "Lutri, the Spellchaser",
      "Opt"
    ]);
    // Colourless cards go in any deck, and Kenrith, white with all five in its identity, in none of two colours.
    expect(found(reader(), "id:ur", "name")).toEqual([
      "Adaptive Automaton",
      "Bolt Bend",
      "Delver of Secrets // Insectile Aberration",
      "Lightning Bolt",
      "Lutri, the Spellchaser",
      "Opt",
      "Sol Ring"
    ]);
    expect(found(reader(), "c=u t:instant")).toEqual(["Opt"]);
    expect(found(reader(), "c:c", "name")).toEqual([
      "Adaptive Automaton",
      "Sol Ring"
    ]);
    expect(found(reader(), "c:m", "name")).toEqual([
      "Lim-Dûl's Vault",
      "Lutri, the Spellchaser"
    ]);
    expect(found(reader(), "id>ur")).toEqual(["Kenrith, the Returned King"]);
  });

  it("compares mana values, and finds a rarity among any of a card's printings: a card printed at common is a common for Pauper whatever else it was printed at", () => {
    expect(found(reader(), "mv>=4", "name")).toEqual([
      "Bolt Bend",
      "Kenrith, the Returned King"
    ]);
    expect(found(reader(), "r:common t:instant", "name")).toEqual([
      "Lightning Bolt",
      "Opt"
    ]);
    expect(found(reader(), "r>=rare", "name")).toEqual([
      "Adaptive Automaton",
      "Kenrith, the Returned King",
      "Lightning Bolt",
      "Lutri, the Spellchaser",
      "Sol Ring"
    ]);
  });

  it("finds where a card may be played: a restricted card is legal, and a banned one is not", () => {
    const search = reader();

    expect(found(search, "f:standard")).toEqual(["Opt"]);
    expect(found(search, "restricted:vintage")).toEqual(["Sol Ring"]);
    expect(found(search, "f:vintage sol")).toEqual(["Sol Ring"]);
    expect(found(search, "banned:commander")).toEqual([
      "Lutri, the Spellchaser"
    ]);
    expect(found(search, "f:commander lutri")).toEqual([]);
    expect(
      search.standing(search.search("lutri").rows[0] ?? -1, "commander")
    ).toBe("b");
    expect(search.formats).toEqual(["commander", "standard", "vintage"]);
  });

  it("searches what a card says, its own name as `~`, without its reminder text, and never across two paragraphs", () => {
    const search = reader();

    expect(found(search, 'o:"~ deals 3 damage"')).toEqual(["Lightning Bolt"]);
    expect(found(search, 'o:"draw a card"')).toEqual(["Opt"]);
    // Only Opt's reminder text says so.
    expect(found(search, 'o:"top card of your library"')).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
    // A face's name is the card's too.
    expect(found(search, 'o:"transform ~"')).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
    // "greater." ends one paragraph and "Change" begins the next.
    expect(found(search, 'o:"greater. change"')).toEqual([]);
  });

  it("says which part it needs, and finds nothing, when asked what cards say before that part is read, rather than answer as if no card said it", () => {
    expect(reader({ text: true }).search("o:flying t:creature")).toMatchObject({
      rows: [],
      problems: [],
      needs: "text"
    });
    // A search that does not ask is answered without it.
    expect(found(reader({ text: true }), "t:artifact mv:1")).toEqual([
      "Sol Ring"
    ]);
  });

  it("joins, groups and turns terms round as written, and passes on what it could not read", () => {
    const search = reader();

    expect(found(search, "t:artifact or t:legendary", "name")).toEqual([
      "Adaptive Automaton",
      "Kenrith, the Returned King",
      "Lutri, the Spellchaser",
      "Sol Ring"
    ]);
    expect(found(search, "(t:artifact or t:legendary) -t:creature")).toEqual([
      "Sol Ring"
    ]);
    expect(search.search("usd>3 sol")).toMatchObject({
      rows: search.search("sol").rows,
      problems: ["`usd>` is not something this search reads."]
    });
  });

  it("compares the power and toughness of any face, and finds no card by a number it does not have: an instant's power is not less than 3", () => {
    const search = reader();

    // Delver's back is a 3/2.
    expect(found(search, "pow>=3", "name")).toEqual([
      "Delver of Secrets // Insectile Aberration",
      "Kenrith, the Returned King",
      "Lutri, the Spellchaser"
    ]);
    expect(found(search, "pow<3", "name")).toEqual([
      "Adaptive Automaton",
      "Delver of Secrets // Insectile Aberration",
      "Optimistic Scavenger"
    ]);
    // Face by face: Delver's front is a 1/1, which hits no harder than it blocks.
    expect(found(search, "pow>tou", "name")).toEqual([
      "Delver of Secrets // Insectile Aberration",
      "Lutri, the Spellchaser"
    ]);
    // Its front's power is less than its back's toughness, which no face of it is.
    expect(found(search, "pow<tou")).toEqual([]);
    expect(found(search, "tou=pow t:legendary")).toEqual([
      "Kenrith, the Returned King"
    ]);
  });

  it("finds a keyword ability by its whole name, and says so of a word that is no card's keyword, since part of one would find nothing and look like an answer", () => {
    const search = reader();

    expect(found(search, "kw:flying")).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
    expect(found(search, "keyword:FLASH")).toEqual(["Lutri, the Spellchaser"]);
    expect(search.search("kw:fly").problems[0]).toContain(
      "`fly` is not a keyword ability"
    );
  });

  it("finds where a card has been printed, in any of its printings: a game, a set, and the year of the first", () => {
    const search = reader();

    expect(found(search, "game:arena", "name")).toEqual([
      "Kenrith, the Returned King",
      "Lutri, the Spellchaser",
      "Opt",
      "Optimistic Scavenger"
    ]);
    // Opt was first printed in Invasion, and again in Dominaria.
    expect(found(search, "set:dom")).toEqual(["Opt"]);
    expect(found(search, "in:lea", "name")).toEqual([
      "Lightning Bolt",
      "Sol Ring"
    ]);
    expect(found(search, "year<2000", "name")).toEqual([
      "Lightning Bolt",
      "Lim-Dûl's Vault",
      "Sol Ring"
    ]);
    expect(search.search("set:zzz")).toMatchObject({
      rows: [],
      problems: ["No card here was printed in a set whose code is `zzz`."]
    });
  });

  it("compares a mana cost as the symbols it has: at least those asked for, unless asked for exactly", () => {
    const search = reader();

    expect(found(search, "m:{u/r}{u/r}")).toEqual(["Lutri, the Spellchaser"]);
    expect(found(search, "m:ub")).toEqual(["Lim-Dûl's Vault"]);
    // Generic mana is one number: a card that costs four of it has three.
    expect(found(search, "m:3", "name")).toEqual([
      "Adaptive Automaton",
      "Bolt Bend",
      "Kenrith, the Returned King"
    ]);
    expect(found(search, "m=r")).toEqual(["Lightning Bolt"]);
    expect(found(search, "m<=1r", "name")).toEqual([
      "Lightning Bolt",
      "Sol Ring"
    ]);
    expect(found(search, "produces:c")).toEqual(["Sol Ring"]);
  });

  it("answers what `is:` asks from what a card is: its front's type, its cost, how it is laid out, and what it says", () => {
    const search = reader();

    expect(found(search, "is:hybrid")).toEqual(["Lutri, the Spellchaser"]);
    expect(found(search, "is:transform")).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
    expect(found(search, "is:dfc")).toEqual(found(search, "is:transform"));
    expect(found(search, "is:commander", "name")).toEqual([
      "Kenrith, the Returned King",
      "Lutri, the Spellchaser"
    ]);
    expect(found(search, "is:historic", "name")).toEqual([
      "Adaptive Automaton",
      "Kenrith, the Returned King",
      "Lutri, the Spellchaser",
      "Sol Ring"
    ]);
    expect(found(search, "not:permanent", "name")).toEqual(
      found(search, "t:instant", "name")
    );

    const few = reader({}, [
      source({
        name: "Gaea's Cradle",
        type: "Legendary Land",
        text: "{T}: Add {G} for each creature you control.",
        reserved: true,
        gameChanger: true
      }),
      source({ name: "Grizzly Bears", type: "Creature — Bear" }),
      source({
        name: "Grist, the Hunger Tide",
        type: "Legendary Planeswalker — Grist",
        text: "As long as Grist, the Hunger Tide isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types.\nGrist can be your commander."
      })
    ]);
    expect(found(few, "is:reserved")).toEqual(["Gaea's Cradle"]);
    expect(found(few, "is:gamechanger")).toEqual(["Gaea's Cradle"]);
    expect(found(few, "is:vanilla")).toEqual(["Grizzly Bears"]);
    expect(found(few, "-is:spell")).toEqual(["Gaea's Cradle"]);
    // No creature, and it says it may be one's commander.
    expect(found(few, "is:commander")).toEqual(["Grist, the Hunger Tide"]);
  });

  // A mana base is searched by the names players have for its lands, which no card has printed on it: a land is of a cycle by what it says, and the lands that differ from one by a word are not of it.
  it("finds the lands of a cycle by the name players have for it, from what the land says and how many basic land types it has", () => {
    const land = (name: string, type: string, said: string): SearchSource =>
      source({ name, type, text: said });
    const lands = reader({}, [
      land("Tundra", "Land — Plains Island", "({T}: Add {W} or {U}.)"),
      land("Island", "Basic Land — Island", "({T}: Add {U}.)"),
      land(
        "Hallowed Fountain",
        "Land — Plains Island",
        "({T}: Add {W} or {U}.)\nAs this land enters, you may pay 2 life. If you don't, it enters tapped."
      ),
      land(
        "Flooded Strand",
        "Land",
        "{T}, Pay 1 life, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle."
      ),
      land(
        "Prismatic Vista",
        "Land",
        "{T}, Pay 1 life, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield, then shuffle."
      ),
      land(
        "Glacial Fortress",
        "Land",
        "This land enters tapped unless you control a Plains or an Island.\n{T}: Add {W} or {U}."
      ),
      land(
        "Seachrome Coast",
        "Land",
        "This land enters tapped unless you control two or fewer other lands.\n{T}: Add {W} or {U}."
      ),
      land(
        "Deserted Beach",
        "Land",
        "This land enters tapped unless you control two or more other lands.\n{T}: Add {W} or {U}."
      ),
      land(
        "Irrigated Farmland",
        "Land — Plains Island",
        "({T}: Add {W} or {U}.)\nThis land enters tapped.\nCycling {2} ({2}, Discard this card: Draw a card.)"
      ),
      land(
        "Raffine's Tower",
        "Land — Plains Island Swamp",
        "({T}: Add {W}, {U}, or {B}.)\nThis land enters tapped.\nCycling {3} ({3}, Discard this card: Draw a card.)"
      ),
      land(
        "Celestial Colonnade",
        "Land",
        "This land enters tapped.\n{T}: Add {W} or {U}.\n{3}{W}{U}: Until end of turn, this land becomes a 4/4 white and blue Elemental creature with flying and vigilance. It's still a land."
      ),
      source({
        name: "Rampant Growth",
        type: "Sorcery",
        text: "Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle."
      })
    ]);
    const kinds: [string, string[]][] = [
      // Two basic land types and nothing more to say: a basic has one, and the lands that came after say what they cost.
      ["dual", ["Tundra"]],
      ["shockland", ["Hallowed Fountain"]],
      // The ten that find one of two types, not the one that finds any basic.
      ["fetchland", ["Flooded Strand"]],
      ["checkland", ["Glacial Fortress"]],
      // A word apart: untapped early, and untapped late.
      ["fastland", ["Seachrome Coast"]],
      ["slowland", ["Deserted Beach"]],
      // By how many types the land has, which is what its cycling costs.
      ["bikeland", ["Irrigated Farmland"]],
      ["tricycleland", ["Raffine's Tower"]],
      ["creatureland", ["Celestial Colonnade"]]
    ];
    expect(
      Object.fromEntries(
        kinds.map(([kind]) => [kind, found(lands, `is:${kind}`)])
      )
    ).toEqual(Object.fromEntries(kinds));
    // By the other names each goes by.
    expect(found(lands, "is:triome")).toEqual(["Raffine's Tower"]);
    expect(found(lands, "is:cycleland")).toEqual(["Irrigated Farmland"]);
    expect(found(lands, "is:manland")).toEqual(["Celestial Colonnade"]);
    // Either of two, and turned round.
    expect(found(lands, "is:dual or is:shockland", "name")).toEqual([
      "Hallowed Fountain",
      "Tundra"
    ]);
    expect(found(lands, "t:plains -is:dual -is:shockland", "name")).toEqual([
      "Irrigated Farmland",
      "Raffine's Tower"
    ]);
    // Said back as a card is said to be, and asked of what cards say: before that part is read it is not answered as if no land were one.
    expect(describeQuery(lands.search("is:fetchland").query)).toBe(
      "it is a fetch land"
    );
    expect(describeQuery(lands.search("-is:triome").query)).toBe(
      "it is not a land of three types with cycling"
    );
    expect(
      reader({ text: true }, [source({ name: "Tundra", type: "Land" })]).search(
        "is:dual"
      )
    ).toMatchObject({ rows: [], needs: "text" });
  });

  // A cycle whose lands were printed years apart is not said in one way: a land that makes itself a creature says so in five, and the lands the bounce lands are named for say what happens to them where the later ten only say what to return.
  it("finds a land that becomes a creature however it says so, and the lands a bounce land is named for, and not the lands that only read alike", () => {
    const lands = reader({}, [
      plain(
        "Stalking Stones",
        "{T}: Add {C}.\n{6}: This land becomes a 3/3 Elemental artifact creature that's still a land."
      ),
      plain(
        "Crawling Barrens",
        "{T}: Add {C}.\n{4}: Put two +1/+1 counters on this land. Then you may have it become a 0/0 Elemental creature until end of turn. It's still a land."
      ),
      plain(
        "Great Hall of the Biblioplex",
        "{T}: Add {C}.\n{5}: If this land isn't a creature, it becomes a 2/4 Wizard creature with \"Whenever you cast an instant or sorcery spell, this creature gets +1/+0 until end of turn.\" It's still a land."
      ),
      // A copy of a creature is whatever that creature is, and a land that makes something else a creature stays a land.
      plain(
        "Hall of Echoes",
        "{T}: Add {C}.\n{5}: This land becomes a copy of target creature you control until end of turn."
      ),
      plain(
        "Mech Hangar",
        "{T}: Add {C}.\n{3}, {T}: Target Vehicle becomes an artifact creature until end of turn."
      ),
      plain(
        "Azorius Chancery",
        "This land enters tapped.\nWhen this land enters, return a land you control to its owner's hand.\n{T}: Add {W}{U}."
      ),
      plain(
        "Karoo",
        "This land enters tapped.\nWhen this land enters, sacrifice it unless you return an untapped Plains you control to its owner's hand.\n{T}: Add {C}{W}."
      ),
      plain(
        "Arid Archway",
        "This land enters tapped.\nWhen this land enters, return a land you control to its owner's hand. If another Desert was returned this way, surveil 1.\n{T}: Add {C}{C}."
      ),
      plain(
        "Urban Retreat",
        "This land enters tapped.\n{T}: Add {G}, {W}, or {U}.\n{2}, Return a tapped creature you control to its owner's hand: Put this card from your hand onto the battlefield. Activate only as a sorcery."
      )
    ]);
    expect(found(lands, "is:creatureland", "name")).toEqual([
      "Crawling Barrens",
      "Great Hall of the Biblioplex",
      "Stalking Stones"
    ]);
    expect(found(lands, "is:bounceland", "name")).toEqual([
      "Arid Archway",
      "Azorius Chancery",
      "Karoo"
    ]);
    // The name the cycle has from its first land finds that land.
    expect(found(lands, "is:karoo")).toContain("Karoo");
  });

  // A type half typed is found as Scryfall finds it, by the letters, which is how `t:leg` finds the legends; but an orc is not a sorcery, and whoever asks for the word is given the word.
  it("finds a type by the letters of it after `:`, and by the whole word after `=`", () => {
    const few = reader({}, [
      source({ name: "Orcish Bowmasters", type: "Creature — Orc Archer" }),
      source({ name: "Cultivate", type: "Sorcery" }),
      source({ name: "Invasion of Zendikar", type: "Battle — Siege" }),
      source({ name: "Desecrated Tomb", type: "Artifact" }),
      source({ name: "Vampire Nighthawk", type: "Creature — Vampire Bat" })
    ]);
    expect(found(few, "t:orc", "name")).toEqual([
      "Cultivate",
      "Orcish Bowmasters"
    ]);
    expect(found(few, "t=orc")).toEqual(["Orcish Bowmasters"]);
    expect(found(few, "t=bat")).toEqual(["Vampire Nighthawk"]);
    expect(found(few, "-t=orc t:orc")).toEqual(["Cultivate"]);
    // Words side by side are words of the line side by side.
    expect(found(few, 't="vampire bat"')).toEqual(["Vampire Nighthawk"]);
    expect(found(few, 't="bat vampire"')).toEqual([]);
  });

  it("finds the cards that can be a companion, and the creatures a party is made of, and a mana value by whether it is even", () => {
    const search = reader();
    expect(found(search, "is:companion")).toEqual(["Lutri, the Spellchaser"]);
    expect(found(search, "is:party")).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
    // By the ability itself and by the face a card comes into play as: flash is not companion, a land that names a wizard is no creature, and what a card turns into does not join.
    const few = reader({}, [
      source({
        name: "Yorion, Sky Nomad",
        type: "Legendary Creature — Bird Serpent",
        keywords: ["Flying", "Companion"]
      }),
      source({
        name: "Brazen Borrower",
        type: "Creature — Faerie Rogue",
        keywords: ["Flash", "Flying"]
      }),
      source({
        name: "Docent of Perfection // Final Iteration",
        type: "Creature — Insect Horror // Creature — Eldrazi Insect Wizard"
      }),
      source({ name: "Wizards' School", type: "Land — Wizard" })
    ]);
    expect(found(few, "is:companion")).toEqual(["Yorion, Sky Nomad"]);
    expect(found(few, "is:party")).toEqual(["Brazen Borrower"]);
    const even = cards
      .filter(({ mv }) => mv % 2 === 0)
      .map(({ name }) => name)
      .toSorted();
    const odd = cards
      .filter(({ mv }) => mv % 2 === 1)
      .map(({ name }) => name)
      .toSorted();
    expect(found(search, "mv:even", "name")).toEqual(even);
    expect(found(search, "mv:odd", "name")).toEqual(odd);
    expect(even.length).toBeGreaterThan(0);
    expect(odd.length).toBeGreaterThan(0);
    expect(found(search, "id:izzet t:otter")).toEqual([
      "Lutri, the Spellchaser"
    ]);
  });

  // Players have names for kinds of card that no card has printed on it, and Scryfall finds four more of them than this did. Each is told here from the cards that come nearest it, since that is where a looser reading would find too much.
  it("finds a bear, which is a 2/2 creature for two as it is cast, and a creature that has keyword abilities and nothing else", () => {
    const creature = (
      name: string,
      size: [string, string],
      said: string,
      keywords: string[] = []
    ): SearchSource =>
      source({
        name,
        type: "Creature — Bear",
        mv: 2,
        power: [size[0]],
        toughness: [size[1]],
        text: said,
        keywords
      });
    const few = reader({}, [
      creature("Grizzly Bears", ["2", "2"], ""),
      creature(
        "White Knight",
        ["2", "2"],
        "First strike, protection from black (This creature can't be blocked, targeted, dealt damage, or enchanted by anything black.)",
        ["First strike", "Protection"]
      ),
      creature("Watchwolf", ["3", "3"], ""),
      // What crews it is a creature and it is not, and what it turns into is not what was cast.
      source({
        name: "Shadowed Caravel",
        type: "Artifact — Vehicle",
        mv: 2,
        power: ["2"],
        toughness: ["2"],
        text: "Whenever a creature you control explores, put a +1/+1 counter on this Vehicle.\nCrew 2",
        keywords: ["Crew", "Explore"]
      }),
      source({
        name: "Malevolent Hermit // Benevolent Geist",
        faces: ["Malevolent Hermit", "Benevolent Geist"],
        type: "Creature — Human Wizard // Creature — Spirit Wizard",
        mv: 2,
        power: ["2", "2"],
        toughness: ["1", "2"],
        text: "{U}, Sacrifice Malevolent Hermit: Counter target noncreature spell unless its controller pays {3}.\nDisturb {2}{U}\nFlying",
        keywords: ["Disturb", "Flying"]
      }),
      source({
        name: "Sky Skiff",
        type: "Artifact — Vehicle",
        mv: 2,
        power: ["2"],
        toughness: ["3"],
        text: "Flying\nCrew 1",
        keywords: ["Crew", "Flying"]
      }),
      // A cost of Phyrexian mana is explained in a paragraph of its own, which is left empty once the reminder is taken out.
      creature(
        "Vault Skirge",
        ["1", "1"],
        "({B/P} can be paid with either {B} or 2 life.)\nFlying\nLifelink",
        ["Flying", "Lifelink"]
      ),
      // A keyword's cost in words has commas and a full stop, and one of a card that is cast small has a dash and its size.
      creature(
        "Bloodbraid Challenger",
        ["4", "3"],
        "Cascade\nHaste\nEscape—{3}{R}{G}, Exile three other cards from your graveyard.",
        ["Cascade", "Escape", "Haste"]
      ),
      creature(
        "Rust Goliath",
        ["10", "10"],
        "Prototype {3}{G}{G} — 3/5 (You may cast this spell with different mana cost, color, and size. It keeps its abilities and types.)\nReach, trample",
        ["Prototype", "Reach", "Trample"]
      ),
      // An ability word names an ability the card then spells out, and a keyword beside one that is spelt out is not all the card says.
      creature(
        "Fledgling Griffin",
        ["2", "2"],
        "Landfall — Whenever a land you control enters, this creature gains flying until end of turn.",
        ["Landfall"]
      ),
      // What it is at each level is written a line each, with no full stop and no keyword to begin it.
      creature(
        "Knight of Cliffhaven",
        ["2", "2"],
        "Level up {3} ({3}: Put a level counter on this. Level up only as a sorcery.)\nLEVEL 1-3\n2/3\nFlying\nLEVEL 4+\n4/4\nFlying, vigilance",
        ["Flying", "Level Up", "Vigilance"]
      ),
      source({
        name: "Snapsail Glider",
        type: "Artifact Creature — Construct",
        mv: 3,
        power: ["2"],
        toughness: ["2"],
        text: "Metalcraft — This creature has flying as long as you control three or more artifacts.",
        keywords: ["Metalcraft"]
      }),
      creature(
        "Stormfist Crusader",
        ["2", "2"],
        "Menace\nAt the beginning of your upkeep, each player draws a card and loses 1 life.",
        ["Menace"]
      )
    ]);
    expect(found(few, "is:bear", "name")).toEqual([
      "Fledgling Griffin",
      "Grizzly Bears",
      "Knight of Cliffhaven",
      "Stormfist Crusader",
      "White Knight"
    ]);
    expect(found(few, "is:frenchvanilla", "name")).toEqual([
      "Bloodbraid Challenger",
      "Rust Goliath",
      "Vault Skirge",
      "White Knight"
    ]);
    expect(found(few, "is:bear -is:frenchvanilla is:vanilla")).toEqual([
      "Grizzly Bears"
    ]);
  });

  it("finds a card that has modes to choose from, however it words the choosing, and one that can be one of two commanders", () => {
    const modes = reader({}, [
      source({
        name: "Kolaghan's Command",
        type: "Instant",
        text: "Choose two —\n• Return target creature card from your graveyard to your hand.\n• Target player discards a card.\n• Destroy target artifact.\n• Kolaghan's Command deals 2 damage to any target."
      }),
      source({
        name: "Fatal Lore",
        type: "Sorcery",
        text: "An opponent chooses one —\n• You draw three cards.\n• You destroy up to two target creatures that player controls. They can't be regenerated. That player draws up to three cards."
      }),
      source({
        name: "Three Steps Ahead",
        type: "Instant",
        text: "Spree (Choose one or more additional costs.)\n+ {1}{U} — Counter target spell.\n+ {3} — Create a token that's a copy of target artifact or creature you control.\n+ {2} — Draw two cards, then discard a card.",
        keywords: ["Spree"]
      }),
      source({
        name: "Fire Magic",
        type: "Instant",
        text: "Tiered (Choose one additional cost.)\n• Fire — {0} — Fire Magic deals 1 damage to each creature.\n• Fira — {2} — Fire Magic deals 2 damage to each creature.",
        keywords: ["Fira", "Fire", "Tiered"]
      }),
      source({
        name: "Season of Gathering",
        type: "Sorcery",
        text: "Choose up to five {P} worth of modes. You may choose the same mode more than once.\n{P} — Put a +1/+1 counter on a creature you control. It gains vigilance and trample until end of turn.\n{P}{P} — Choose artifact or enchantment. Destroy all permanents of the chosen type."
      }),
      // A choice made once, as it comes into play, between two things it then is: not a mode of a spell.
      source({
        name: "Outpost Siege",
        type: "Enchantment",
        text: "As this enchantment enters, choose Khans or Dragons.\n• Khans — At the beginning of your upkeep, exile the top card of your library. Until end of turn, you may play that card.\n• Dragons — Whenever a creature you control leaves the battlefield, this enchantment deals 1 damage to any target."
      }),
      source({
        name: "Diabolic Edict",
        type: "Instant",
        text: "Target player sacrifices a creature of their choice."
      })
    ]);
    expect(found(modes, "is:modal", "name")).toEqual([
      "Fatal Lore",
      "Fire Magic",
      "Kolaghan's Command",
      "Season of Gathering",
      "Three Steps Ahead"
    ]);
    // Two commanders are a legend that says it may have another, and what it may have: a Background, or the Doctor a companion goes with. A pair that are no legends lead no deck.
    const legend = (
      name: string,
      type: string,
      keywords: string[] = []
    ): SearchSource => source({ name, type: `Legendary ${type}`, keywords });
    const pairs = reader({}, [
      legend("Thrasios, Triton Hero", "Creature — Merfolk Wizard", [
        "Partner",
        "Scry"
      ]),
      legend("Pir, Imaginative Rascal", "Creature — Human", [
        "Partner",
        "Partner with"
      ]),
      legend("Wilson, Refined Grizzly", "Creature — Bear Warrior", [
        "Choose a Background",
        "Reach",
        "Trample",
        "Ward"
      ]),
      legend("Raised by Giants", "Enchantment — Background"),
      legend("Clara Oswald", "Creature — Human Advisor", [
        "Doctor's companion"
      ]),
      legend("The Tenth Doctor", "Creature — Time Lord Doctor"),
      legend("Atraxa, Praetors' Voice", "Creature — Phyrexian Angel Horror", [
        "Deathtouch",
        "Flying",
        "Lifelink",
        "Proliferate",
        "Vigilance"
      ]),
      source({
        name: "Blaring Captain",
        type: "Creature — Azra Warrior",
        keywords: ["Partner", "Partner with"]
      })
    ]);
    expect(found(pairs, "is:partner", "name")).toEqual([
      "Clara Oswald",
      "Pir, Imaginative Rascal",
      "Raised by Giants",
      "The Tenth Doctor",
      "Thrasios, Triton Hero",
      "Wilson, Refined Grizzly"
    ]);
  });

  it("says it needs the part fewer searches read, and finds nothing, when asked of it before it is read, and the rules text first when it needs both", () => {
    expect(reader({ more: true }).search("pow>3 t:creature")).toMatchObject({
      rows: [],
      problems: [],
      needs: "more"
    });
    expect(
      reader({ more: true, text: true }).search("is:commander kw:flash")
    ).toMatchObject({ rows: [], problems: [], needs: "text" });
    // A creature of keywords only is known by what it says and by which of its words are keywords, and a spell's modes by what it says alone.
    expect(reader({ more: true }).search("is:bear")).toMatchObject({
      rows: [],
      needs: "more"
    });
    expect(
      reader({ more: true, text: true }).search("is:frenchvanilla")
    ).toMatchObject({ rows: [], needs: "text" });
    expect(reader({ text: true }).search("is:frenchvanilla")).toMatchObject({
      rows: [],
      needs: "text"
    });
    expect(reader({ text: true }).search("is:modal")).toMatchObject({
      rows: [],
      needs: "text"
    });
    expect(reader({ more: true }).search("is:modal").needs).toBeUndefined();
    // What only the cost answers is answered without it.
    expect(found(reader({ more: true }), "is:hybrid")).toEqual([
      "Lutri, the Spellchaser"
    ]);
  });

  it("answers in the order the search itself asks for, over the one it was called with, since that is what the person typed last", () => {
    const search = reader();

    expect(found(search, "t:instant order:name")).toEqual(
      found(search, "t:instant", "name")
    );
    expect(found(search, "t:instant order:name", "mv")).toEqual(
      found(search, "t:instant", "name")
    );
    expect(found(search, "t:instant order:cmc direction:desc")).toEqual(
      found(search, "t:instant", "mv").toReversed()
    );
    expect(
      search
        .search("t:instant", { sort: "name", descending: true })
        .rows.map((row) => search.card(row).name)
    ).toEqual(found(search, "t:instant", "name").toReversed());
  });

  // What came out last is what a format's players look for after a set, and the biggest creature is asked for as often as the cheapest spell: each is the order asked for, and among cards alike in it the most played come first, as they do in every other.
  it("sorts by the year a card was first printed, the newest first, and by power or toughness, the highest first, with the most played first among those alike and the cards with no such number last", () => {
    const few = reader({}, [
      source({
        name: "Old Bear",
        type: "Creature — Bear",
        power: ["2"],
        toughness: ["2"],
        year: 1994,
        rank: 3
      }),
      source({
        name: "New Giant",
        type: "Creature — Giant",
        power: ["7"],
        toughness: ["5"],
        year: 2025,
        rank: 9
      }),
      source({ name: "New Bolt", type: "Instant", year: 2025, rank: 1 }),
      source({
        name: "Mid Wall",
        type: "Creature — Wall",
        power: ["0"],
        toughness: ["8"],
        year: 2010,
        rank: 5
      }),
      source({
        name: "Star Beast",
        type: "Creature — Beast",
        power: ["*"],
        toughness: ["1+*"],
        year: 2010,
        rank: 2
      }),
      source({ name: "Undated Relic", type: "Artifact", year: undefined })
    ]);
    const sorted = (query: string): string[] =>
      few.search(query).rows.map((row) => few.card(row).name);
    expect(sorted("order:released")).toEqual([
      "New Bolt",
      "New Giant",
      "Star Beast",
      "Mid Wall",
      "Old Bear",
      "Undated Relic"
    ]);
    // Turned round, the most played are still first among a year's cards, and what has no year is still last: it is not older than the oldest.
    expect(sorted("order:released direction:asc")).toEqual([
      "Old Bear",
      "Star Beast",
      "Mid Wall",
      "New Bolt",
      "New Giant",
      "Undated Relic"
    ]);
    // A power that is not a number is nought, as it is where powers are compared.
    expect(sorted("order:power")).toEqual([
      "New Giant",
      "Old Bear",
      "Star Beast",
      "Mid Wall",
      "New Bolt",
      "Undated Relic"
    ]);
    expect(sorted("order:toughness t:creature")).toEqual([
      "Mid Wall",
      "New Giant",
      "Old Bear",
      "Star Beast"
    ]);
    expect(sorted("order:pow direction:asc t:creature")).toEqual([
      "Star Beast",
      "Mid Wall",
      "Old Bear",
      "New Giant"
    ]);
    // Called with it, as a page's own choice of order is.
    expect(
      few.search("", { sort: "released" }).rows.map((row) => few.card(row).name)
    ).toEqual(sorted("order:released"));
    // These are in the part fewer searches read: before it is, nothing is answered as if no card had a year.
    expect(
      reader({ more: true }, [source({ name: "Opt" })]).search("order:released")
    ).toMatchObject({ rows: [], needs: "more" });
  });

  // A card of exactly two colours is what a guild's deck is built from, and a commander of three or more is asked for by how many: the colours are counted, whichever they are.
  it("finds cards by how many colours they are, or their identity is, when a number is written where colours would be", () => {
    const few = reader({}, [
      source({ name: "None", colors: [], identity: ["G"] }),
      source({ name: "One", colors: ["R"], identity: ["R"] }),
      source({ name: "Two", colors: ["W", "U"], identity: ["W", "U"] }),
      source({
        name: "Three",
        colors: ["W", "U", "B"],
        identity: ["W", "U", "B", "R"]
      })
    ]);
    expect(found(few, "c=2")).toEqual(["Two"]);
    expect(found(few, "c:2")).toEqual(["Two"]);
    expect(found(few, "c>=2", "name")).toEqual(["Three", "Two"]);
    expect(found(few, "c<1")).toEqual(["None"]);
    expect(found(few, "id=4")).toEqual(["Three"]);
    expect(found(few, "id<=1", "name")).toEqual(["None", "One"]);
    expect(found(few, "-c=2", "name")).toEqual(["None", "One", "Three"]);
    expect(describeQuery(few.search("c=2").query)).toBe("it has 2 colours");
    expect(describeQuery(few.search("id>=3").query)).toBe(
      "the colour identity has at least 3 colours"
    );
    expect(describeQuery(few.search("-c:1").query)).toBe(
      "it does not have 1 colour"
    );
    // More colours than there are is a slip, and is said so, where it would find nothing and look like an answer.
    expect(few.search("c=6").problems[0]).toContain("five colours");
  });

  it("narrows a search by a second one read apart, as a page's filters are, so that an `or` or a quotation mark left open in what was typed does not reach them", () => {
    const search = reader();
    const within = (
      query: string,
      also: string,
      sort: "name" | "rank" = "name"
    ): string[] =>
      search
        .search(query, { within: also, sort })
        .rows.map((row) => search.card(row).name);

    // Written after one another, this would be every instant, and the artifacts of no colour.
    expect(within("t:instant or t:artifact", "c:c")).toEqual([
      "Adaptive Automaton",
      "Sol Ring"
    ]);
    // And this a card called `bolt mv:1`.
    expect(within('"bolt', "mv:1")).toEqual(["Lightning Bolt"]);
    // The card the typed words spell is still first, whatever the filters name.
    expect(within("opt", "id<=wu", "rank")).toEqual([
      "Opt",
      "Optimistic Scavenger"
    ]);
    expect(search.search("sol", { within: "f:tiny" }).problems).toEqual([
      "`tiny` is not a format: commander, standard, vintage."
    ]);
    // What is given back is the search as it was read, both together, to say back: one sentence, what was typed first, and an `or` kept apart from what it is within.
    expect(
      describeQuery(search.search("bolt", { within: "c:r mv<=2" }).query)
    ).toBe(
      "the name includes “bolt” and the colours include red and the mana value is at most 2"
    );
    expect(
      describeQuery(
        search.search("t:instant or t:artifact", { within: "mv<=2 f:vintage" })
          .query
      )
    ).toBe(
      "(the type includes “instant” or the type includes “artifact”) and the mana value is at most 2 and it is legal in Vintage"
    );
    expect(search.search("", { within: "" }).query).toEqual({ kind: "all" });
  });

  it("finds only the cards a list names, by a card's whole name or its front face's and however the list writes them, so that a deck is searched as every card is", () => {
    const search = reader();
    const among = (query: string, names: string[]): string[] =>
      search
        .search(query, { among: names, sort: "name" })
        .rows.map((row) => search.card(row).name);
    // A list written by hand: its own capitals, no accent, the front face alone, and a card that is no card.
    const deck = [
      "lightning bolt",
      "OPT",
      "Lim-Dul's Vault",
      "Delver of Secrets",
      "Black Lotus"
    ];
    // With nothing asked, the list's cards: what a deck is when it is looked at as its pictures.
    expect(among("", deck)).toEqual([
      "Delver of Secrets // Insectile Aberration",
      "Lightning Bolt",
      "Lim-Dûl's Vault",
      "Opt"
    ]);
    // A search finds among them what it would find among every card: Bolt Bend and the Scavenger are instants and a creature too, and are not in the list.
    expect(among("t:instant", deck)).toEqual([
      "Lightning Bolt",
      "Lim-Dûl's Vault",
      "Opt"
    ]);
    expect(among("opt", deck)).toEqual(["Opt"]);
    // A back face alone names no card, as it is no card a list holds.
    expect(among("", ["Insectile Aberration"])).toEqual([]);
    // A list of nothing finds nothing, which is not the same as no list.
    expect(among("", [])).toEqual([]);
    // The names are not part of what the search is said to have asked: a hundred of them are no sentence.
    expect(search.search("t:instant", { among: deck }).query).toEqual(
      search.search("t:instant").query
    );
    // A name a card has to the letter is that card alone: a playtest card differs from Rampant Growth by a comma, which a search by words does not read, and a deck of one is not a deck of both.
    const alike = reader({}, [
      source({ name: "Rampant Growth", type: "Sorcery" }),
      source({ name: "Rampant, Growth", type: "Sorcery" })
    ]);
    const namedBy = (names: string[]): string[] =>
      alike
        .search("", { among: names, sort: "name" })
        .rows.map((row) => alike.card(row).name);
    expect(namedBy(["Rampant Growth"])).toEqual(["Rampant Growth"]);
    expect(namedBy(["Rampant, Growth"])).toEqual(["Rampant, Growth"]);
    // Written as no card has it, it is whichever it may be.
    expect(namedBy(["rampant growth"])).toEqual([
      "Rampant Growth",
      "Rampant, Growth"
    ]);
    // A slip is spelt again within the list, and not as a card the list does not hold.
    expect(search.respell("lightnig", { among: deck })).toBe("lightning");
    expect(search.respell("lightnig", { among: ["Opt"] })).toBeUndefined();
  });

  it("leaves the cards no deck holds out of a search that does not ask for them, and says how many, so that a search by colour or mana value is not led by planes and schemes", () => {
    const search = reader({}, [
      source({ name: "Academy at Tolaria West", type: "Plane — Dominaria" }),
      source({ name: "All in Good Time", type: "Scheme" }),
      source({ name: "Jace Beleren", type: "Legendary Planeswalker — Jace" }),
      source({ name: "Tolaria West", type: "Land" }),
      // A hero is a creature type too, and a creature of it is a card like any other.
      source({ name: "Akroan Crusader", type: "Creature — Human Hero" })
    ]);
    const answered = (
      query: string,
      within?: string
    ): { names: string[]; apart: number } => {
      const { rows, apart } = search.search(query, {
        sort: "name",
        ...(within === undefined ? {} : { within })
      });
      return { names: rows.map((row) => search.card(row).name), apart };
    };

    expect(answered("")).toEqual({
      names: ["Akroan Crusader", "Jace Beleren", "Tolaria West"],
      apart: 2
    });
    // The land is what `tolaria` means to someone building a deck; the plane is said to be there.
    expect(answered("tolaria")).toEqual({ names: ["Tolaria West"], apart: 1 });
    // Asked for outright, by the word or by its type, they are found.
    expect(answered("tolaria include:extras")).toEqual({
      names: ["Academy at Tolaria West", "Tolaria West"],
      apart: 0
    });
    expect(answered("tolaria", "include:extras").names).toEqual([
      "Academy at Tolaria West",
      "Tolaria West"
    ]);
    expect(answered("t:scheme")).toEqual({
      names: ["All in Good Time"],
      apart: 0
    });
    expect(answered("t:dominaria")).toEqual({
      names: ["Academy at Tolaria West"],
      apart: 0
    });
    // A type still being typed has not asked for them: the first letters of `t:artifact` and of `t:planeswalker` are in `plane` too, and would show every plane there is on the way to what was meant.
    expect(answered("t:a")).toEqual({
      names: ["Akroan Crusader", "Jace Beleren", "Tolaria West"],
      apart: 1
    });
    expect(answered("t:plan")).toEqual({ names: ["Jace Beleren"], apart: 1 });
    expect(answered("t:plane").names).toEqual([
      "Academy at Tolaria West",
      "Jace Beleren"
    ]);
    // A type turned round asks for nothing.
    expect(answered("tolaria -t:land")).toEqual({ names: [], apart: 1 });
    expect(search.search("include:tokens").problems).toEqual([
      "`include:tokens` is not something this search reads: extras."
    ]);
  });

  it("sorts by colour as Magic orders them: the five, then cards of several, then of none", () => {
    expect(found(reader(), "", "color")).toEqual([
      "Kenrith, the Returned King",
      "Optimistic Scavenger",
      "Delver of Secrets // Insectile Aberration",
      "Opt",
      "Bolt Bend",
      "Lightning Bolt",
      "Lim-Dûl's Vault",
      "Lutri, the Spellchaser",
      "Adaptive Automaton",
      "Sol Ring"
    ]);
  });

  it("has no card for a row the file does not have", () => {
    expect(() => reader().card(cards.length)).toThrow(RangeError);
  });
});
