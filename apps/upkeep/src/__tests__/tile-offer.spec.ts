import { describe, expect, it } from "vitest";
import { tileOffer } from "../tile-offer.ts";

const deck = {
  uri: null,
  handle: "alice.test",
  rkey: "3kdeck",
  mine: true,
  playable: true
};
const tile = "at://did:plc:alice/ing.dasl.masl/3kdeck";

describe("what a deck's page offers of its tile", () => {
  it("offers a tile to anyone, by its address and by the page of it an app that shows tiles has", () => {
    // The address is what an app that knows tiles is given; the page is where someone without such an app sees what it is. Both are as public as the tile, so a visitor is offered what the owner is.
    expect(tileOffer({ ...deck, uri: tile, mine: false })).toEqual({
      uri: tile,
      page: "https://appmosphe.re/@alice.test/3kdeck"
    });
    expect(tileOffer({ ...deck, uri: tile })).toEqual(
      tileOffer({ ...deck, uri: tile, mine: false })
    );
  });

  it("offers no page for an account without a handle, since that page has no address by a DID", () => {
    // A link made from a DID would lead to a page that is not there.
    expect(tileOffer({ ...deck, uri: tile, handle: undefined })).toEqual({
      uri: tile
    });
  });

  it("tells a deck's owner why it has no tile, by what would give it one", () => {
    // A deck legal nowhere gets a tile by becoming playable; a playable deck without one was saved before tiles were kept, and gets one at its next save. Told the wrong one, its owner would save a handful of cards again and again and wait for a tile.
    expect(tileOffer({ ...deck, playable: false })).toEqual({
      missing: "unplayable"
    });
    expect(tileOffer(deck)).toEqual({ missing: "unsaved" });
  });

  it("says nothing of a missing tile to anyone but the deck's owner", () => {
    // A visitor can do nothing about it, and a deck's page is not where its owner's unfinished business is told to others.
    expect(tileOffer({ ...deck, mine: false })).toBeUndefined();
    expect(
      tileOffer({ ...deck, mine: false, playable: false })
    ).toBeUndefined();
  });
});
