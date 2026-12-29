import type { ListedDeck } from "@mtgkit/decklist-tile/decks";
import { describe, expect, it } from "vitest";
import { keyOf, together } from "../visibility.ts";

const did = "did:plc:alice";
const space = `at:space/${did}/dev.mtgkit.test.deckbox/self`;
const open = (rkey: string): ListedDeck => ({
  uri: `at://${did}/dev.mtgkit.test.deck/${rkey}`,
  cid: `cid-open-${rkey}`
});
const hidden = (rkey: string): ListedDeck => ({
  uri: `${space}/${did}/dev.mtgkit.test.deck/${rkey}`,
  cid: `cid-hidden-${rkey}`
});
const said = (
  decks: readonly ListedDeck[],
  kept: readonly ListedDeck[]
): string[] =>
  together(decks, kept).map(
    ({ uri, visibility }) => `${keyOf(uri)} ${visibility}`
  );

describe("an account's decks of both kinds as one list", () => {
  // A deck's page has one address, `/at/<did>/<key>`, wherever the deck is kept: the key is what the list links by, and it is the same part of either address.
  it("reads a deck's key from its address, in a repository or in a space", () => {
    expect(keyOf(open("3kaaa").uri)).toBe("3kaaa");
    expect(keyOf(hidden("3kaaa").uri)).toBe("3kaaa");
  });

  // Its owner looks for a deck by when they made it, not by who can see it: two lists, or the private ones after the rest, would put the deck made a minute ago under ones made last year.
  it("puts the newest first whichever kind it is, and says which each is", () => {
    expect(
      said([open("3kccc"), open("3kaaa")], [hidden("3kddd"), hidden("3kbbb")])
    ).toEqual([
      "3kddd private",
      "3kccc public",
      "3kbbb private",
      "3kaaa public"
    ]);
  });

  // A deck marked private that anyone can read is the worse mistake of the two: its owner would go on writing in it what they meant for nobody. So a key in both places, as a move that failed halfway would leave, is the public deck, which is the one the address shows, and it is listed once.
  it("lists a key that is in both once, as the deck anyone can see", () => {
    const both = together([open("3kaaa")], [hidden("3kaaa"), hidden("3kbbb")]);
    expect(both.map(({ cid, visibility }) => `${cid} ${visibility}`)).toEqual([
      "cid-hidden-3kbbb private",
      "cid-open-3kaaa public"
    ]);
  });

  it("is the public decks alone for an account that keeps none private", () => {
    expect(said([open("3kbbb"), open("3kaaa")], [])).toEqual([
      "3kbbb public",
      "3kaaa public"
    ]);
    expect(said([], [])).toEqual([]);
  });
});
