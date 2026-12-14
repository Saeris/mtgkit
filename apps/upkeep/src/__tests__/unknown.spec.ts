import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena, isPrinting } from "@mtgkit/arena/deck";
import type { Catalogue } from "@mtgkit/decklist-tile/decks";
import { describe as group, expect, it } from "vitest";
import {
  asErrors,
  describe,
  printingNames,
  unfound,
  unknownIn
} from "../unknown.ts";

// The card data the Arena package's own tests read. Its set codes are only the ones Arena writes otherwise than Scryfall; Scryfall's /sets, which an import is given, lists every set, so the sets of its cards are added.
const fixture: Catalogue = JSON.parse(
  readFileSync(
    join(
      dirname(
        createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")
      ),
      "src/__fixtures__/catalogue.json"
    ),
    "utf8"
  )
);
const catalogue: Catalogue = {
  cards: fixture.cards,
  sets: [
    ...fixture.sets,
    ...[...new Set(fixture.cards.map(({ set }) => set))]
      .filter((code) => !fixture.sets.some((set) => set.code === code))
      .map((code) => ({ code }))
  ]
};

// A list with one of each kind of card an import cannot find, among cards it can: by set and number, Arena's DAR for Scryfall's dom, a basic land and a card of two names by name alone.
const text = [
  "About",
  "Name Mistakes",
  "",
  "Deck",
  "4 Opt (XLN) 65",
  "4 Lightning Bolf",
  "4 Cast Down (DAR) 81",
  "4 Spell Pierce (XYZ) 81",
  "4 Opt (XLN) 999",
  "4 Optt (KTK) 900",
  "20 Island",
  "2 Expansion // Explosion",
  "2 consider",
  "",
  "Sideboard",
  "2 Abrade (VOW) 139"
].join("\n");

group("the cards of an import that Scryfall does not have", () => {
  // The import is refused for exactly the lines it would otherwise have saved as cards no app can show: a card known only by what its line said, with none of Scryfall's data.
  it("are the lines the import would save as a card known only by its line", () => {
    const saved = importArena(text, catalogue, "2026-12-14T00:00:00.000Z");
    const blind = saved.slots
      .filter(({ card }) => !isPrinting(card) && card["oracleId"] === undefined)
      .map(({ card }) => card["name"]);

    expect(unfound(text, catalogue).map(({ card }) => card.name)).toEqual(
      blind
    );
    expect(blind).toHaveLength(5);
  });

  // The person fixes the line the form points at, so it is counted as the field counts it: the About block, the headers and the empty lines too.
  it("are found at their lines in the person's text", () => {
    expect(unfound(text, catalogue).map(({ at }) => at)).toEqual([
      6, 8, 9, 10, 13
    ]);
  });

  // Each is said for what it is, since each is fixed differently: a name spelt as no card is, a set code that is no set's, a number the set has no such card at, and a name only written in another case.
  it("say what is wrong with each line", () => {
    // Opt is in the catalogue, as the card of line 5, so the printing of it that is not one is told apart from a card that is not one.
    expect(describe(unfound(text, catalogue), catalogue)).toEqual([
      {
        line: 6,
        severity: "error",
        code: "unknown-card",
        message: `Line 6 names a card Scryfall does not have: "4 Lightning Bolf". Check the name, which is the card's English one.`
      },
      {
        line: 8,
        severity: "error",
        code: "unknown-set",
        message: `Line 8 names a set Scryfall does not have, XYZ: "4 Spell Pierce (XYZ) 81". Check the set code, which Arena writes in the brackets.`
      },
      {
        line: 9,
        severity: "error",
        code: "unknown-printing",
        message: `Line 9 names Opt, which Scryfall has, but not as number 999 of XLN: "4 Opt (XLN) 999". Check the number.`
      },
      {
        line: 10,
        severity: "error",
        code: "unknown-printing",
        message: `Line 10 names a printing Scryfall does not have, number 900 of KTK: "4 Optt (KTK) 900". Check the card's name and its number.`
      },
      {
        line: 13,
        severity: "error",
        code: "card-name-case",
        message: `Line 13 names consider, which Scryfall writes as Consider: "2 consider". Write it as Scryfall does.`
      }
    ]);
  });

  // Whether a printing that is not found is of a card that is takes asking for the card by name, a lookup of its own; a set that is not one needs no such lookup, as no number of it can be a printing.
  it("ask by name only for the printings of sets Scryfall has", () => {
    expect(printingNames(unfound(text, catalogue), catalogue)).toEqual([
      "Opt",
      "Optt"
    ]);
  });

  // What the server says is the field errors of Void's form, which carry text alone: each line has to come back to the page as the line, the kind and the message it was sent as, and the rest of the errors not as lines.
  it("reach the form as the lines they were found at", () => {
    const refused = describe(unfound(text, catalogue), catalogue);
    const errors = asErrors(refused);

    expect(unknownIn({ ...errors, name: "Give the deck a name." })).toEqual(
      refused
    );
    expect(errors["arena"]).toBe(
      "5 lines name cards that Scryfall does not have as they are written, so nothing was saved. Fix them and save again."
    );
  });
});
