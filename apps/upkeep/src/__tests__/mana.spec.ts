import type { Board, Row } from "@mtgkit/decklist-tile/decks";
import { describe, expect, it } from "vitest";
import { ENOUGH, isCheap, manaOf, sizeOf, tableOf } from "../mana.ts";

// A row of a deck's view, as the catalogue would have it: what is not said of one is a creature that costs and makes nothing.
const row = (
  name: string,
  quantity: number,
  {
    group = "Creatures",
    value = 0,
    cost = "",
    makes,
    text = "",
    type = group === "Lands" ? "Land" : "Creature",
    back,
    rarity = "rare"
  }: {
    group?: string;
    value?: number;
    cost?: string;
    makes?: string;
    text?: string;
    type?: string;
    back?: { type: string; text?: string };
    rarity?: string;
  } = {}
): Row => ({
  quantity,
  name,
  group,
  manaValue: value,
  costs: cost === "" ? [] : [cost.match(/\{[^}]+\}/gu) ?? []],
  rarity,
  ...(makes === undefined ? {} : { makes: makes.split("") }),
  card: {
    url: "https://scryfall.com",
    faces: [
      { name, cost: [], type, text, stats: "" },
      ...(back === undefined
        ? []
        : [{ name: `${name}'s back`, cost: [], stats: "", text: "", ...back }])
    ]
  }
});
const land = (name: string, quantity: number, makes = "", text = ""): Row =>
  row(name, quantity, {
    group: "Lands",
    ...(makes === "" ? {} : { makes }),
    text,
    type: /^(?:Plains|Island|Swamp|Mountain|Forest)$/u.test(name)
      ? `Basic Land — ${name}`
      : "Land"
  });
const spell = (name: string, quantity: number, cost: string, value: number) =>
  row(name, quantity, { group: "Sorceries", type: "Sorcery", cost, value });
const boards = (main: Row[], others: Record<string, Row[]> = {}): Board[] => [
  { key: "mainboard", title: "Main deck", rows: main },
  ...Object.entries(others).map(([key, rows]) => ({ key, title: key, rows }))
];
// Spells that ask for no colour, to make a deck up to its size at a mana value.
const filler = (quantity: number, value: number): Row =>
  spell(`Filler of ${value}`, quantity, `{${value}}`, value);
const sourcesOf = (main: Row[], others?: Record<string, Row[]>) =>
  Object.fromEntries(
    (manaOf(boards(main, others))?.sources ?? []).map((one) => [
      one.colour,
      one
    ])
  );

// A sixty-card deck of spells of three mana, by how many lands it has.
const with_ = (lands: number) =>
  manaOf(boards([land("Island", lands, "U"), filler(60 - lands, 3)]))?.lands
    .verdict;
// The same deck's lands as a report scores them (src/report.ts).
const scored = (lands: number): number =>
  manaOf(boards([land("Island", lands, "U"), filler(60 - lands, 3)]))?.lands
    .score ?? Number.NaN;
// A card by what it says, for what the lands article counts as cheap.
const card = (
  value: number,
  text: string,
  type = "Instant",
  more: Parameters<typeof row>[2] = {}
): Row =>
  row("A card", 1, {
    group: type.includes("Creature") ? "Creatures" : "Instants",
    type,
    value,
    text,
    ...more
  });
// A spell with a land on its back, by how rare it is.
const pathway = (rarity: string): Row =>
  row("Jwari Disruption", 5, {
    group: "Instants",
    type: "Instant",
    value: 2,
    cost: "{1}{U}",
    makes: "U",
    rarity,
    back: { type: "Land" }
  });
// A deck by its lands alone.
const drawsOf = (lands: number, cards: number, commander = false) =>
  manaOf(
    boards(
      [land("Island", lands, "U"), filler(cards - lands, 3)],
      commander ? { commander: [filler(1, 3)] } : {}
    )
  )?.draws;

