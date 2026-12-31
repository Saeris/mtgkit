import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { lint, parseArena } from "@mtgkit/arena";
import { importArena } from "@mtgkit/arena/deck";
import { mocks } from "@mtgkit/lexicons/mocks";
import { describe, expect, it } from "vitest";
import type { Catalogue } from "../catalogue.ts";
import {
  asMarkdown,
  asText,
  byImpact,
  byManaValue,
  byType,
  colourName,
  inColumns,
  keyCards,
  sum,
  viewDeck,
  type Row
} from "../view.ts";

// The decks and their card data are the Arena package's fixtures.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const catalogue: Catalogue = JSON.parse(
  readFileSync(join(fixtures, "catalogue.json"), "utf8")
);
const deck = importArena(
  readFileSync(join(fixtures, "izzet-phoenix.txt"), "utf8"),
  catalogue,
  "2026-12-10T22:00:00.000Z"
);

// Deck records made up from the lexicon, where a test needs one the fixtures do not have.
const records = mocks();

/** The Oracle id the deck's Arclight Phoenix is said to have, in a view made with these cards. */
const said = (of: Catalogue): string | undefined =>
  viewDeck(deck, of)
    .boards.flatMap(({ rows }) => rows)
    .find(({ name }) => name === "Arclight Phoenix")?.card?.oracle;

// A card as the catalogue has one, with only what the mana it makes is counted from.
const made = (
  name: string,
  type: string,
  cost: string,
  makes: string[]
): Catalogue["cards"][number] => ({
  id: name,
  name,
  set: "tst",
  collector_number: "1",
  lang: "en",
  layout: "normal",
  mana_cost: cost,
  cmc: 1,
  type_line: type,
  color_identity: [],
  produced_mana: makes
});

