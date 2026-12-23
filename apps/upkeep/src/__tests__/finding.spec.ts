import { describe, expect, it } from "vitest";
import {
  counted,
  filtersKey,
  landsFor,
  lookedAt,
  copiesSaid,
  spellsAt,
  spellsOf,
  inWords,
  likeOf,
  sketchOf,
  unordered,
  descends,
  turnedTo,
  wayOf,
  narrowing,
  NO_FILTERS,
  readFilters,
  readRecent,
  readShown,
  remembered,
  toggled,
  withinOf
} from "../finding.ts";

describe("the filters of a search", () => {
  it("writes each as the search a person could have typed, so that the page can say back what it searched for, filters and all", () => {
    expect(
      withinOf({
        colours: ["U", "R"],
        type: "Instant",
        format: "modern",
        game: "arena",
        held: false,
        sort: "mv",
        reversed: true
      })
    ).toBe("id<=ur t:instant f:modern game:arena");
    // Nor is the deck's cards alone a search of words: it is which cards are searched, and is asked apart.
    expect(withinOf({ ...NO_FILTERS, held: true })).toBe("");
    // The order is no search: it changes where a card is, not whether it is found.
    expect(withinOf({ ...NO_FILTERS, sort: "name" })).toBe("");
  });

  it("asks for the cards a deck of those colours may play, which is every card whose colours are among them, and for a deck of no colour its own", () => {
    expect(withinOf({ ...NO_FILTERS, colours: ["G"] })).toBe("id<=g");
    expect(withinOf({ ...NO_FILTERS, colours: ["C"] })).toBe("id<=c");
  });

  it("counts what narrows the search, for the page to say how many filters are set where they are out of sight", () => {
    expect(narrowing(NO_FILTERS)).toBe(0);
    expect(
      narrowing({ ...NO_FILTERS, colours: ["W", "B"], format: "pauper" })
    ).toBe(2);
    expect(narrowing({ ...NO_FILTERS, sort: "color" })).toBe(0);
    // Nor do the deck's cards alone: which cards are searched is beside the filters, with its own way back.
    expect(narrowing({ ...NO_FILTERS, held: true, type: "Land" })).toBe(1);
  });

  it("presses a colour on and off, in Magic's order whichever was pressed first, with colourless alone or not at all", () => {
    expect(toggled(["R"], "U")).toEqual(["U", "R"]);
    expect(toggled(["U", "R"], "U")).toEqual(["R"]);
    expect(toggled(["U", "R"], "C")).toEqual(["C"]);
    expect(toggled(["C"], "G")).toEqual(["G"]);
  });

  it("reads back what it kept for a deck, and takes anything else for no filters, so that a page changed since never searches by what it cannot show", () => {
    const filters = {
      colours: ["B", "G"],
      type: "Creature",
      format: "standard",
      game: "",
      held: true,
      sort: "rank",
      reversed: true
    };

    expect(readFilters(JSON.stringify(filters))).toEqual(filters);
    // What a page before this one kept says nothing of the deck's cards alone, nor of which way the order runs, and is still the filters it was.
    const { held: _, reversed: __, ...before } = filters;
    expect(readFilters(JSON.stringify(before))).toEqual({
      ...filters,
      held: false,
      reversed: false
    });
    expect(readFilters(null)).toEqual(NO_FILTERS);
    expect(readFilters("{")).toEqual(NO_FILTERS);
    expect(readFilters(JSON.stringify({ ...filters, sort: "price" }))).toEqual(
      NO_FILTERS
    );
    // A format is written into a search: only letters are one.
    expect(
      readFilters(JSON.stringify({ ...filters, format: "modern or t:land" }))
    ).toEqual(NO_FILTERS);
    expect(filtersKey("did:plc:abc", "3k")).toBe(
      "upkeep:filters:did:plc:abc/3k"
    );
  });
});

