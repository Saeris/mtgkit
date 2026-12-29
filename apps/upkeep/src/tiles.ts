// A deck's Web Tile (https://dasl.ing/tiles.html), which the app keeps in the deck's own repository for as long as the deck can be played: the deck as a small page with all of its files, published as an `ing.dasl.masl` record, which an app that knows tiles shows where a link would otherwise be a picture. It is the deck's link picture, whole and to be used (@mtgkit/decklist-tile).
// One tile for each deck, at the deck's own record key, written over each time the deck is saved: a tile is a snapshot, and a new record for each save would leave every deck the deck has ever been in its owner's repository. Anything that follows the network's tile records finds it there, as appmosphe.re does, so a deck gets one only while it is legal in a format, which is also what lists it among everyone's decks (src/listing.ts): a few cards saved to try the app out are not published as a tile.
// Nothing here reaches anything by itself: the account, and where the cards, the art and the tile's files come from, are handed in (durable-objects/account.ts, src/tile-sources.ts).
import type { SetCode } from "@mtgkit/arena/deck";
import {
  PdsError,
  readDeckVersion,
  type Card,
  type Catalogue,
  type Session
} from "@mtgkit/decklist-tile/decks";
import {
  drawTile,
  publishTile,
  removeTile,
  VERSION,
  type TileAssets
} from "@mtgkit/decklist-tile/tile";
import { DECK, type Deck } from "@mtgkit/lexicons";
import { declaredFirst, legalityOf, playedIn } from "./legality.ts";
import { HEIGHT, WIDTH } from "./preview.ts";

// The app's own way of making a tile, beside the package's (`VERSION`): the picture it draws for one (src/preview-picture.tsx) and the art it hands over. Raised when a tile made now would have another picture or other art than the tile made of the same deck before.
const OURS = 1;

/** What the app says made each tile it keeps: the package's way of making one and its own. A tile that says anything else was made another way, by an older build of the app or by something that is not the app, and is made again when its owner next opens its deck (src/tile-offer.ts): a tile is a snapshot, and one made before the tile had tabs would otherwise never have them. */
export const GENERATOR = `upkeep ${VERSION}.${OURS}`;

/** Where a tile's parts come from. */
export interface TileSources {
  /** What Scryfall says of the deck's cards. An error, when they cannot be looked up just now. */
  cards: (deck: Deck) => Promise<Card[]>;
  /** Scryfall's set codes. */
  codes: () => Promise<SetCode[]>;
  /** The art of the card that stands for the deck, a WebP, or nothing when it cannot be had: the tile is made without it. */
  art: (deck: Deck, catalogue: Catalogue) => Promise<Uint8Array | undefined>;
  /** The deck as the picture a link to it unfurls with (src/preview-picture.tsx), a JPEG of that picture's size, over `art` where there is any, or nothing when it cannot be drawn: the tile is made without it. `by` is whose deck it is, as the tile says it. */
  picture: (
    deck: Deck,
    catalogue: Catalogue,
    shown: { art?: Uint8Array; by?: string }
  ) => Promise<Uint8Array | undefined>;
  /** The files every tile carries. */
  assets: () => Promise<TileAssets>;
}

/** What became of a deck's tile: written as the deck now is, or taken away (or left not there) because the deck is gone or can no longer be played. */
export type Kept = "published" | "removed";

/**
 * Brings the tile of the account's deck at `rkey` in step with the deck as it is now, read again from its repository: whatever was saved last is what the tile is of, whichever save asked.
 *
 * `by` is whose deck it is, as the tile says it. An error, when the deck's cards cannot be looked up or the account's server refuses: the tile is then as it was, and is put right by the deck's next save.
 */
export const keepTile = async (
  account: Session,
  rkey: string,
  { by, now }: { by?: string; now: string },
  sources: TileSources
): Promise<Kept> => {
  const uri = `at://${account.did}/${DECK}/${rkey}`;
  let found;
  try {
    found = await readDeckVersion(account.handle, uri);
  } catch (error) {
    if (error instanceof PdsError && error.code === "RecordNotFound") {
      // The deck was deleted: left behind, its tile would be a deck that leads nowhere.
      await removeTile(account, rkey);
      return "removed";
    }
    throw error;
  }
  const { deck, cid } = found;
  const catalogue = {
    sets: await sources.codes(),
    cards: await sources.cards(deck)
  };
  const formats = legalityOf(deck, catalogue.cards);
  if (playedIn(deck, formats).length === 0) {
    // Not a deck to publish, or no longer one: a tile from when it was would say it is legal where it is not, or that it is a deck of a format it is not legal in.
    await removeTile(account, rkey);
    return "removed";
  }
  const art = await sources.art(deck, catalogue);
  // What a host shows of the tile where it shows a picture and runs nothing: the card of a link to the tile's page was the tile's icon, a mana mark, until the tile had this.
  const picture = await sources.picture(deck, catalogue, {
    ...(art === undefined ? {} : { art }),
    ...(by === undefined ? {} : { by })
  });
  const tile = drawTile(
    deck,
    catalogue,
    await sources.assets(),
    { uri, cid },
    {
      ...(by === undefined ? {} : { by }),
      generator: GENERATOR,
      // Every format it is legal in, the one it says it is for first.
      legal: declaredFirst(
        deck,
        formats.filter((format) => format.legal)
      ).map(({ name }) => name),
      ...(art === undefined
        ? {}
        : { art: { bytes: new Uint8Array(art), contentType: "image/webp" } }),
      ...(picture === undefined
        ? {}
        : {
            picture: {
              bytes: new Uint8Array(picture),
              contentType: "image/jpeg",
              width: WIDTH,
              height: HEIGHT
            }
          })
    }
  );
  await publishTile(account, tile, now, rkey);
  return "published";
};