// The figures are Frank Karsten's, copied from his article's table. A deck is told it has too few sources by them, so a row misread is a deck told wrong: these are rows of the table as it is printed.
describe("the sources a cost asks for", () => {
  it("are the article's, by the cost and the size of the deck", () => {
    // C, 1CC, CCC and 1CCCC in sixty cards; then a row in each other column.
    expect(tableOf(1, 0, 60)).toBe(14);
    expect(tableOf(2, 1, 60)).toBe(18);
    expect(tableOf(3, 0, 60)).toBe(23);
    expect(tableOf(4, 1, 60)).toBe(22);
    expect(tableOf(2, 1, 80)).toBe(25);
    expect(tableOf(2, 1, 99)).toBe(28);
    expect(tableOf(2, 1, 40)).toBe(12);
    expect(tableOf(1, 5, 99)).toBe(14);
  });

  it("are those of the nearest cost the table has, for one it has not", () => {
    // A cost the table stops short of is not one that asks for nothing: a seven-mana spell with one blue in it is read as the six-mana one, and five of a colour as four.
    expect(tableOf(1, 7, 60)).toBe(tableOf(1, 5, 60));
    expect(tableOf(3, 6, 99)).toBe(tableOf(3, 4, 99));
    expect(tableOf(5, 0, 60)).toBe(tableOf(4, 0, 60));
    expect(tableOf(5, 3, 60)).toBe(tableOf(4, 1, 60));
  });

  it("are read in the column nearest the deck's size, and in Commander's for a deck with a commander", () => {
    // The Commander column has the format's free mulligan and first draw in it, so it is for a deck with a commander however many cards it has so far.
    expect(sizeOf(40, false)).toBe(40);
    expect(sizeOf(60, false)).toBe(60);
    expect(sizeOf(75, false)).toBe(60 + 20);
    expect(sizeOf(80, false)).toBe(80);
    expect(sizeOf(99, false)).toBe(99);
    expect(sizeOf(60, true)).toBe(99);
  });
});

describe("what is said of a deck's mana", () => {
  it("is nothing for a deck barely begun, or one with a card that is not known", () => {
    // Twelve cards have no land count to be wrong about, and a card nothing is known of has a cost nothing is known of.
    expect(manaOf(boards([land("Island", ENOUGH - 1, "U")]))).toBeUndefined();
    const { card: _, ...unknown } = filler(1, 2);
    expect(
      manaOf(boards([land("Island", ENOUGH, "U"), unknown]))
    ).toBeUndefined();
    expect(manaOf(boards([land("Island", ENOUGH, "U")]))).toBeDefined();
  });
});

