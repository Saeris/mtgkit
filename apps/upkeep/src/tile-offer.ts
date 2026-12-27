// What a deck's page says of the deck's Web Tile (src/tiles.ts), with no page in it: the tile where there is one, by its address and by where it can be seen, or, to the deck's owner alone, why there is none.

// Where a tile can be seen as an app that knows tiles shows it: appmosphe.re lists every tile on the network by itself, each at `/@<handle>/<record key>`. It names no address by an account's DID, so a deck whose account has no handle is offered no page there.
const SHOWN_AT = "https://appmosphe.re";

/** A deck's tile as a page offers it: its address (`at://…`), which an app that knows tiles is given, and its page where one shows it. Or why the deck has none: it is legal in no format, or it was last saved before tiles were kept. */
export type TileOffer =
  | { uri: string; page?: string }
  | { missing: "unplayable" | "unsaved" };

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
        : { page: `${SHOWN_AT}/@${handle}/${rkey}` })
    };
  }
  // Either is put right by saving the deck, which only its owner can do: nobody else is told what a deck lacks.
  return mine ? { missing: playable ? "unsaved" : "unplayable" } : undefined;
};
