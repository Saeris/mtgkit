import { describe, expect, it } from "vitest";
import { chose, chosenFor, forgot, readChosen } from "../chosen.ts";

describe("what was chosen for what was typed", () => {
  // The point of it: the same letters find the same thing first, however they were capitalised or spaced the second time.
  it("is found again by the same typing, whatever its capitals and the spaces around it", () => {
    const choices = chose([], " Ll ", "Cards", "llanowar-elves");
    expect(chosenFor(choices, "ll")).toEqual({
      query: "ll",
      source: "Cards",
      id: "llanowar-elves"
    });
    expect(chosenFor(choices, "LL ")?.id).toBe("llanowar-elves");
    // Other letters are other typing: nothing is guessed from a choice made for fewer or more of them.
    expect(chosenFor(choices, "l")).toBeUndefined();
    expect(chosenFor(choices, "lla")).toBeUndefined();
  });

  // A choice made by a slip of the hand would otherwise be the first answer to those letters for good: choosing something else replaces it, but a person who wants the answers in their own order again has nothing else to choose.
  it("is forgotten for the typing it was made for, whatever its capitals and spaces, and for no other", () => {
    const choices = chose(
      chose([], "ll", "Cards", "llanowar-elves"),
      "sa",
      "Commands",
      "deck.save"
    );
    const left = forgot(choices, " LL ");
    expect(chosenFor(left, "ll")).toBeUndefined();
    expect(chosenFor(left, "sa")?.id).toBe("deck.save");
    // Nothing chosen for the typing: the choices are the ones there were, so that nothing is written for it.
    expect(forgot(left, "ll")).toBe(left);
  });

  // A choice that was a mistake, or that a person has grown out of, is put right by choosing something else once.
  it("is replaced by a later choice for the same typing, and is then the newest", () => {
    const first = chose([], "sa", "Commands", "deck.save");
    const other = chose(first, "un", "Commands", "deck.undo");
    const again = chose(other, "SA", "Commands", "deck.hand");
    expect(again).toEqual([
      { query: "un", source: "Commands", id: "deck.undo" },
      { query: "sa", source: "Commands", id: "deck.hand" }
    ]);
  });

  // The palette with nothing typed shows what is worth showing first, and Enter there is not a choice between answers to anything.
  it("keeps nothing for no typing", () => {
    const before = chose([], "sa", "Commands", "deck.save");
    expect(chose(before, "   ", "Commands", "deck.hand")).toBe(before);
    expect(chosenFor(before, "")).toBeUndefined();
  });

  // What a browser keeps has a limit, and what was chosen longest ago is the least likely to be typed again.
  it("forgets the choice made longest ago once there are more than it keeps", () => {
    let choices = chose([], "a", "Commands", "one", 2);
    choices = chose(choices, "b", "Commands", "two", 2);
    choices = chose(choices, "c", "Commands", "three", 2);
    expect(choices.map(({ query }) => query)).toEqual(["b", "c"]);
  });

  // What is kept may have been written by an older version, or by hand: whatever of it is not a choice is left out and the rest is still used.
  it("reads what was kept, leaving out whatever is not a choice", () => {
    const kept = JSON.stringify([
      { query: "ll", source: "Cards", id: "llanowar-elves" },
      { query: "x" },
      "nonsense"
    ]);
    expect(readChosen(kept)).toEqual([
      { query: "ll", source: "Cards", id: "llanowar-elves" }
    ]);
    expect(readChosen(null)).toEqual([]);
    expect(readChosen("{not json")).toEqual([]);
    expect(readChosen('{"query":"ll"}')).toEqual([]);
  });
});