describe("a view of a deck", () => {
  const view = viewDeck(deck, catalogue);
  const main = view.boards.find(({ key }) => key === "mainboard")?.rows ?? [];

  // However the cards are grouped, the view is of the same deck: a grouping that dropped or doubled a card would show a deck that is not the one saved.
  it.each([
    ["type", byType],
    ["mana value", byManaValue]
  ])("keeps every card of a board when it is grouped by %s", (_, group) => {
    const grouped = group(main).flatMap(({ rows }) => rows);

    expect(sum(grouped)).toBe(60);
    expect(new Set(grouped)).toEqual(new Set(main));
  });

  // A page of a card is named by the card's own id, which is the same whichever printing a deck has of it: a row says it, so that the row can lead there, and says none where the card data has none, as data kept from before it was read has.
  it("says each card's Oracle id, which is what the card's own page is named by", () => {
    const phoenix = catalogue.cards.find(
      ({ name }) => name === "Arclight Phoenix"
    );

    expect(phoenix?.oracle_id).toMatch(/^[0-9a-f-]{36}$/u);
    expect(said(catalogue)).toBe(phoenix?.oracle_id);
    expect(
      said({
        ...catalogue,
        cards: catalogue.cards.map(({ oracle_id: _, ...card }) => card)
      })
    ).toBeUndefined();
  });

  // A land's mana value is 0, and a deck's lands listed among its free spells would say nothing true of either.
  it("groups by mana value from the lowest up, with the lands on their own at the end", () => {
    const titles = byManaValue(main).map(({ title }) => title);
    const values = titles.slice(0, -1).map((title) => Number(title.slice(11)));

    expect(titles.at(-1)).toBe("Lands");
    expect(values).toEqual(values.toSorted((a, b) => a - b));
    expect(
      byManaValue(main)
        .slice(0, -1)
        .flatMap(({ rows }) => rows)
        .some(({ group }) => group === "Lands")
    ).toBe(false);
  });

  // The curve is drawn from these numbers: every spell is in one column, and no land is.
  it("counts each of the deck's spells once in the mana curve", () => {
    const spells = main.filter(({ group }) => group !== "Lands");

    expect(view.curve).toHaveLength(8);
    expect(view.curve.reduce((total, count) => total + count, 0)).toBe(
      sum(spells)
    );
  });

  // A curve says when a deck can do things, and its types say what: this deck's one-mana spells are all instants, and it has no creature to play before its second turn. The parts are parts of the curve, so at each mana value they add up to it.
  it("splits the mana curve by card type, in the order types are listed in", () => {
    expect(view.curveByType).toEqual([
      { type: "Creatures", counts: [0, 0, 7, 2, 4, 0, 0, 0] },
      { type: "Instants", counts: [0, 17, 0, 0, 0, 0, 2, 0] },
      { type: "Sorceries", counts: [0, 0, 0, 0, 0, 0, 0, 4] },
      { type: "Enchantments", counts: [0, 0, 2, 0, 0, 0, 0, 0] }
    ]);
    expect(
      view.curve.map((_, value) =>
        view.curveByType.reduce(
          (total, { counts }) => total + (counts[value] ?? 0),
          0
        )
      )
    ).toEqual(view.curve);
  });

  // The balance of a deck's colours is what its lands have to pay for, so it is counted in symbols and in copies, not in cards: two copies of Brazen Borrower ({1}{U}{U}) ask for four blue. A symbol that either of two colours pays for ({U/R}, on Expansion) asks for both, and a symbol any mana pays for asks for none.
  it("counts the symbols of each colour in the costs of the deck's spells, copy by copy", () => {
    expect(view.symbols).toEqual([
      { colour: "U", count: 35 },
      { colour: "R", count: 19 }
    ]);
  });

  // What the costs ask for is half of a deck's mana, and what makes it is the other half: a deck whose blue costs outnumber its red ones two to one wants its lands to lean the same way. Counted as the symbols are, copy by copy, a land of two colours for both.
  it("counts the cards that make mana of each colour the costs have, copy by copy", () => {
    expect(view.sources).toEqual([
      { colour: "U", lands: 20, others: 0 },
      { colour: "R", lands: 16, others: 0 }
    ]);
  });

  // A land is there every game it is drawn; a creature or an artifact that makes mana has to be cast and to live, so it is counted apart, and a spell that makes mana once is no source at all. Only the deck itself is counted, and only the colours its costs have: a Command Tower makes white for a deck that has nothing white to cast.
  it("counts lands apart from the other permanents that make mana, and leaves out spells that make it once, the sideboard, and colours no cost has", () => {
    const few: Catalogue = {
      sets: [],
      cards: [
        made("Llanowar Elves", "Creature — Elf Druid", "{G}", ["G"]),
        made("Dark Ritual", "Instant", "{B}", ["B"]),
        made("Arcane Signet", "Artifact", "{2}", ["B", "G", "R", "U", "W"]),
        made("Forest", "Basic Land — Forest", "", ["G"]),
        made("Swamp", "Basic Land — Swamp", "", ["B"]),
        made("Command Tower", "Land", "", ["B", "G", "R", "U", "W"])
      ]
    };
    const built = importArena(
      [
        "Deck",
        "4 Llanowar Elves",
        "2 Dark Ritual",
        "1 Arcane Signet",
        "3 Forest",
        "1 Swamp",
        "1 Command Tower",
        "",
        "Sideboard",
        "2 Swamp"
      ].join("\n"),
      few,
      "2026-12-21T22:00:00.000Z"
    );
    expect(viewDeck(built, few).sources).toEqual([
      { colour: "B", lands: 2, others: 1 },
      { colour: "G", lands: 4, others: 5 }
    ]);
    // Card data from before the mana a card makes was kept says nothing of it, and a count of no sources would be a wrong one.
    const before: Catalogue = {
      sets: [],
      cards: few.cards.map(({ produced_mana: _, ...card }) => card)
    };
    expect(viewDeck(built, before).sources).toEqual([]);
  });

  // A land is a land whatever else its type line says: an artifact land, a land that is an enchantment or one that is a creature is played as a land and costs nothing. Listed by its other type it would stand in the first column of the curve as a spell that is free, and a deck of artifact lands would seem to have none.
  it("lists a land that is another type too with the lands, and a spell with a land on its back with the spells", () => {
    const few: Catalogue = {
      sets: [],
      cards: [
        made("Seat of the Synod", "Artifact Land", "", ["U"]),
        made("Urza's Saga", "Enchantment Land — Urza's Saga", "", ["C"]),
        made("Dryad Arbor", "Land Creature — Forest Dryad", "", ["G"]),
        made("Thought Monitor", "Artifact Creature — Construct", "{6}{U}", []),
        {
          ...made(
            "Valakut Awakening // Valakut Stoneforge",
            "Instant // Land",
            "{2}{R}",
            ["R"]
          ),
          layout: "modal_dfc"
        }
      ]
    };
    const built = importArena(
      [
        "Deck",
        "4 Seat of the Synod",
        "1 Urza's Saga",
        "1 Dryad Arbor",
        "4 Thought Monitor",
        "2 Valakut Awakening // Valakut Stoneforge"
      ].join("\n"),
      few,
      "2026-12-22T22:00:00.000Z"
    );
    const seen = viewDeck(built, few);
    const groups = Object.fromEntries(
      (seen.boards[0]?.rows ?? []).map(({ name, group }) => [name, group])
    );

    expect(groups).toEqual({
      "Seat of the Synod": "Lands",
      "Urza's Saga": "Lands",
      "Dryad Arbor": "Lands",
      "Thought Monitor": "Creatures",
      "Valakut Awakening": "Instants"
    });
    // Every card here is given a mana value of one: the six spells are the curve, and the six lands are not in it.
    expect(seen.curve).toEqual([0, 6, 0, 0, 0, 0, 0, 0]);
    // And what makes the deck's blue mana is four lands, and not four artifacts that have to be cast.
    expect(seen.sources).toEqual([
      { colour: "U", lands: 4, others: 0 },
      { colour: "R", lands: 0, others: 0 }
    ]);
  });

  // Scryfall is not always there to ask. The deck is the person's own record, and it still names every card and its printing's set.
  it("still lists every card, by name and set, when no card data could be had", () => {
    const bare = viewDeck(deck, { sets: [], cards: [] });
    const rows = bare.boards.flatMap((board) => board.rows);

    expect(sum(rows)).toBe(sum(view.boards.flatMap((board) => board.rows)));
    expect(rows.every(({ name, card }) => name !== "" && !card)).toBe(true);
    expect(rows.every(({ set }) => typeof set === "string")).toBe(true);
    expect(bare.colours).toEqual([]);
  });
});

