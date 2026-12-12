import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { lint, parseArena } from "@mtgkit/arena";
import { importArena } from "@mtgkit/arena/deck";
import { describe, expect, it } from "vitest";
import type { Catalogue } from "../catalogue.ts";
import {
  asMarkdown,
  asText,
  byManaValue,
  byType,
  colourName,
  inColumns,
  keyCards,
  sum,
  viewDeck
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

  // A few cards say what a deck plays only if they are the ones it is built around: the spells it runs most of, never the lands every deck has.
  it("names the spells the deck runs the most copies of, in the order of the list", () => {
    expect(
      keyCards(view, 4).map(({ quantity, name }) => `${quantity} ${name}`)
    ).toEqual([
      "4 Arclight Phoenix",
      "4 Picklock Prankster",
      "4 Consider",
      "4 Opt"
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

    expect(keyCards(led, 2).map(({ name }) => name)).toEqual([
      "Brazen Borrower",
      "Arclight Phoenix"
    ]);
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