// The lands article's own examples, so that the formula here is the one there and not one like it.
describe("the lands a deck wants", () => {
  it("are scored by how far a deck is from them, for a report: whole marks within what the formula is right to, a half at the far end of close, and nothing at twice that", () => {
    // Sixty cards of three mana want 25.29 lands, and the formula is right to within two of that.
    expect(scored(25)).toBe(1);
    expect(scored(27)).toBe(1);
    // Three lands and a bit short is one and a bit past what it is right to: close, and a little over two thirds.
    expect(scored(22)).toBeCloseTo(0.6775, 4);
    // Too many are scored as too few are: 29 is 3.71 over.
    expect(scored(29)).toBeCloseTo(0.5725, 4);
    expect(scored(21)).toBeCloseTo(0.4275, 4);
    expect(scored(19)).toBe(0);
    expect(scored(34)).toBe(0);
  });

  it("are the article's for sixty cards: 19.59, and 1.9 for each mana of its average spell", () => {
    // "If your average mana value is three ... you should start with 25 or 26 lands": 25.29.
    const three = manaOf(boards([land("Island", 25, "U"), filler(35, 3)]));
    expect(three?.lands).toEqual({
      verdict: "fine",
      score: 1,
      have: 25,
      want: 25,
      average: 3,
      cheap: 0
    });
    // Its Boros Aggro deck: an average of 2.2 gives 23.77, and the deck's 23 are "close enough".
    const boros = manaOf(
      boards([land("Mountain", 23, "R"), filler(30, 2), filler(7, 3)])
    );
    expect(boros?.lands.average).toBe(2.19);
    expect(boros?.lands.want).toBe(24);
    expect(boros?.lands.verdict).toBe("fine");
  });

  it("are a little over a quarter of a land fewer for each cheap way to draw or make mana, and a little more with a companion", () => {
    const opt = row("Opt", 8, {
      group: "Instants",
      type: "Instant",
      cost: "{3}",
      value: 1,
      text: "Scry 1.\nDraw a card."
    });
    // Eight of them at one mana and twenty-seven spells at 3.59 are still an average of three: 25.29 less 8 × 0.28 is 23.05.
    const drawing = manaOf(
      boards([land("Island", 25, "U"), opt, filler(16, 4), filler(11, 3)])
    );
    expect(drawing?.lands.average).toBe(3);
    expect(drawing?.lands.cheap).toBe(8);
    expect(drawing?.lands.want).toBe(23);
    // A companion is a spell in every opening hand: 25.29 and 0.27 is 25.56.
    const companion = manaOf(
      boards([land("Island", 25, "U"), filler(35, 3)], {
        companion: [filler(1, 3)]
      })
    );
    expect(companion?.lands.want).toBe(26);
  });

  it("are Commander's own for a deck with a commander: 31.42, and 3.13 for each mana", () => {
    // "If your average mana value is three ... you should start with 40 or 41 lands": 40.81.
    const commander = manaOf(
      boards([land("Island", 41, "U"), filler(58, 3)], {
        commander: [filler(1, 4)]
      })
    );
    expect(commander?.size).toBe(99);
    expect(commander?.lands.want).toBe(41);
    expect(commander?.lands.verdict).toBe("fine");
  });

  it("are scaled to a deck of another size, as the article scales sixty cards to eighty", () => {
    // 80/60 of 25.29.
    const eighty = manaOf(boards([land("Island", 34, "U"), filler(46, 3)]));
    expect(eighty?.lands.want).toBe(34);
  });

  it("count a spell with a land on its back as part of a land, and a mythic one as more of one", () => {
    // The article's example: "a deck with 21 pure lands, four Kazandu Mammoth and four Shatterskull Smashing was then treated as a deck with 25.48 lands".
    const mammoth = row("Kazandu Mammoth", 4, {
      value: 3,
      cost: "{1}{G}{G}",
      makes: "G",
      back: { type: "Land" }
    });
    const smashing = row("Shatterskull Smashing", 4, {
      group: "Sorceries",
      type: "Sorcery",
      value: 2,
      cost: "{X}{R}{R}",
      makes: "R",
      rarity: "mythic",
      back: { type: "Land" }
    });
    const mana = manaOf(
      boards([land("Forest", 21, "G"), mammoth, smashing, filler(31, 3)])
    );
    expect(mana?.lands.have).toBe(25.5);
    // They are spells when the average is taken, as Arena takes it.
    expect(mana?.lands.average).toBe(2.9);
    // A card that turns into a land is not one that can be played as a land.
    const azcanta = row("Search for Azcanta", 4, {
      group: "Enchantments",
      type: "Legendary Enchantment",
      value: 2,
      text: "At the beginning of your upkeep, surveil 1. Then if you have seven or more cards in your graveyard, you may transform Search for Azcanta.",
      back: { type: "Legendary Land" }
    });
    expect(
      manaOf(boards([land("Island", 21, "U"), azcanta, filler(35, 3)]))?.lands
        .have
    ).toBe(21);
  });

  it("are said to be off only when the deck is further from them than the formula is from the decks it was fitted to", () => {
    // The formula is within about three lands of most of the winning decks it was drawn from, so two lands' difference is no fault. Too many is said as too few is.
    expect(with_(24)).toBe("fine");
    expect(with_(27)).toBe("fine");
    expect(with_(22)).toBe("close");
    expect(with_(29)).toBe("close");
    expect(with_(20)).toBe("off");
    expect(with_(31)).toBe("off");
  });
});