const cards = (rows: readonly { quantity: number; name: string }[]): string[] =>
  rows.map(({ quantity, name }) => `${quantity} ${name}`);

describe("a deck as text to paste somewhere else", () => {
  const view = viewDeck(deck, catalogue);
  // The plain list is for other tools to take, so it has to be a list a decklist reader reads: ours reads it back as the same boards and the same cards.
  it("writes plain text that reads back as the same deck", () => {
    const read = parseArena(asText(view));

    expect(lint(asText(view))).toEqual([]);
    expect(
      read.blocks.map(({ header, lines }) => [header, cards(lines)])
    ).toEqual(view.boards.map(({ title, rows }) => [title, cards(rows)]));
  });

  // Markdown is read by people, where the deck is written about: it names the deck, links to it, and lists every card once.
  it("writes Markdown that names the deck, links to it and lists every card", () => {
    const markdown = asMarkdown(view, "https://decks.example/at/did/rkey");
    const listed = markdown
      .split("\n")
      .filter((line) => line.startsWith("- "))
      .map((line) => line.slice(2));

    expect(markdown).toContain(
      "## [Izzet Phoenix](https://decks.example/at/did/rkey)"
    );
    expect(listed.toSorted()).toEqual(
      view.boards.flatMap(({ rows }) => cards(rows)).toSorted()
    );
  });
});

