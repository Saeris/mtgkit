import { describe, expect, it } from "vitest";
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
  twoSided: false,
  text: "",
  rank: undefined,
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
    rank: 12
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
    rank: 300
  }),
  source({
    name: "Adaptive Automaton",
    cost: "{3}",
    mv: 3,
    type: "Artifact Creature — Construct",
    rarities: ["rare"],
    rank: 250
  }),
  source({
    name: "Optimistic Scavenger",
    cost: "{W}",
    mv: 1,
    colors: ["W"],
    identity: ["W"],
    type: "Enchantment Creature — Human Scout",
    rarities: ["uncommon"],
    rank: 100
  }),
  source({
    name: "Sol Ring",
    cost: "{1}",
    mv: 1,
    type: "Artifact",
    rarities: ["uncommon", "mythic"],
    legalities: { ...legal, vintage: "restricted" },
    text: "{T}: Add {C}{C}.",
    rank: 1
  }),
  source({
    name: "Lim-Dûl's Vault",
    cost: "{U}{B}",
    mv: 2,
    colors: ["U", "B"],
    identity: ["U", "B"],
    type: "Instant",
    rarities: ["uncommon"],
    rank: 4000
  }),
  source({
    name: "Kenrith, the Returned King",
    cost: "{4}{W}",
    mv: 5,
    colors: ["W"],
    identity: ["W", "U", "B", "R", "G"],
    type: "Legendary Creature — Human Noble",
    rarities: ["mythic"],
    rank: 700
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
    text: "At the beginning of your upkeep, look at the top card of your library. If an instant or sorcery card is revealed this way, transform Delver of Secrets.\nFlying"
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
    rank: 5000
  })
];

const text = (part: string | Uint8Array): string =>
  typeof part === "string" ? part : new TextDecoder().decode(part);

const bytes = (part: string | Uint8Array): Uint8Array =>
  typeof part === "string" ? new TextEncoder().encode(part) : part;

const reader = (leave: { text?: true; rank?: true } = {}): CardSearch => {
  const parts = writeSearch(cards);
  return createCardSearch({
    cards: text(parts.cards),
    ids: bytes(parts.ids),
    ...(leave.rank ? {} : { rank: text(parts.rank) }),
    ...(leave.text ? {} : { text: text(parts.text) })
  });
};

const found = (
  search: CardSearch,
  query: string,
  sort?: "name" | "mv"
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

  it("refuses parts that are not of one generation, whose rows would name other cards than the search found", () => {
    const parts = writeSearch(cards);
    const fewer = writeSearch(cards.slice(1));

    expect(() =>
      createCardSearch({ cards: text(parts.cards), ids: bytes(fewer.ids) })
    ).toThrow("not of one generation");
    expect(() =>
      createCardSearch({ cards: text(parts.cards), text: text(fewer.text) })
    ).toThrow("not of one generation");
  });

  it("refuses a file laid out another way than it reads", () => {
    expect(() =>
      createCardSearch({ cards: `${JSON.stringify({ format: 2 })}\n` })
    ).toThrow("format 2");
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
    expect(reader({ text: true }).search("o:flying t:creature")).toEqual({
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
    expect(search.search("pow>3 sol")).toEqual({
      rows: search.search("sol").rows,
      problems: ["`pow>` is not something this search reads."]
    });
  });

  it("has no card for a row the file does not have", () => {
    expect(() => reader().card(cards.length)).toThrow(RangeError);
  });
});
