import { describe, expect, it } from "vitest";
import {
  counted,
  filtersKey,
  narrowing,
  NO_FILTERS,
  readFilters,
  readRecent,
  readShown,
  remembered,
  toggled,
  withinOf
} from "../finding.ts";

describe("the filters of a search", () => {
  it("writes each as the search a person could have typed, so that the page can say back what it searched for, filters and all", () => {
    expect(
      withinOf({
        colours: ["U", "R"],
        type: "Instant",
        format: "modern",
        game: "arena",
        held: false,
        sort: "mv"
      })
    ).toBe("id<=ur t:instant f:modern game:arena");
    // Nor is the deck's cards alone a search of words: it is which cards are searched, and is asked apart.
    expect(withinOf({ ...NO_FILTERS, held: true })).toBe("");
    // The order is no search: it changes where a card is, not whether it is found.
    expect(withinOf({ ...NO_FILTERS, sort: "name" })).toBe("");
  });

  it("asks for the cards a deck of those colours may play, which is every card whose colours are among them, and for a deck of no colour its own", () => {
    expect(withinOf({ ...NO_FILTERS, colours: ["G"] })).toBe("id<=g");
    expect(withinOf({ ...NO_FILTERS, colours: ["C"] })).toBe("id<=c");
  });

  it("counts what narrows the search, for the page to say how many filters are set where they are out of sight", () => {
    expect(narrowing(NO_FILTERS)).toBe(0);
    expect(
      narrowing({ ...NO_FILTERS, colours: ["W", "B"], format: "pauper" })
    ).toBe(2);
    expect(narrowing({ ...NO_FILTERS, sort: "color" })).toBe(0);
    // Nor do the deck's cards alone: which cards are searched is beside the filters, with its own way back.
    expect(narrowing({ ...NO_FILTERS, held: true, type: "Land" })).toBe(1);
  });

  it("presses a colour on and off, in Magic's order whichever was pressed first, with colourless alone or not at all", () => {
    expect(toggled(["R"], "U")).toEqual(["U", "R"]);
    expect(toggled(["U", "R"], "U")).toEqual(["R"]);
    expect(toggled(["U", "R"], "C")).toEqual(["C"]);
    expect(toggled(["C"], "G")).toEqual(["G"]);
  });

  it("reads back what it kept for a deck, and takes anything else for no filters, so that a page changed since never searches by what it cannot show", () => {
    const filters = {
      colours: ["B", "G"],
      type: "Creature",
      format: "standard",
      game: "",
      held: true,
      sort: "rank"
    };

    expect(readFilters(JSON.stringify(filters))).toEqual(filters);
    // What a page before this one kept says nothing of the deck's cards alone, and is still the filters it was.
    const { held: _, ...before } = filters;
    expect(readFilters(JSON.stringify(before))).toEqual({
      ...filters,
      held: false
    });
    expect(readFilters(null)).toEqual(NO_FILTERS);
    expect(readFilters("{")).toEqual(NO_FILTERS);
    expect(readFilters(JSON.stringify({ ...filters, sort: "price" }))).toEqual(
      NO_FILTERS
    );
    // A format is written into a search: only letters are one.
    expect(
      readFilters(JSON.stringify({ ...filters, format: "modern or t:land" }))
    ).toEqual(NO_FILTERS);
    expect(filtersKey("did:plc:abc", "3k")).toBe(
      "upkeep:filters:did:plc:abc/3k"
    );
  });
});

describe("the searches made before", () => {
  it("puts a search first when it is made again, once, however it was spaced or in whatever case", () => {
    expect(remembered(["t:elf", "o:draw"], "  O:Draw ")).toEqual([
      "O:Draw",
      "t:elf"
    ]);
    expect(remembered(["t:elf"], "kw:flying   mv<=2")).toEqual([
      "kw:flying mv<=2",
      "t:elf"
    ]);
  });

  it("keeps the last six, and nothing for a search of no words", () => {
    const six = ["a", "b", "c", "d", "e", "f"];

    expect(remembered(six, "g")).toEqual(["g", "a", "b", "c", "d", "e"]);
    expect(remembered(six, "   ")).toEqual(six);
  });

  it("reads back what it kept, and takes anything else for none", () => {
    expect(readRecent(JSON.stringify(["t:elf", "o:draw"]))).toEqual([
      "t:elf",
      "o:draw"
    ]);
    expect(readRecent(null)).toEqual([]);
    expect(readRecent('{"a":1}')).toEqual([]);
    expect(readRecent("[")).toEqual([]);
  });

  it("shows the cards found as the browser kept, and as their pictures to a browser that kept nothing or something else", () => {
    expect(readShown(JSON.stringify("list"))).toBe("list");
    expect(readShown(JSON.stringify("pictures"))).toBe("pictures");
    expect(readShown(null)).toBe("pictures");
    expect(readShown(JSON.stringify("table"))).toBe("pictures");
  });
});

describe("a search with a number before it", () => {
  it("reads the number as how many copies are meant, as a line of a decklist is written, and searches for the rest", () => {
    expect(counted("4 lightning bolt")).toEqual({
      count: 4,
      rest: "lightning bolt"
    });
    expect(counted("  20x   forest ")).toEqual({ count: 20, rest: "forest" });
    expect(counted("3 t:elf mv<=2")).toEqual({ count: 3, rest: "t:elf mv<=2" });
  });

  it("searches for a number that is not a count: one by itself, none of anything, and a year, which is a card's name", () => {
    expect(counted("4")).toEqual({ rest: "4" });
    expect(counted("0 bolt")).toEqual({ rest: "0 bolt" });
    expect(counted("1996 world champion")).toEqual({
      rest: "1996 world champion"
    });
    expect(counted("bolt 4")).toEqual({ rest: "bolt 4" });
  });
});