// "Mana value" does not say whether the cheapest card or the dearest is first, and "Power" runs the other way from it: each order says what it begins with, whichever way it is turned.
describe("which way an order runs", () => {
  it("says what comes first, by the order's own way and turned round", () => {
    // Rising of themselves: the least first.
    expect(wayOf("mv", false)).toBe("The least mana value first");
    expect(wayOf("mv", true)).toBe("The greatest mana value first");
    expect(wayOf("name", false)).toBe("A to Z");
    expect(wayOf("name", true)).toBe("Z to A");
    expect(wayOf("rank", false)).toBe("The most played first");
    // Falling of themselves: the search puts the newest and the greatest first unless it is asked not to.
    expect(wayOf("released", true)).toBe("The newest first");
    expect(wayOf("released", false)).toBe("The oldest first");
    expect(wayOf("power", true)).toBe("The greatest power first");
    expect(wayOf("power", false)).toBe("The least power first");
  });

  it("is turned round from the way the order runs of itself, so that an order chosen anew starts as that order always has", () => {
    expect(descends({ ...NO_FILTERS, sort: "mv" })).toBe(false);
    expect(descends({ ...NO_FILTERS, sort: "mv", reversed: true })).toBe(true);
    expect(descends({ ...NO_FILTERS, sort: "power" })).toBe(true);
    expect(descends({ ...NO_FILTERS, sort: "power", reversed: true })).toBe(
      false
    );
    // The way asked for, as what the filters keep: turned round or not.
    expect(turnedTo("mv", true)).toBe(true);
    expect(turnedTo("mv", false)).toBe(false);
    expect(turnedTo("released", true)).toBe(false);
    expect(turnedTo("released", false)).toBe(true);
  });
});

describe("the searches made before", () => {
  it("puts a search first when it is made again, once, however it was spaced or in whatever case", () => {
    expect(remembered(["t:elf", "o:draw"], "  O:Draw ")).toEqual([
      "O:Draw",
      "t:elf"
    ]);
    expect(remembered(["t:elf"], "kw:flying   mv<=2")).toEqual([
      "kw:flying mv<=2",
      "t:elf"
    ]);
  });

  it("keeps the last six, and nothing for a search of no words", () => {
    const six = ["a", "b", "c", "d", "e", "f"];

    expect(remembered(six, "g")).toEqual(["g", "a", "b", "c", "d", "e"]);
    expect(remembered(six, "   ")).toEqual(six);
  });

  it("reads back what it kept, and takes anything else for none", () => {
    expect(readRecent(JSON.stringify(["t:elf", "o:draw"]))).toEqual([
      "t:elf",
      "o:draw"
    ]);
    expect(readRecent(null)).toEqual([]);
    expect(readRecent('{"a":1}')).toEqual([]);
    expect(readRecent("[")).toEqual([]);
  });

  it("shows the cards found as the browser kept, and as their pictures to a browser that kept nothing or something else", () => {
    expect(readShown(JSON.stringify("list"))).toBe("list");
    expect(readShown(JSON.stringify("pictures"))).toBe("pictures");
    expect(readShown(null)).toBe("pictures");
    expect(readShown(JSON.stringify("table"))).toBe("pictures");
  });
});

describe("a search with a number before it", () => {
  it("reads the number as how many copies are meant, as a line of a decklist is written, and searches for the rest", () => {
    expect(counted("4 lightning bolt")).toEqual({
      count: 4,
      rest: "lightning bolt"
    });
    expect(counted("  20x   forest ")).toEqual({ count: 20, rest: "forest" });
    expect(counted("3 t:elf mv<=2")).toEqual({ count: 3, rest: "t:elf mv<=2" });
  });

  it("searches for a number that is not a count: one by itself, none of anything, and a year, which is a card's name", () => {
    expect(counted("4")).toEqual({ rest: "4" });
    expect(counted("0 bolt")).toEqual({ rest: "0 bolt" });
    expect(counted("1996 world champion")).toEqual({
      rest: "1996 world champion"
    });
    expect(counted("bolt 4")).toEqual({ rest: "bolt 4" });
  });
});