describe("the pictures of a deck", () => {
  const view = viewDeck(deck, catalogue);
  const rows = view.boards.flatMap(({ rows: board }) => board);
  const row = (name: string): (typeof rows)[number] | undefined =>
    rows.find((found) => found.name === name);
  const images = (name: string): (string | undefined)[] =>
    row(name)?.card?.faces.map(({ image }) => image) ?? [];

  // The art stands for the deck where decks are told apart at a glance, so it is the card the deck is about, and the same card every time: the first of the spells it runs the most of, never a land.
  it("stands the deck's most played spell, first in the list, for the deck", () => {
    expect(view.cover).toMatchObject({
      name: "Arclight Phoenix",
      artist: "Slawomir Maniak",
      url: expect.stringMatching(
        /^https:\/\/cards\.scryfall\.io\/art\/.+\.webp\?\d+$/u
      )
    });
  });

  // Scryfall's crop of a planeswalker's art is a rectangle around a box with rounded corners, so the card's black frame is in the corners of it, and a deck that a planeswalker stands for has dark corners wherever its art is shown whole. The view says which art that is, since only it knows the card; no other card's crop has the frame in it, and is to be shown whole.
  it("says of a planeswalker's art that the card's frame is in its corners, and of no other card's", () => {
    const led = viewDeck(
      {
        ...deck,
        slots: [
          ...deck.slots,
          // A commander known by its name alone, with whatever else a slot may say.
          records.slot({
            card: records.cardRef({ name: "Narset, Parter of Veils" }),
            quantity: 1,
            section: "commander"
          })
        ]
      },
      catalogue
    );

    expect(led.cover).toMatchObject({
      name: "Narset, Parter of Veils",
      framed: true
    });
    expect(view.cover).not.toHaveProperty("framed");
  });

  // A picture is half the bytes as Scryfall's WebP as it is as its JPEG, at the same size, and a deck's page shows dozens.
  it("shows Scryfall's WebP pictures, and none of its JPEGs", () => {
    const pictures = [
      view.cover?.url,
      ...rows.flatMap(({ card }) => card?.faces.map(({ image }) => image))
    ].filter((url) => url !== undefined);

    expect(pictures.length).toBeGreaterThan(1);
    expect(pictures.every((url) => /\.webp\?\d+$/u.test(url))).toBe(true);
  });

  // A site that keeps a copy of the pictures, to show them when Scryfall's image host is down, has to be asked for every one of them: a single picture still loaded from Scryfall is one that breaks with it.
  it("loads every picture from where the site keeps it, when it says where", () => {
    const kept = viewDeck(
      deck,
      catalogue,
      (url) => `/copy${new URL(url).pathname}`
    );
    const pictures = [
      kept.cover?.url,
      ...kept.boards.flatMap(({ rows: board }) =>
        board.flatMap(({ card }) => [
          card?.art?.url,
          ...(card?.faces.map(({ image }) => image) ?? [])
        ])
      )
    ].filter((url) => url !== undefined);

    expect(pictures.length).toBeGreaterThan(1);
    expect(pictures.every((url) => url.startsWith("/copy/"))).toBe(true);
  });

  // Scryfall lets the art be shown apart from the card only beside the artist's name, so a row has both or neither.
  it("gives no art without the name of who made it", () => {
    const anonymous = viewDeck(deck, {
      ...catalogue,
      cards: catalogue.cards.map((card) =>
        card.name === "Arclight Phoenix" ? { ...card, artist: undefined } : card
      )
    });

    expect(
      anonymous.boards
        .flatMap(({ rows: board }) => board)
        .find(({ name }) => name === "Arclight Phoenix")?.card?.art
    ).toBeUndefined();
    expect(anonymous.cover?.name).not.toBe("Arclight Phoenix");
  });

  // A card with two sides has a picture of each; one whose faces share a side has one picture, and it is not shown twice.
  it("has a picture for each side of a card, and one for faces that share a side", () => {
    expect(images("Thing in the Ice")).toEqual([
      expect.stringContaining("/front/"),
      expect.stringContaining("/back/")
    ]);
    expect(images("Expansion // Explosion")).toEqual([
      expect.stringContaining("/grid/"),
      undefined
    ]);
  });

  // A deck is still a deck when Scryfall is away: it has no pictures then, and nothing else changes.
  it("has no pictures, and still every card, without the card data", () => {
    const bare = viewDeck(deck, { ...catalogue, cards: [] });

    expect(bare.cover).toBeUndefined();
    expect(sum(bare.boards.flatMap(({ rows: board }) => board))).toBe(75);
  });
});

