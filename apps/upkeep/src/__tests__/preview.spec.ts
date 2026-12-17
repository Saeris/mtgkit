import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena } from "@mtgkit/arena/deck";
import { viewDeck, type Catalogue } from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import { describe, expect, it } from "vitest";
import { COLUMNS, LINES, previewOf, SUMMED, type Preview } from "../preview.ts";
import {
  catalogue as commanderCards,
  commanderDeck
} from "./commander-deck.ts";

// The 60-card deck and its card data are the Arena package's fixtures, real cards as Scryfall gives them.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const catalogue: Catalogue = JSON.parse(
  readFileSync(join(fixtures, "catalogue.json"), "utf8")
);
const deckOf = (file: string): Deck =>
  importArena(
    readFileSync(join(fixtures, file), "utf8"),
    catalogue,
    "2026-12-10T22:00:00.000Z"
  );
const phoenix = deckOf("izzet-phoenix.txt");

const previewOfDeck = (deck: Deck, cards: Catalogue = catalogue): Preview =>
  previewOf(viewDeck(deck, cards), []);

/** Every card the picture's list names, in the order it names them. */
const named = ({ list }: Preview): string[] =>
  "columns" in list
    ? list.columns
        .flat()
        .flatMap((line) => ("card" in line ? [line.card.name] : []))
    : list.summed.flatMap(({ cards }) => cards.map(({ name }) => name));

describe("the list a link's picture shows", () => {
  // A 60-card deck has room to be shown whole, which says more of it than any choice of its cards.
  it("shows the whole of a deck that fits, by type, in columns", () => {
    const preview = previewOfDeck(phoenix);

    expect("columns" in preview.list).toBe(true);
    expect(named(preview)).toHaveLength(
      viewDeck(phoenix, catalogue).boards.find(({ key }) => key === "mainboard")
        ?.rows.length ?? 0
    );
    if ("columns" in preview.list) {
      expect(preview.list.columns.length).toBeLessThanOrEqual(COLUMNS);
      expect(preview.list.columns.every(({ length }) => length <= LINES)).toBe(
        true
      );
    }
  });

  // Spread over three columns, a list of seven lines leaves one or two alone in the last.
  it("gives a short list as few columns as hold it", () => {
    const preview = previewOfDeck(deckOf("grixis-gyruda.txt"));

    expect("columns" in preview.list && preview.list.columns).toHaveLength(1);
  });

  // A hundred cards cannot be named in a picture; the few of each type likely to matter most can, with how many more there are.
  it("shows a deck too long to fit as each type's first cards and how many more", () => {
    const preview = previewOfDeck(commanderDeck, commanderCards);

    expect("summed" in preview.list).toBe(true);
    if ("summed" in preview.list) {
      for (const { cards, more, title } of preview.list.summed) {
        const all =
          viewDeck(commanderDeck, commanderCards)
            .boards.find(({ key }) => key === "mainboard")
            ?.rows.filter(({ group }) => group === title) ?? [];
        expect(cards.length).toBeLessThanOrEqual(SUMMED.cards);
        expect(cards.length + more).toBe(all.length);
      }
    }
  });

  // Each type's cards likely to matter most go first, so that a summary names the deck's legends, not its first cards alphabetically.
  it("names first, within each type, the cards likely to matter most", () => {
    const preview = previewOfDeck(commanderDeck, commanderCards);

    expect(
      "summed" in preview.list &&
        preview.list.summed
          .find(({ title }) => title === "Creatures")
          ?.cards.slice(0, 2)
          .map(({ name }) => name)
    ).toEqual(["Vorinclex, Monstrous Raider", "Tekuthal, Inquiry Dominus"]);
  });

  // The commander is what a Commander deck is; it is shown on a line of its own, and not again in the list.
  it("puts the commanders on a line of their own and out of the list", () => {
    const preview = previewOfDeck(commanderDeck, commanderCards);
    const commanders = preview.commanders.map(({ name }) => name);

    expect(commanders).toEqual(["Atraxa, Praetors' Voice"]);
    expect(named(preview)).not.toContain(commanders[0]);
  });
});

describe("the band of the deck's colours", () => {
  // The band shows what the deck asks of its mana: an Izzet deck of mostly blue costs is mostly blue.
  it("weighs each colour by how much the deck's costs ask for it", () => {
    const { colours } = previewOfDeck(phoenix);
    const [blue = 0, red = 0] = colours?.weights ?? [];

    expect(colours?.codes).toEqual(["U", "R"]);
    expect(blue).toBeGreaterThan(red);
  });

  // A colour of the deck that no cost asks for (a land's, a commander's identity) is still the deck's, and still shown.
  it("gives a colour no cost asks for as much as the least of the others", () => {
    const view = viewDeck(phoenix, {
      ...catalogue,
      cards: catalogue.cards.map((card) =>
        card.name === "Otawara, Soaring City"
          ? { ...card, color_identity: [...card.color_identity, "G"] }
          : card
      )
    });
    const { colours } = previewOf(view, []);
    const weights = colours?.weights ?? [];

    expect(colours?.codes).toEqual(["U", "R", "G"]);
    expect(weights[2]).toBe(Math.min(...weights.slice(0, 2)));
  });
});