// A card read is as often the way to the next search as the end of one: the goblin found is a reason to look at the goblins, and a spell too dear is a reason to look at what else does its work at its cost.
describe("the searches a card opens onto", () => {
  it("offers each thing a creature is, and the cards of its type, colours and mana value, which are what would take its place", () => {
    expect(
      likeOf({
        type: "Creature — Goblin Scout",
        colors: "R",
        identity: "R",
        mv: 1
      })
    ).toEqual(["t=goblin", "t=scout", "t=creature c=r mv=1"]);
    // By the whole word, which `=` asks for: the letters of an orc are in every sorcery, and those of a rat in every pirate.
    expect(
      likeOf({
        type: "Creature — Orc Pirate",
        colors: "B",
        identity: "B",
        mv: 2
      })
    ).toEqual(["t=orc", "t=pirate", "t=creature c=b mv=2"]);
    // What it is while it is cast: the front, without what it is only called.
    expect(
      likeOf({
        type: "Legendary Artifact Creature — Human Wizard // Legendary Creature — Eldrazi Insect",
        colors: "WU",
        identity: "WU",
        mv: 3
      })
    ).toEqual(["t=human", "t=wizard", "t=creature c=wu mv=3"]);
  });

  it("offers a card's keyword abilities as its record names them, since a deck is built round what its cards do, each written as the search reads it, no more than three of them, and after the rest, which are known before the record is", () => {
    expect(
      likeOf(
        {
          type: "Creature — Angel",
          colors: "W",
          identity: "W",
          mv: 5
        },
        ["First strike", "Flying", "Lifelink", "Vigilance"]
      )
    ).toEqual([
      "t=angel",
      "t=creature c=w mv=5",
      'kw:"first strike"',
      "kw:flying",
      "kw:lifelink"
    ]);
    // The abilities every set has say least of what a card is for, and three is all there is room for: its others come first, so that the one a deck would be built round is not the one left out.
    expect(
      likeOf(
        {
          type: "Legendary Creature — Phyrexian Angel Horror",
          colors: "WUBG",
          identity: "WUBG",
          mv: 4
        },
        ["Deathtouch", "Flying", "Lifelink", "Proliferate", "Vigilance"]
      )
    ).toEqual([
      "t=phyrexian",
      "t=angel",
      "t=horror",
      "t=creature c=wubg mv=4",
      "kw:proliferate",
      "kw:deathtouch",
      "kw:flying"
    ]);
    // A record made before keywords were kept in it has none, and the card is offered what it was.
    expect(
      likeOf({ type: "Instant", colors: "R", identity: "R", mv: 1 }, undefined)
    ).toEqual(["t=instant c=r mv=1"]);
  });

  it("offers a spell with no subtype its own type, once, in the cards that would take its place, and a card of no colour as colourless", () => {
    expect(
      likeOf({ type: "Instant", colors: "R", identity: "R", mv: 1 })
    ).toEqual(["t=instant c=r mv=1"]);
    expect(
      likeOf({ type: "Artifact — Equipment", colors: "", identity: "", mv: 2 })
    ).toEqual(["t=equipment", "t=artifact c=c mv=2"]);
  });

  it("offers a land the lands of its colours, since a land has no cost to be alike in, and its types where it has them", () => {
    expect(likeOf({ type: "Land", colors: "", identity: "WR", mv: 0 })).toEqual(
      ["t=land id=wr"]
    );
    expect(
      likeOf({
        type: "Land — Plains Island",
        colors: "",
        identity: "WU",
        mv: 0
      })
    ).toEqual(["t=plains", "t=island", "t=land id=wu"]);
    // A land that makes no colour is not offered every land there is.
    expect(likeOf({ type: "Land", colors: "", identity: "", mv: 0 })).toEqual(
      []
    );
  });

  it("leaves out a word a search cannot be written with, and offers no more than four of what a card is", () => {
    expect(
      likeOf({
        type: "Land — Urza’s Power-Plant",
        colors: "",
        identity: "",
        mv: 0
      })
    ).toEqual(["t=power-plant"]);
    expect(
      likeOf({
        type: "Creature — Human Elf Dwarf Goblin Wizard",
        colors: "G",
        identity: "G",
        mv: 5
      })
    ).toEqual([
      "t=human",
      "t=elf",
      "t=dwarf",
      "t=goblin",
      "t=creature c=g mv=5"
    ]);
  });
});

