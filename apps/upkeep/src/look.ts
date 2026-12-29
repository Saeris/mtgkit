// What tells one deck from another in a list of them: the front page's, of a person's own decks, and the list of everyone's (src/listing.ts).
import {
  viewDeck,
  type Card,
  type DeckView,
  type LookUp
} from "@mtgkit/decklist-tile/decks";
import type { SetCode } from "@mtgkit/arena/deck";
import type { Deck } from "@mtgkit/lexicons";
import { legalityOf, playedIn } from "./legality.ts";
import { ourCopy } from "./pictures.ts";
import { cardsOf, unanswered } from "./scryfall.ts";

/** The art that stands for a deck, its colours, and the format it is played in (src/legality.ts): the one it says it is for, or else the first it is legal in. */
export interface Look {
  cover?: NonNullable<DeckView["cover"]>;
  colours: string[];
  format?: string;
}

/** A deck's look, from what Scryfall says of its cards. */
export const lookFrom = (deck: Deck, codes: SetCode[], cards: Card[]): Look => {
  const { cover, colours } = viewDeck(deck, { sets: codes, cards }, ourCopy);
  const format = playedIn(deck, legalityOf(deck, cards))[0]?.name;
  return {
    ...(cover === undefined ? {} : { cover }),
    colours,
    ...(format === undefined ? {} : { format })
  };
};

/** A deck's look, for a page. Scryfall's, so without Scryfall a deck is listed by its name and size alone. */
export const lookOf = async (
  deck: Deck,
  codes: SetCode[],
  lookUp: LookUp
): Promise<Look> => {
  let cards: Card[] = [];
  try {
    cards = await cardsOf(deck, lookUp);
  } catch (error) {
    unanswered(error);
  }
  return lookFrom(deck, codes, cards);
};
