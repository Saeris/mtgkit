import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena, isPrinting } from "@mtgkit/arena/deck";
import type { Catalogue } from "@mtgkit/decklist-tile/decks";
import { createNameMatcher } from "@mtgkit/scrykit/dataset";
import { describe as group, expect, it } from "vitest";
import {
  asErrors,
  describe,
  doubts,
  nameIn,
  printingNames,
  renamed,
  renames,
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

// What the import does first with the lines it could not find by their names: reads a name written in another case as the card it found by it, since Scryfall and the card index find a name in any case.
const found = createNameMatcher(catalogue.cards.map(({ name }) => name));
const byName = unfound(text, catalogue).filter(
  ({ card }) => card.set === undefined
);
const fixed = unfound(
  renamed(text, renames(byName, found, { nearest: false })),
  catalogue
);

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

  // A name written in another case is the card's, and nothing is in doubt: the line is saved as the card, under the name Scryfall writes. A slip is not taken for the card it is near without every card's name to say no other is nearer.
  it("read a name written in another case as the card found by it", () => {
    expect(renames(byName, found, { nearest: false })).toEqual(
      new Map([[13, "Consider"]])
    );
    expect(fixed.map(({ at }) => at)).toEqual([6, 8, 9, 10]);
    expect(
      renames(unfound("Deck\n2 Consder", catalogue), found, { nearest: false })
    ).toEqual(new Map());
  });

  // Each is said for what it is, since each is fixed differently: a name spelt as no card is, a set code that is no set's, and a number the set has no such card at.
  it("say what is wrong with each line", () => {
    // Opt is in the catalogue, as the card of line 5, so the printing of it that is not one is told apart from a card that is not one.
    expect(describe(fixed, catalogue)).toEqual([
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
    const refused = describe(fixed, catalogue);
    const errors = asErrors(refused);

    expect(unknownIn({ ...errors, name: "Give the deck a name." })).toEqual(
      refused
    );
    expect(errors["arena"]).toBe(
      "4 lines name cards that Scryfall does not have as they are written, so nothing was saved. Fix them and save again."
    );
  });
});

group("a name matched against every card's", () => {
  // Every card's name, as the card index lists them: the catalogue's, and others.
  const every = createNameMatcher([
    ...catalogue.cards.map(({ name }) => name),
    "Lightning Axe",
    "Ponder",
    "Wonder"
  ]);

  // The page warned that the line would be saved as the nearest card, and the person left it: it is saved as that card, under the name Scryfall writes, and not as a card known only by its line.
  it("is saved as the nearest card when it is a slip away from one", () => {
    const slipped = "Deck\n4 Opt (XLN) 65\n2 Treasure Cruse";
    const names = renames(unfound(slipped, catalogue), every, {
      nearest: true
    });
    const saved = importArena(
      renamed(slipped, names),
      catalogue,
      "2026-12-14T00:00:00.000Z"
    );

    expect(names).toEqual(new Map([[3, "Treasure Cruise"]]));
    expect(saved.slots[1]?.card).toMatchObject({
      name: "Treasure Cruise",
      oracleId: expect.any(String)
    });
    // The line is not kept as it was written: it was not a card's, and the card it is says the same.
    expect(saved.slots[1]).not.toHaveProperty("sourceLine");
  });

  // Only the name is the person's to fix: the count, and the set and number of another line, stay.
  it("is written into its line in place of the name alone", () => {
    expect(
      renamed(
        "Deck\n4 lightning bolf\n1 Fire // Ice (MH2) 290",
        new Map([[2, "Lightning Bolt"]])
      )
    ).toBe("Deck\n4 Lightning Bolt\n1 Fire // Ice (MH2) 290");
    // A name may start with digits, as a count does.
    expect(nameIn("2 1996 World Champion")).toEqual({
      start: 2,
      end: 21,
      name: "1996 World Champion"
    });
  });

  // As the text is typed, the page says of each line named by its name alone what the import would do with it: nothing of a name that is a card's however it is written, a warning with the cards it could name of a name near some, and an error of a name like none, which the import refuses.
  it("is said of as the text is typed, for each line named by its name alone", () => {
    expect(
      doubts(
        [
          "Deck",
          "2 consider",
          "4 Bonder",
          "1 Xyzzy Plugh",
          "4 Lightning Bolf (XYZ) 1"
        ].join("\n"),
        (name) => every.match(name)
      )
    ).toEqual([
      {
        line: 3,
        severity: "warning",
        code: "near-card-name",
        message: `Line 3 names no card as it is written: "4 Bonder". Choose the card it means; left as it is, it is saved as Ponder.`,
        candidates: ["Ponder", "Wonder"]
      },
      {
        line: 4,
        severity: "error",
        code: "unknown-card",
        message: `Line 4 names a card Scryfall does not have: "1 Xyzzy Plugh". Check the name, which is the card's English one.`,
        candidates: []
      }
    ]);
  });
});