describe("a search without the order it asks for", () => {
  it("takes out what a search says of its order and leaves the rest as it was typed, so that an order chosen beside it is not overruled by one typed before", () => {
    expect(unordered("t:elf order:power direction:asc mv<=2")).toBe(
      "t:elf mv<=2"
    );
    expect(unordered("order:released")).toBe("");
    expect(unordered("ORDER=cmc t:elf")).toBe("t:elf");
    // Half typed, and turned round, which a search reads as no order and still says so.
    expect(unordered("t:elf -order:")).toBe("t:elf");
    // A name with the word in it is a name, and so is what is in quotation marks.
    expect(unordered("law and order")).toBe("law and order");
    expect(unordered('o:"order: chaos" t:elf')).toBe('o:"order: chaos" t:elf');
    expect(unordered("border:black")).toBe("border:black");
    // Nothing of an order in it: as it was, to the space a next word is about to follow.
    expect(unordered("lightning  bolt ")).toBe("lightning  bolt ");
  });
});

describe("a card opened before its record is had", () => {
  const uro = {
    row: 7,
    id: "a0b6a71e-56cb-4d25-8f2b-7a4f1b60900d",
    name: "Uro, Titan of Nature's Wrath",
    cost: "{1}{G}{U}",
    mv: 3,
    colors: "UG",
    identity: "UG",
    type: "Legendary Creature — Elder Giant",
    rarities: "m",
    twoSided: false
  };

  it("shows what the search knows of it, with the picture the cards found already show, so that a press opens something at once however long the record takes", () => {
    expect(sketchOf(uro)).toEqual({
      faces: [
        {
          name: "Uro, Titan of Nature's Wrath",
          cost: ["{1}", "{G}", "{U}"],
          type: "Legendary Creature — Elder Giant",
          text: "",
          stats: "",
          image:
            "https://cards.scryfall.io/normal/front/a/0/a0b6a71e-56cb-4d25-8f2b-7a4f1b60900d.jpg"
        }
      ],
      // No page to go to until the record says which printing it is.
      url: ""
    });
    // A card found before the ids of the search file were read has no picture to name.
    const { id, ...unnamed } = uro;
    expect(sketchOf(unnamed).faces[0]).not.toHaveProperty("image");
    expect(id).toBeDefined();
  });
});

// The chart of what makes a deck's mana is read to find out which colour is short, and the next thing done is to look for lands that make it: the bar is the way to that search.
describe("the search a colour's sources open onto", () => {
  it("asks for the lands that make the colour and that a deck of these colours could play, since the lands that make it with a colour the deck has not are most of them", () => {
    expect(landsFor("U", ["W", "U"])).toBe("t:land produces:u id:wu");
    expect(landsFor("G", ["G"])).toBe("t:land produces:g id:g");
    // Colourless mana is made as a colour's is, and is no colour of a deck's.
    expect(landsFor("C", ["B", "R"])).toBe("t:land produces:c id:br");
  });

  it("asks nothing of the deck's colours where it has none, which is every land that makes the mana", () => {
    expect(landsFor("C", [])).toBe("t:land produces:c");
  });
});

// A column of a deck's charts counts the main deck, and a press on it shows the column's cards: looked for among every board, the cards shown would be more than the column says, by a sideboard's and a commander's of the same cost.
describe("the cards a look at a column of the deck is through", () => {
  it("is through the main deck's, whatever other boards have, and a card on both is one of them", () => {
    const copies = new Map([
      [
        "Llanowar Elves",
        new Map([
          ["mainboard", 4],
          ["sideboard", 1]
        ])
      ],
      ["Delver of Secrets", new Map([["sideboard", 2]])],
      ["Uro, Titan of Nature's Wrath", new Map([["commander", 1]])],
      ["Counterspell", new Map([["mainboard", 4]])]
    ]);

    expect(lookedAt(copies)).toEqual(["Llanowar Elves", "Counterspell"]);
  });
});

