import { describe, expect, it } from "vitest";
import { ranked, scoreOf } from "../match.ts";

const names = [
  "Undo",
  "Save the deck",
  "The deck's list",
  "Search the cards",
  "Statistics"
];
const itself = (name: string): string => name;

describe("finding a thing in the palette by what is typed", () => {
  // Enter chooses the first answer, so the first answer has to be the one a person started to type, and not one that only has those letters somewhere in it.
  it("puts a name that starts with what was typed before one that has it inside", () => {
    expect(ranked("s", names, itself)).toEqual([
      "Save the deck",
      "Search the cards",
      "Statistics",
      "The deck's list"
    ]);
    expect(ranked("deck", names, itself)).toEqual([
      "Save the deck",
      "The deck's list"
    ]);
  });

  // A person remembers a command by any of its words, in any order, and types them in the case their hand is in.
  it("finds a name by its words in any order and any case", () => {
    expect(ranked("DECK save", names, itself)).toEqual(["Save the deck"]);
    expect(ranked("cards sea", names, itself)).toEqual(["Search the cards"]);
  });

  // A word that is in no name has to find nothing, or what Enter chooses is something nobody asked for.
  it("finds nothing when a word typed is in no name", () => {
    expect(ranked("save everything", names, itself)).toEqual([]);
    expect(scoreOf("zz", "Save the deck")).toBeUndefined();
  });

  // The palette opened and nothing typed yet shows what there is, as it was given.
  it("answers nothing typed with everything, in the order given", () => {
    expect(ranked("", names, itself)).toEqual(names);
    expect(ranked("   ", names, itself)).toEqual(names);
  });

  // A deck or a card may be named with accents a keyboard has no key for.
  it("finds an accented name by its plain letters", () => {
    expect(ranked("seance", ["Séance", "Lim-Dûl's Vault"], itself)).toEqual([
      "Séance"
    ]);
    expect(ranked("lim-dul", ["Séance", "Lim-Dûl's Vault"], itself)).toEqual([
      "Lim-Dûl's Vault"
    ]);
  });
});