// The article defines these by the words of a card's text, and names cards on each side of the line. The count of them moves the lands a deck is told to play, so the cards it names are read here as it reads them.
describe("a cheap way to draw a card or make mana", () => {
  it("is each of the cards the article says is one", () => {
    const are = {
      Brainstorm: card(
        1,
        "Draw three cards, then put two cards from your hand on top of your library in any order."
      ),
      "Deadly Dispute": card(
        2,
        "As an additional cost to cast this spell, sacrifice an artifact or creature.\nDraw two cards and create a Treasure token."
      ),
      "Ice-Fang Coatl": card(
        2,
        "Flash\nFlying\nWhen Ice-Fang Coatl enters, draw a card.",
        "Snow Creature — Snake"
      ),
      "Expressive Iteration": card(
        2,
        "Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one of them.",
        "Sorcery"
      ),
      "Drannith Stinger": card(
        2,
        "Whenever you cycle another card, Drannith Stinger deals 1 damage to each opponent.\nCycling {1}",
        "Creature — Human Wizard"
      ),
      "Llanowar Elves": card(1, "{T}: Add {G}.", "Creature — Elf Druid"),
      "Dark Ritual": card(1, "Add {B}{B}{B}."),
      "Sylvan Scrying": card(
        2,
        "Search your library for a land card, reveal it, put it into your hand, then shuffle.",
        "Sorcery"
      ),
      "Wolfwillow Haven": card(
        2,
        "Enchant land\nWhenever enchanted land is tapped for mana, its controller adds an additional {G}.",
        "Enchantment — Aura"
      ),
      "Aether Vial": card(
        1,
        "{T}: You may put a creature card with mana value equal to the number of charge counters on Aether Vial from your hand onto the battlefield.",
        "Artifact"
      )
    };
    expect(
      Object.entries(are)
        .filter(([, one]) => !isCheap(one))
        .map(([name]) => name)
    ).toEqual([]);
  });

  it("is none of the cards the article says is not", () => {
    const not = {
      // A creature that looks is not a spell that looks.
      "Augur of Bolas": card(
        2,
        "When Augur of Bolas enters, look at the top three cards of your library. You may reveal an instant or sorcery card from among them and put it into your hand. Put the rest on the bottom of your library in any order.",
        "Creature — Merfolk Wizard"
      ),
      // A creature draws when it comes, not when something else happens.
      "Esper Sentinel": card(
        1,
        "Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is Esper Sentinel's power.",
        "Artifact Creature — Human Soldier"
      ),
      // Paid for again each time.
      "Trail of Crumbs": card(
        2,
        "When Trail of Crumbs enters, create a Food token.\nWhenever you sacrifice a Food, you may pay {1}. If you do, look at the top two cards of your library. You may reveal a permanent card from among them and put it into your hand. Put the rest on the bottom of your library in any order.",
        "Enchantment"
      ),
      "Improbable Alliance": card(
        2,
        "Whenever you draw your second card each turn, create a 1/1 blue Faerie creature token with flying.\n{4}{U}{R}: Draw a card, then discard a card.",
        "Enchantment"
      ),
      // It costs a land to find one.
      "Crop Rotation": card(
        1,
        "As an additional cost to cast this spell, sacrifice a land.\nSearch your library for a land card, put that card onto the battlefield, then shuffle."
      ),
      // Cycling that costs more than one mana.
      "Shark Typhoon": card(
        6,
        "Whenever you cast a noncreature spell, create an X/X blue Shark creature token with flying, where X is that spell's mana value.\nCycling {X}{1}{U}",
        "Enchantment"
      ),
      Censor: card(
        2,
        "Counter target spell unless its controller pays {1}.\nCycling {U}{U}"
      ),
      // Finding a land by its type is not cycling.
      "Lórien Revealed": card(
        5,
        "Draw three cards.\nIslandcycling {1}",
        "Sorcery"
      ),
      // A spell with a land on its back is counted as part of a land.
      "Tangled Florahedron": card(2, "{T}: Add {G}.", "Creature — Elemental", {
        back: { type: "Land" }
      }),
      // What it costs more than two mana for.
      Divination: card(3, "Draw two cards.", "Sorcery"),
      "A land": land("Island", 1, "U", "{T}: Add {U}.")
    };
    expect(
      Object.entries(not)
        .filter(([, one]) => isCheap(one))
        .map(([name]) => name)
    ).toEqual([]);
  });
});

