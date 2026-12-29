import { listDecks } from "@mtgkit/decklist-tile/decks";
import { defineHandler } from "void";
import { listPrivate } from "../src/private.ts";
import { privateReader, signedIn } from "../src/session.ts";
import { keyOf, together } from "../src/visibility.ts";

// The names of the decks of whoever is signed in, and where each is, for the palette (src/keys/palette.tsx, pages/_finds.ts) to find a deck by its name from any page. Asked for when the palette is opened, and not sent with every page: listing them is a request to the person's own server, which a page that never opens the palette has no use for. Nothing of the cards is looked up, as the front page does to draw each deck: a name is all that is typed.
export const GET = defineHandler(async (c) => {
  if (!c.get("account")) {
    return c.json({ decks: [] }, 401, { "Cache-Control": "no-store" });
  }
  const { did, handle } = signedIn(c);
  const reader = privateReader(c);
  // Its private decks with its public ones (src/visibility.ts): a deck is found by its name whoever may see it.
  const [open, hidden] = await Promise.all([
    listDecks(handle, did),
    reader ? listPrivate(reader) : []
  ]);
  const listed = together(open, hidden);
  return c.json(
    {
      // Whose they are, which with a deck's key is where its one page is (pages/index.server.ts).
      repo: did,
      decks: listed.flatMap(({ uri, deck }) =>
        // A record another tool wrote under the same collection, which this app cannot read as a deck, has no name to be found by.
        deck
          ? [
              {
                rkey: keyOf(uri),
                name: deck.name ?? "Untitled deck",
                cards: deck.slots
                  .filter(({ section }) => section === "mainboard")
                  .reduce((count, { quantity }) => count + quantity, 0)
              }
            ]
          : []
      )
    },
    200,
    // Whose decks they are is who asked, and the list changes as decks are saved.
    { "Cache-Control": "private, no-store" }
  );
});
