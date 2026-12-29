// What the list of everyone's decks keeps of a deck (src/listing.ts), so that it can be drawn and searched (src/browse.ts) with no card looked up again. It is apart from how a page's own decks look (src/look.ts) because that looks cards up, which only a Worker can, and this is told them.
import { cardOf, viewDeck, type Card } from "@mtgkit/decklist-tile/decks";
import type { SetCode } from "@mtgkit/arena/deck";
import type { Deck } from "@mtgkit/lexicons";
import { legalityOf, playedIn } from "./legality.ts";
import type { Look } from "./look.ts";
import { ourCopy } from "./pictures.ts";

/** A deck as the list of everyone's decks keeps it (src/listing.ts): its look, every format it is played in (src/legality.ts), by their keys, and the names of the cards it plays, each once. */
export interface Indexed extends Look {
  formats: string[];
  plays: string[];
}

/** A deck as the list of everyone's decks keeps it, from what Scryfall says of its cards. The cards it plays are those of its boards that are played with: what is set aside as maybes is not the deck. */
export const indexFrom = (
  deck: Deck,
  codes: SetCode[],
  cards: Card[]
): Indexed => {
  const catalogue = { sets: codes, cards };
  const { cover, colours } = viewDeck(deck, catalogue, ourCopy);
  // The formats it is listed under: the one it says it is for, where it says, and is legal in.
  const legal = playedIn(deck, legalityOf(deck, cards));
  const [first] = legal;
  return {
    ...(cover === undefined ? {} : { cover }),
    colours,
    ...(first === undefined ? {} : { format: first.name }),
    formats: legal.map(({ format }) => format),
    plays: [
      ...new Set(
        deck.slots
          .filter(({ section }) => section !== "maybeboard")
          // Scryfall's name for the card where it has one, as the deck's page calls it.
          .map(
            (slot) => cardOf(slot, catalogue)?.name ?? String(slot.card["name"])
          )
      )
    ]
  };
};
