/**
 * Search ranking. A designer usually knows a code or its card notation (from a card or a decklist) or part of a name, so an exact code must win over everything that merely contains it, and partial or misspelt names must still find the set.
 */

import { describe, expect, it } from "vite-plus/test";
import { entries } from "../catalog.js";
import { createSearch } from "../search.js";

const search = createSearch(entries);
const ids = (query: string): string[] => search(query).map(({ id }) => id);
const mana = (entry: { family: string }): boolean => entry.family === "mana";

describe("search", () => {
  it("puts an exact set code first, whatever its case", () => {
    expect(ids("leg")[0]).toBe("keyrune:leg");
    expect(ids("LEG")[0]).toBe("keyrune:leg");
    expect(ids("m21")[0]).toBe("keyrune:m21");
  });

  it("puts an exact mana code first, also in mana notation", () => {
    expect(ids("w")[0]).toBe("mana:w");
    expect(ids("{W}")[0]).toBe("mana:w");
  });

  it("finds hybrid and two-generic symbols by code or card notation, as on a card or in a decklist", () => {
    expect(ids("w/u")[0]).toBe("mana:wu");
    expect(ids("{W/U}")[0]).toBe("mana:wu");
    expect(ids("{2/W}")[0]).toBe("mana:2w");
  });

  it("finds symbols whose notation is not their code", () => {
    expect(ids("{T}")[0]).toBe("mana:tap");
    expect(ids("{∞}")[0]).toBe("mana:infinity");
  });

  it("falls back to any word within the shown family, rather than showing nothing", () => {
    // Only set symbols match both words, so filtering after the search would leave Mana empty.
    expect(search("ravnica guild").filter(mana)).toEqual([]);
    expect(search("ravnica guild", mana).length).toBeGreaterThan(0);
    expect(search("ravnica guild", mana).every(mana)).toBe(true);
  });

  it("finds a code by an alias that shares its drawing, right after the exact code", () => {
    expect(ids("xdnd").slice(0, 2)).toEqual(["keyrune:xdnd", "keyrune:afr"]);
  });

  it("matches the start of a name", () => {
    expect(ids("domin")).toEqual(
      expect.arrayContaining(["keyrune:dom", "keyrune:dmu"])
    );
  });

  it("forgives a typo in a longer word", () => {
    expect(ids("dominara")[0]).toBe("keyrune:dom");
  });

  it("requires every word, so more words narrow the results", () => {
    expect(ids("dominaria united")[0]).toBe("keyrune:dmu");
    expect(ids("dominaria united").length).toBeLessThan(
      ids("dominaria").length
    );
  });

  it("does not fuzz short words, which would match unrelated codes", () => {
    expect(ids("lag")).not.toContain("keyrune:leg");
  });

  it("finds icons by category", () => {
    expect(ids("duel decks")).toEqual(
      expect.arrayContaining(["keyrune:dd2", "keyrune:ddc"])
    );
  });

  it("returns every icon for an empty query", () => {
    expect(search("  ")).toHaveLength(entries.length);
  });
});