describe("the sources of a colour a deck has, against its most demanding spell", () => {
  const narset = spell("Narset, Parter of Veils", 4, "{1}{U}{U}", 3);

  it("are its lands that make the colour, and half of each creature that does, for a spell that costs more than the creature", () => {
    // The article's example: "a 60-card deck with 16 blue lands, 14 untapped green sources and four Birds of Paradise can be seen as having the required 18 blue sources for Narset, Parter of Veils".
    const birds = row("Birds of Paradise", 4, {
      value: 1,
      cost: "{G}",
      makes: "WUBRG"
    });
    const main = [
      land("Island", 11, "U"),
      land("Breeding Pool", 5, "GU"),
      land("Forest", 9, "G"),
      birds,
      narset,
      filler(27, 3)
    ];
    expect(sourcesOf(main)["U"]).toEqual({
      colour: "U",
      verdict: "fine",
      score: 1,
      have: 18,
      want: 18,
      spell: "Narset, Parter of Veils",
      cost: ["{1}", "{U}", "{U}"]
    });
    // The Birds themselves are cast on the first turn, by lands alone: the fourteen green ones a one-drop asks for.
    expect(sourcesOf(main)["G"]).toMatchObject({
      have: 14,
      want: 14,
      spell: "Birds of Paradise"
    });
    // Without the Birds the same lands are two short, which is close, and not a deck that cannot cast it.
    expect(
      sourcesOf(main.filter((one) => one !== birds).concat(filler(4, 1)))["U"]
    ).toMatchObject({ verdict: "close", score: 0.5, have: 16, want: 18 });
  });

  it("are three quarters of each artifact that makes the colour, for a spell that costs more than it", () => {
    const signet = row("Arcane Signet", 4, {
      group: "Artifacts",
      type: "Artifact",
      value: 2,
      cost: "{2}",
      makes: "WUBRG"
    });
    const lands = [land("Island", 12, "U"), land("Wastes", 13, "C")];
    // A spell that makes mana once is gone when it has: it is on no table for the next spell.
    const tide = row("High Tide's cousin", 4, {
      group: "Instants",
      type: "Instant",
      value: 1,
      cost: "{1}",
      makes: "U"
    });
    // A Signet is on the table before a three-mana spell, and not before a two-mana one.
    expect(
      sourcesOf([...lands, signet, tide, narset, filler(23, 3)])["U"]
    ).toMatchObject({ have: 15, want: 18, verdict: "off", score: 0.25 });
    expect(
      sourcesOf([
        ...lands,
        signet,
        spell("Counterspell", 4, "{U}{U}", 2),
        filler(27, 3)
      ])["U"]
    ).toMatchObject({ have: 12, want: 21, spell: "Counterspell" });
  });

  it("count a land that searches for another as a source of each colour it can find", () => {
    // "I usually consider Verdant Catacombs, Flooded Strand and the like as a full mana source for any color that they might be able to fetch." A land that finds any basic land finds the ones the deck has.
    const main = [
      land(
        "Flooded Strand",
        4,
        "",
        "{T}, Pay 1 life, Sacrifice Flooded Strand: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle."
      ),
      land(
        "Evolving Wilds",
        4,
        "",
        "{T}, Sacrifice Evolving Wilds: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle."
      ),
      // A land that only names a land type finds nothing.
      land(
        "A keep",
        2,
        "U",
        "A keep enters tapped unless you control a Plains."
      ),
      land("Island", 7, "U"),
      land("Mountain", 8, "R"),
      narset,
      spell("Wrath of God", 4, "{2}{W}{W}", 4),
      spell("Lightning Bolt", 4, "{R}", 1),
      filler(23, 3)
    ];
    const sources = sourcesOf(main);
    // Islands, both kinds of land that find one.
    expect(sources["U"]?.have).toBe(17);
    // Only the Strand finds a Plains: the deck has no basic one for the Wilds to find.
    expect(sources["W"]).toMatchObject({ have: 4, want: 16, verdict: "off" });
    expect(sources["R"]?.have).toBe(12);
  });

  it("count a spell with a land on its back as most of a source, and a mythic one as a whole one", () => {
    const rest = [land("Island", 12, "U"), land("Wastes", 10, "C"), narset];
    expect(
      sourcesOf([...rest, pathway("uncommon"), filler(29, 3)])["U"]?.have
    ).toBe(16);
    expect(
      sourcesOf([...rest, pathway("mythic"), filler(29, 3)])["U"]?.have
    ).toBe(17);
  });

  it("ask one more of each colour for a spell of two colours", () => {
    // The article's example: "Bloodtithe Harvester and Dreadbore require 14 sources of black, 14 sources of red ... (requirements are increased by one because these are gold spells)".
    const sources = sourcesOf([
      land("Blood Crypt", 14, "BR"),
      land("Swamp", 11, "B"),
      spell("Dreadbore", 4, "{B}{R}", 2),
      filler(31, 3)
    ]);
    expect(sources["B"]).toMatchObject({ want: 14, have: 25, verdict: "fine" });
    expect(sources["R"]).toMatchObject({ want: 14, have: 14, verdict: "fine" });
  });

  it("name the spell the deck is shortest for, and ask nothing for a symbol that can be paid two ways", () => {
    const sources = sourcesOf([
      land("Island", 14, "U"),
      land("Wastes", 11, "C"),
      spell("Opt", 4, "{U}", 1),
      narset,
      spell("Cryptic Command", 1, "{1}{U}{U}{U}", 4),
      // Either colour pays for it, and so does life: no one colour is asked for.
      spell("Dismember", 4, "{1}{B/P}{B/P}", 3),
      spell("Boros Charm's cousin", 4, "{R/W}{R/W}", 2),
      filler(18, 3)
    ]);
    expect(Object.keys(sources)).toEqual(["U"]);
    expect(sources["U"]).toMatchObject({
      spell: "Cryptic Command",
      want: 21,
      have: 14,
      verdict: "off"
    });
  });

  it("read an X in a cost as one mana, and colourless mana asked for by name as a colour", () => {
    // A spell cast for nothing is not what its colours are wanted for: {X}{U}{U} is 1UU, not UU.
    const sources = sourcesOf([
      land("Island", 18, "U"),
      land("Wastes", 7, "C"),
      spell("Sphinx's cousin", 4, "{X}{U}{U}", 2),
      spell("Thought-Knot Seer", 4, "{3}{C}", 4),
      filler(27, 3)
    ]);
    expect(sources["U"]).toMatchObject({ want: 18, have: 18 });
    // "Thought-Knot Seer needs 10 colorless-producing lands."
    expect(sources["C"]).toMatchObject({ want: 10, have: 7, verdict: "off" });
  });

  it("ask the same share of the lands of a deck with far fewer of them than the table assumes", () => {
    // "For such decks, it would be closer to the truth to say that 18/25 of your lands should be blue." Eighteen lands is far from twenty-five; twenty-three is not.
    expect(
      sourcesOf([land("Island", 18, "U"), narset, filler(38, 1)])["U"]
    ).toMatchObject({ want: 13, verdict: "fine" });
    expect(
      sourcesOf([land("Island", 23, "U"), narset, filler(33, 3)])["U"]?.want
    ).toBe(18);
  });

  it("read a deck with a commander in Commander's column, and its commander's cost with its spells'", () => {
    const sources = sourcesOf(
      [land("Island", 20, "U"), land("Wastes", 21, "C"), filler(58, 3)],
      { commander: [spell("A commander", 1, "{1}{U}{U}", 3)] }
    );
    expect(sources["U"]).toMatchObject({
      spell: "A commander",
      want: 28,
      have: 20,
      verdict: "off"
    });
  });
});

// Worked out apart from the code, by the binomial coefficients: so many lands among so many cards drawn, with no mulligan.
describe("how a deck's first turns go, by its lands", () => {
  it("is the chance of two to four lands in seven cards, and of the third and fourth land on time for whoever plays first", () => {
    expect(drawsOf(24, 60)).toEqual({ keep: 77, third: 79, fourth: 63 });
    expect(drawsOf(17, 60)).toEqual({ keep: 63, third: 50, fourth: 30 });
    expect(drawsOf(17, 40)).toEqual({ keep: 79, third: 84, fourth: 71 });
  });

  it("has the first turn's draw in it for a Commander deck, whose first player draws", () => {
    expect(drawsOf(37, 99, true)).toEqual({ keep: 75, third: 80, fourth: 65 });
  });
});