describe("a deck in a few words", () => {
  const view = viewDeck(deck, catalogue);

  // Where a deck is told about in a line, as a link's preview is, players know a deck's colours by the name of the guild or clan that has them, and a list of five colour words would say less in more space.
  it.each([
    [["U", "R"], "Izzet"],
    [["W", "B", "G"], "Abzan"],
    [["R"], "Mono-red"],
    [[], "Colourless"],
    [["W", "U", "B", "R"], "Four-colour"],
    [["W", "U", "B", "R", "G"], "Five-colour"]
  ])("calls the colours %j %s", (colours, name) => {
    expect(colourName(colours)).toBe(name);
  });

  it("names the deck's colours from its cards", () => {
    expect(colourName(view.colours)).toBe("Izzet");
  });

  // A few cards say what a deck plays only if they are the ones it is built around, never the lands every deck has. Six spells are four-ofs here: the mythic Phoenix and the uncommon Prankster before the commons, and of the commons the 8-mana Treasure Cruise, the card the deck builds up to, before the 1-mana cantrips every blue deck runs.
  it("names the spells likely to matter most to the deck", () => {
    expect(
      keyCards(view, 4).map(({ quantity, name }) => `${quantity} ${name}`)
    ).toEqual([
      "4 Arclight Phoenix",
      "4 Picklock Prankster",
      "4 Treasure Cruise",
      "4 Consider"
    ]);
  });

  // A commander is what a Commander deck is built around, whatever else it runs four of.
  it("names a deck's commander first", () => {
    const led = viewDeck(
      {
        ...deck,
        slots: deck.slots.map((slot) =>
          String(slot.card["name"]).startsWith("Brazen Borrower")
            ? { ...slot, section: "commander" }
            : slot
        )
      },
      catalogue
    );

    expect(keyCards(led, 2)[0]?.name).toBe("Brazen Borrower");
  });

  // Without the card data nothing tells a spell from a land, and naming "5 Island" as what a deck is about would be worse than naming nothing.
  it("names no cards when no card data could be had", () => {
    expect(keyCards(viewDeck(deck, { sets: [], cards: [] }), 4)).toEqual([]);
  });
});

// A heading is written as a word, a card as a number.
const heading = (line: number | string): boolean => typeof line === "string";

describe("a list in columns", () => {
  // A heading at the foot of a column names cards that are not under it: whoever reads the picture finds "Planeswalkers 5" over nothing, and three cards atop the next column under no name. This is the list of a deck that was drawn so, 34 lines that an even cut puts 12 to a column, ending the first on a heading and the second on another.
  it("ends no column on a heading, which goes on with the lines it is over", () => {
    const lines = [
      "Deck",
      "Creatures",
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      9,
      "Planeswalkers",
      10,
      11,
      12,
      "Instants",
      13,
      "Sorceries",
      14,
      "Artifacts",
      15,
      "Enchantments",
      16,
      "Lands",
      17,
      18,
      19,
      20,
      21,
      22,
      23,
      24,
      25,
      26
    ];
    const columns = inColumns(lines, 3, heading);
    expect(columns.map((column) => column.at(0))).toEqual([
      "Deck",
      "Planeswalkers",
      "Lands"
    ]);
    expect(columns.map((column) => column.at(-1))).toEqual([9, 16, 26]);
    // Nothing is lost or moved out of order, and the picture is no taller for it.
    expect(columns.flat()).toEqual(lines);
    expect(Math.max(...columns.map((column) => column.length))).toBe(12);
  });

  // Moving a heading on can leave more than the last column holds: cut evenly, these six lines are three to a column, and with "B" moved on the second would have four. The picture then grows by a line; it has no room for another column.
  it("makes the columns longer, never more of them, when a heading moved on would not fit", () => {
    expect(inColumns(["A", 1, "B", 2, 3, 4], 2, heading)).toEqual([
      ["A", 1, "B", 2],
      [3, 4]
    ]);
  });

  it("gives a list too short to fill its columns fewer of them", () => {
    expect(inColumns([1, 2], 3, heading)).toEqual([[1], [2]]);
    expect(inColumns(["A", 1], 3, heading)).toEqual([["A", 1]]);
    expect(inColumns([], 3, heading)).toEqual([]);
  });
});