// A column of the curve says how many spells it stands for, and counts each copy; the search it opens counts cards, each once. Eight spells that are two cards read as six gone missing unless the copies are said beside the cards.
describe("the copies of the cards a search of the deck finds", () => {
  const copies = new Map([
    [
      "Llanowar Elves",
      new Map([
        ["mainboard", 4],
        ["sideboard", 1]
      ])
    ],
    ["Thoughtseize", new Map([["mainboard", 4]])],
    ["Uro, Titan of Nature's Wrath", new Map([["mainboard", 1]])],
    ["Negate", new Map([["sideboard", 2]])]
  ]);

  it("says how many copies the cards found are, where that is not how many cards: of every board, as the search is", () => {
    expect(copiesSaid(["Llanowar Elves", "Thoughtseize"], copies, false)).toBe(
      "9 copies"
    );
  });

  it("counts the main deck's copies alone where a column is looked at, which is what the column counted", () => {
    expect(copiesSaid(["Llanowar Elves", "Thoughtseize"], copies, true)).toBe(
      "8 copies"
    );
  });

  it("says nothing where each card found is one copy, which the number of cards has said already", () => {
    expect(
      copiesSaid(["Uro, Titan of Nature's Wrath"], copies, false)
    ).toBeUndefined();
    expect(copiesSaid([], copies, false)).toBeUndefined();
  });

  it("says so where a card is still shown with its last copy taken away, so that the cards said to be in the deck are not more than it has", () => {
    expect(copiesSaid(["Negate"], copies, true)).toBe("no copies");
    expect(
      copiesSaid(["Negate", "Uro, Titan of Nature's Wrath"], copies, true)
    ).toBe("1 copy");
    expect(copiesSaid(["Opt"], copies, false)).toBe("no copies");
  });
});

// The chart of a deck's colours counts the mana symbols in its costs, and is read to see which colour the deck leans on: what is asked next is which cards those are.
describe("the search a column of a deck's colours opens onto", () => {
  it("asks for the spells of that colour, which are the cards whose costs have its symbols, a symbol of two colours among them", () => {
    expect(spellsOf("U")).toBe("c:u is:spell");
    expect(spellsOf("G")).toBe("c:g is:spell");
  });

  it("asks for the costs that have colourless mana in them where the column is that, since a card of no colour is most often one that asks for none", () => {
    expect(spellsOf("C")).toBe("m:c is:spell");
  });
});

// A column of the curve is read to see where a deck's costs are heaped, and the next thing asked is which cards those are.
describe("the search a column of the mana curve opens onto", () => {
  it("asks for the spells of that mana value, as the curve counts them: a land's mana value is none, and it is in no column", () => {
    expect(spellsAt(0)).toBe("mv=0 is:spell");
    expect(spellsAt(3)).toBe("mv=3 is:spell");
  });

  it("asks for every greater mana value too at the last column, which stands for seven or more", () => {
    expect(spellsAt(6)).toBe("mv=6 is:spell");
    expect(spellsAt(7)).toBe("mv>=7 is:spell");
  });
  it("says a card's searches in a player's words, since whoever wants more cards like one has not learned the syntax a search is written in", () => {
    // What a card is, and an ability it has, by their names.
    expect(inWords("t=dwarf")).toBe("Dwarf");
    expect(inWords("kw:flying")).toBe("Flying");
    expect(inWords('kw:"first strike"')).toBe("First strike");
    // The cards that would take its place: its colours by their names, as many as it has, with its type and what it costs.
    expect(inWords("t=creature c=r mv=1")).toBe(
      "Red creatures of mana value 1"
    );
    expect(inWords("t=creature c=ug mv=3")).toBe(
      "Blue and green creatures of mana value 3"
    );
    expect(inWords("t=instant c=wub mv=3")).toBe(
      "White, blue and black instants of mana value 3"
    );
    expect(inWords("t=artifact c=c mv=2")).toBe(
      "Colourless artifacts of mana value 2"
    );
    expect(inWords("t=sorcery c=b mv=4")).toBe(
      "Black sorceries of mana value 4"
    );
    // A land's place is taken by lands that make its colours, whatever they cost.
    expect(inWords("t=land id=wr")).toBe("White and red lands");
    // Every search likeOf writes has words: what it is given back are searches it made.
    for (const term of likeOf(
      {
        type: "Legendary Creature — Elder Giant",
        colors: "UG",
        identity: "UG",
        mv: 3
      },
      ["Escape"]
    )) {
      expect(inWords(term)).not.toBe(term);
    }
    // A search that is none of these is left as it is written, and not guessed at.
    expect(inWords("o:draw")).toBe("o:draw");
  });
});
