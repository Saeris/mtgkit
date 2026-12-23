import { describe, expect, it } from "vitest";
import { ends } from "../ends.tsx";

describe("a name parted so that it can be cut in the middle", () => {
  it("keeps the last word, which is what tells one card from another whose names begin alike", () => {
    expect(ends("Sword of Fire and Ice")).toEqual([
      "Sword of Fire and",
      " Ice"
    ]);
    expect(ends("Sword of Feast and Famine")).toEqual([
      "Sword of Feast and",
      " Famine"
    ]);
    // A card of two faces ends with its second face's last word.
    expect(ends("Delver of Secrets // Insectile Aberration")).toEqual([
      "Delver of Secrets // Insectile",
      " Aberration"
    ]);
  });

  it("is the name, letter for letter, when its parts are put together, since the name is what is read out and copied", () => {
    for (const name of [
      "Who // What // When // Where // Why",
      "Lim-Dûl's Vault",
      "Our Market Research Shows That Players Like Really Long Card Names So We Made this Card to Have the Absolute Longest Card Name Ever Elemental",
      "Opt"
    ]) {
      expect(ends(name).join("")).toBe(name);
    }
  });

  it("parts at a space and nowhere else, so that no word is read out as two", () => {
    const [start, end] = ends("Uro, Titan of Nature's Wrath");
    expect(start.endsWith(" ")).toBe(false);
    expect(end).toBe(" Wrath");
  });

  it("leaves a name whole that has no beginning worth keeping, to be cut at its end as any text is", () => {
    // One word.
    expect(ends("Counterspell")).toEqual(["Counterspell", ""]);
    // Three letters before the last word.
    expect(ends("Sol Ring")).toEqual(["Sol Ring", ""]);
    // A last word that is most of the row.
    expect(ends("Deck Supercalifragilisticexpialidocious")).toEqual([
      "Deck Supercalifragilisticexpialidocious",
      ""
    ]);
  });
});