const row = (
  name: string,
  { quantity = 1, manaValue = 0, ...rest }: Partial<Row> = {}
): Row => ({
  quantity,
  name,
  group: "Creatures",
  manaValue,
  costs: [],
  ...rest
});
const names = (rows: Row[]): string[] => rows.map(({ name }) => name);

// Where only the first few cards of a list are shown (a link's picture, a Discord embed cut to fit), the room goes to the cards that say most about the deck.
describe("the cards likely to matter most", () => {
  const constructed = { commander: false };
  const commander = { commander: true };

  // A four-of is a card the deck means to draw every game; a one-of mythic is a card it can do without.
  it("puts a card run in more copies first, however rare the other", () => {
    expect(
      names(
        byImpact(
          [
            row("Treasure", { rarity: "mythic" }),
            row("Staple", { quantity: 4, rarity: "common" })
          ],
          constructed
        )
      )
    ).toEqual(["Staple", "Treasure"]);
  });

  // A Commander deck is one of each card but its basic lands, of which it runs many: run first by copies, its lands would be its basics.
  it("leaves copies out of it in a deck a commander leads", () => {
    expect(
      names(
        byImpact(
          [
            row("Forest", { quantity: 12 }),
            row("Command Tower", { edhrecRank: 2 })
          ],
          commander
        )
      )
    ).toEqual(["Command Tower", "Forest"]);
  });

  // A legendary card is most often what a deck is built around: a commander's partner, a planeswalker, a lord.
  it("puts a legendary card first among as many copies", () => {
    expect(
      names(
        byImpact(
          [
            row("Mythic", { rarity: "mythic" }),
            row("Legend", { rarity: "uncommon", legendary: true })
          ],
          constructed
        )
      )
    ).toEqual(["Legend", "Mythic"]);
  });

  // Rarity is how a set marks its strongest and most complex cards, which says something of a 60-card deck.
  it("puts the rarer printing first in a deck no commander leads", () => {
    expect(
      names(
        byImpact(
          [
            row("Common", { rarity: "common" }),
            row("Rare", { rarity: "rare" }),
            row("Mythic", { rarity: "mythic" })
          ],
          constructed
        )
      )
    ).toEqual(["Mythic", "Rare", "Common"]);
  });

  // Commander's staples are often common or uncommon (Sol Ring, Swords to Plowshares, Counterspell), so there how many Commander decks play a card says more than its rarity, and the rank is the card's, whichever printing the deck names.
  it("puts the card Commander decks play most first in a deck a commander leads, whatever its rarity", () => {
    expect(
      names(
        byImpact(
          [
            row("Rare", { rarity: "rare", edhrecRank: 5000 }),
            row("Sol Ring", { rarity: "uncommon", edhrecRank: 1 })
          ],
          commander
        )
      )
    ).toEqual(["Sol Ring", "Rare"]);
  });

  // Knowing nothing of a card is no reason to think it matters more than one known to.
  it("puts a card without a rank or a rarity after those with one", () => {
    expect(
      names(
        byImpact(
          [row("Unknown"), row("Ranked", { edhrecRank: 9000 })],
          commander
        )
      )
    ).toEqual(["Ranked", "Unknown"]);
    expect(
      names(
        byImpact(
          [row("Unknown"), row("Common", { rarity: "common" })],
          constructed
        )
      )
    ).toEqual(["Common", "Unknown"]);
  });

  // Of cards alike in all else the costlier is the one a deck builds up to; past that the owner's own order is the best guess left.
  it("puts the higher mana value first, and keeps the list's order among cards alike", () => {
    expect(
      names(
        byImpact(
          [
            row("Cheap", { manaValue: 1 }),
            row("First", { manaValue: 3 }),
            row("Second", { manaValue: 3 })
          ],
          constructed
        )
      )
    ).toEqual(["First", "Second", "Cheap"]);
  });
});
