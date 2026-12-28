// Where a deck's tile comes from in the Worker (src/tiles.ts): the deck's cards as its page has them, the art from the app's own copy of the pictures, and the tile's files from the bundle, but for the symbols' sprite, which is one of the app's static files.
import { env as bindings } from "cloudflare:workers";
import face from "@mtgkit/beleren/files/beleren-latin-700-normal.woff2?inline";
import { viewDeck, type DeckView } from "@mtgkit/decklist-tile/decks";
import css from "@mtgkit/decklist-tile/files/tile.css?raw";
// oxlint-disable-next-line import/default -- the script as text, which is what `?raw` makes of any file: the lint reads the file itself, which exports nothing.
import script from "@mtgkit/decklist-tile/files/tile.js?raw";
import type { TileAssets } from "@mtgkit/decklist-tile/tile";
import mana from "@mtgkit/mana/css?raw";
import sprite from "@mtgkit/mana/sprite.svg?url";
import b from "@mtgkit/mana/svg/b.svg?raw";
import c from "@mtgkit/mana/svg/c.svg?raw";
import g from "@mtgkit/mana/svg/g.svg?raw";
import r from "@mtgkit/mana/svg/r.svg?raw";
import u from "@mtgkit/mana/svg/u.svg?raw";
import w from "@mtgkit/mana/svg/w.svg?raw";
import { legalityOf } from "./legality.ts";
import { ourCopy } from "./pictures.ts";
import { previewOf, type Preview } from "./preview.ts";
import { cardsOf, indexLookups, sets } from "./scryfall.ts";
import type { TileSources } from "./tiles.ts";

/** The Worker's own static files, as its `ASSETS` binding has them. */
interface Fetcher {
  fetch: (request: Request) => Promise<Response>;
}

const isFetcher = (binding: unknown): binding is Fetcher =>
  typeof binding === "object" &&
  binding !== null &&
  "fetch" in binding &&
  typeof binding.fetch === "function";

// The whole sprite is two thirds of a megabyte, of which a tile carries the few glyphs it draws. It is not in the Worker's bundle, which has a size it may not pass: it is the file the app's pages already load their symbols from, read from the Worker's own static files, which asks nothing of the network.
const spriteOf = async (): Promise<string> => {
  // Asked of the binding itself, and not of a copy of what it has: its `fetch` is the binding's own, and refuses to be called as anything else's.
  const assets: unknown = Reflect.get(bindings, "ASSETS");
  if (!isFetcher(assets)) {
    throw new Error("the app's files are not bound as ASSETS");
  }
  const response = await assets.fetch(
    new Request(new URL(sprite, "https://assets.invalid"))
  );
  if (!response.ok) {
    throw new Error(
      `the symbols' sprite is not among the app's files: ${response.status}`
    );
  }
  return response.text();
};

/**
 * The sources of one tile. `art` is what has the bytes of a cover's art, and `draw` what draws a deck's preview as a JPEG over that art, or says it could not (durable-objects/account.ts).
 *
 * The cards are the ones kept for the deck's page, or else the card index's, and never asked of Scryfall's API: a tile is made behind a save, and the deck's page, shown next, asks for the same cards at the same moment.
 */
export const tileSources = (
  art: (cover: DeckView["cover"]) => Promise<Uint8Array | undefined>,
  draw: (
    preview: Preview,
    art: Uint8Array | undefined
  ) => Promise<Uint8Array | undefined>
): TileSources => ({
  cards: async (deck) => cardsOf(deck, indexLookups()),
  codes: sets,
  // The cover as a page names it, at the app's own copy of the picture, which is where its bytes are had from.
  art: async (deck, catalogue) => art(viewDeck(deck, catalogue, ourCopy).cover),
  // The preview the deck's page makes of it (src/public-deck.ts), so that the tile's picture is the one a link to the deck unfurls with, signed as the tile is.
  picture: async (deck, catalogue, { art: bytes, by }) =>
    draw(
      {
        ...previewOf(
          viewDeck(deck, catalogue, ourCopy),
          legalityOf(deck, catalogue.cards)
        ),
        ...(by === undefined ? {} : { by })
      },
      bytes
    ),
  assets: async (): Promise<TileAssets> => ({
    css,
    script,
    mana,
    sprite: await spriteOf(),
    // `atob` rather than `Uint8Array.fromBase64`, as the link picture's fonts are read (src/preview-picture.tsx).
    face: Uint8Array.from(atob(face.slice(face.indexOf(",") + 1)), (char) =>
      char.charCodeAt(0)
    ),
    marks: { w, u, b, r, g, c }
  })
});
