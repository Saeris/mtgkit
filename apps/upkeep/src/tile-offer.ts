// What a deck's page says of the deck's Web Tile (src/tiles.ts), with no page in it: the tile where there is one, by its address and by where it can be seen, or, to the deck's owner alone, why there is none; and whether the tile is out of step with the deck, which the page puts right when it is the owner who has it open.

// Where a tile can be seen as an app that knows tiles shows it: appmosphe.re lists every tile on the network by itself, each at `/@<handle>/<record key>`. It names no address by an account's DID, so a deck whose account has no handle is offered no page there.
const SHOWN_AT = "https://appmosphe.re";

/** A deck's tile as a page offers it: its address (`at://…`), which an app that knows tiles is given, its page where one shows it, and whether whoever is looking can have it made again, which is the deck's owner. Or why the deck has none: it is legal in no format, or its tile is being made now, behind the page that says so. */
export type TileOffer =
  | { uri: string; page?: string; mine: boolean }
  | { missing: "unplayable" | "making" };

/** What a page offers of a deck's tile. `uri` is the tile's address where the deck's owner's repository has one. Nothing, where the deck has none and whoever is looking could do nothing about it. */
export const tileOffer = ({
  uri,
  handle,
  rkey,
  mine,
  playable
}: {
  uri: string | null;
  /** The account's handle, where it has one that leads back to it. */
  handle: string | undefined;
  rkey: string;
  /** Whether the deck is whoever is looking's own. */
  mine: boolean;
  /** Whether the deck is legal in a format, which is when the app keeps it a tile. */
  playable: boolean;
}): TileOffer | undefined => {
  if (uri !== null) {
    return {
      uri,
      ...(handle === undefined
        ? {}
        : { page: `${SHOWN_AT}/@${handle}/${rkey}` }),
      mine
    };
  }
  // A deck that can be played and has no tile is one whose owner's page has just asked for it (`tileDue`); one that cannot be played has to become playable. Nobody else is told what a deck lacks.
  return mine ? { missing: playable ? "making" : "unplayable" } : undefined;
};

/**
 * Whether a deck's tile is out of step with the deck: a deck that can be played has none, or has one made before the deck was last saved (a tile is made behind a save, and one that could not be made then is the deck as it was), or has one made another way than tiles are made now, which no save of the deck would ever put right; or a deck that can no longer be played still has one, which says it is legal where it is not.
 *
 * `tile` is what the deck's tile says, where it has one: when it was made (`createdAt`) and what made it (`generator`). `saved` is when the deck was last saved, and `generator` what a tile made now says made it (src/tiles.ts).
 */
export const tileDue = ({
  tile,
  saved,
  playable,
  generator
}: {
  tile: { createdAt?: string; generator?: string } | undefined;
  saved: string;
  playable: boolean;
  generator: string;
}): boolean => {
  if (!playable || tile === undefined) {
    return playable !== (tile !== undefined);
  }
  // A tile that does not say what made it was made before tiles said, which is another way.
  if (tile.generator !== generator) {
    return true;
  }
  const at = Date.parse(saved);
  // A deck that does not say when it was saved, as one written by something else might not, has no tile older than it. A tile that does not say when it was made is taken to be older than any deck.
  return !Number.isNaN(at) && !(Date.parse(tile.createdAt ?? "") >= at);
};
