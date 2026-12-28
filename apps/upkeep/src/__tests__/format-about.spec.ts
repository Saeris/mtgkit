import { formats } from "@mtgkit/formats";
import { describe, expect, it } from "vite-plus/test";
import { aboutOf } from "../format-about.ts";

// What a format's name opens to on a deck's page is read by someone deciding whether the deck is one they can play: the rules it lists have to be the ones the deck was checked against, and not a second copy of them that can drift.
describe("what is said of a format", () => {
  it("lists the rules a sixty-card deck is checked against: its size as a least, four of a card, and its sideboard", () => {
    expect(aboutOf("modern")?.rules).toEqual([
      "At least 60 cards",
      "Up to 4 of a card, basic lands aside",
      "A sideboard of up to 15 cards"
    ]);
  });

  it("lists a commander format's own: an exact size with the commander in it, one of each card, the commander's colours, and no sideboard", () => {
    expect(aboutOf("commander")?.rules).toEqual([
      "Exactly 100 cards, the commander among them",
      "One of each card, basic lands aside",
      "Only cards of the commander's colours",
      "No sideboard"
    ]);
    // Standard Brawl is the commander format that is not a hundred cards.
    expect(aboutOf("standardbrawl")?.rules[0]).toBe(
      "Exactly 60 cards, the commander among them"
    );
  });

  it("is said of every format a deck is checked against, and of no other", () => {
    expect(formats.filter(({ key }) => aboutOf(key) === undefined)).toEqual([]);
    expect(aboutOf("oathbreaker")).toBeUndefined();
  });
});
