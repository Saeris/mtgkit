import { describe, expect, it } from "vitest";
import { copiesAsked } from "../hotkeys.ts";

describe("the number a key asks for", () => {
  // A number pressed on a card is how many of it the board is to have, so the number has to be the one on the key that was pressed, whatever the keyboard types with it.
  it("is the number the key types, or the number of the key where its row types something else", () => {
    expect(copiesAsked({ key: "3", code: "Digit3" })).toBe(3);
    expect(copiesAsked({ key: "7", code: "Numpad7" })).toBe(7);
    // A French keyboard: the key marked 2 types é until Shift is held, and the shortcut is heard for it all the same.
    expect(copiesAsked({ key: "é", code: "Digit2" })).toBe(2);
    expect(copiesAsked({ key: "&", code: "Digit1" })).toBe(1);
    // With Shift it types the number, which is then what it asks for, wherever the key is.
    expect(copiesAsked({ key: "2", code: "Digit2" })).toBe(2);
  });

  // A person may give the shortcut any key; one that is no number asks for a playset, which is what the shortcut is mostly pressed for.
  it("is four for a key that is no number", () => {
    expect(copiesAsked({ key: "q", code: "KeyQ" })).toBe(4);
    expect(copiesAsked({ key: "0", code: "Digit0" })).toBe(4);
  });
});
