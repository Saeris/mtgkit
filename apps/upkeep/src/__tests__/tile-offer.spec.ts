import { describe, expect, it } from "vitest";
import { tileDue, tileOffer } from "../tile-offer.ts";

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
      page: "https://appmosphe.re/@alice.test/3kdeck",
      mine: false
    });
    // Its owner is offered the same, and to have it made again, which nobody else can: the tile is in the owner's repository.
    expect(tileOffer({ ...deck, uri: tile })).toEqual({
      uri: tile,
      page: "https://appmosphe.re/@alice.test/3kdeck",
      mine: true
    });
  });

  it("offers no page for an account without a handle, since that page has no address by a DID", () => {
    // A link made from a DID would lead to a page that is not there.
    expect(tileOffer({ ...deck, uri: tile, handle: undefined })).toEqual({
      uri: tile,
      mine: true
    });
  });

  it("tells a deck's owner why it has no tile: it cannot be played, or it is being made", () => {
    // A deck legal nowhere gets a tile by becoming playable. A playable deck without one is having it made behind the page that says so, since its owner has the page open (`tileDue`): told to save it, its owner would find the editor saves nothing that changed nothing.
    expect(tileOffer({ ...deck, playable: false })).toEqual({
      missing: "unplayable"
    });
    expect(tileOffer(deck)).toEqual({ missing: "making" });
  });

  it("says nothing of a missing tile to anyone but the deck's owner", () => {
    // A visitor can do nothing about it, and a deck's page is not where its owner's unfinished business is told to others.
    expect(tileOffer({ ...deck, mine: false })).toBeUndefined();
    expect(
      tileOffer({ ...deck, mine: false, playable: false })
    ).toBeUndefined();
  });
});

// A tile is made behind a save. The owner's next visit to the deck's page is what puts right a save whose tile was never made or could not be: asked for when it is not due, every visit would spend the dozen calls a tile is; not asked for when it is, a deck keeps no tile, or the tile of the deck it used to be.
describe("whether a deck's tile is out of step with the deck", () => {
  const saved = "2026-12-28T12:00:00.000Z";
  // What a tile made now says made it.
  const generator = "upkeep 2.1";

  it("is, for a deck that can be played and has none", () => {
    expect(tileDue({ generator, tile: undefined, saved, playable: true })).toBe(
      true
    );
  });

  it("is, for a tile made before the deck was last saved, and is not for one made at the save or after it", () => {
    const made = (createdAt: string): boolean =>
      tileDue({
        generator,
        tile: { createdAt, generator },
        saved,
        playable: true
      });
    expect(made("2026-12-26T09:00:00.000Z")).toBe(true);
    expect(made(saved)).toBe(false);
    expect(made("2026-12-28T12:00:04.000Z")).toBe(false);
    // The same moment written with another offset is the same moment.
    expect(made("2026-12-28T04:00:04.000-08:00")).toBe(false);
  });

  it("is, for a tile that does not say when it was made, which is then made once and says", () => {
    expect(
      tileDue({ generator, tile: { generator }, saved, playable: true })
    ).toBe(true);
    expect(
      tileDue({
        generator,
        tile: { createdAt: "yesterday", generator },
        saved,
        playable: true
      })
    ).toBe(true);
  });

  it("is, for a tile made another way than tiles are made now, however lately, and for one that does not say what made it", () => {
    // A tile is a snapshot: one made before tiles had tabs has none until it is made again, and no save of a deck nobody is changing would ever make it. What made it is all that tells it from a tile made today.
    const made = (says: { generator?: string }): boolean =>
      tileDue({
        generator,
        tile: { createdAt: "2026-12-28T12:00:04.000Z", ...says },
        saved,
        playable: true
      });
    expect(made({ generator })).toBe(false);
    expect(made({ generator: "upkeep 1.1" })).toBe(true);
    expect(made({ generator: "something else 2.1" })).toBe(true);
    expect(made({})).toBe(true);
  });

  it("is not, for a deck that does not say when it was saved: no tile is older than it, and one asked for on every visit would never stop being asked for", () => {
    expect(
      tileDue({
        generator,
        tile: { createdAt: saved, generator },
        saved: "",
        playable: true
      })
    ).toBe(false);
  });

  it("is, for a deck that can no longer be played and still has a tile saying it can, and is not for one with none", () => {
    expect(
      tileDue({
        generator,
        tile: { createdAt: saved, generator },
        saved,
        playable: false
      })
    ).toBe(true);
    expect(
      tileDue({ generator, tile: undefined, saved, playable: false })
    ).toBe(false);
  });
});
