// Which formats a saved deck is legal in, for its page and for the list of decks: the record's cards by their boards, each with what Scryfall says of it, given to @mtgkit/formats.
import { cardOf, type Card } from "@mtgkit/decklist-tile/decks";
import { checkAll, type Entry } from "@mtgkit/formats";
import type { Deck } from "@mtgkit/lexicons";

/** A format's answer, as a page shows it. */
export interface Legality {
  format: string;
  name: string;
  legal: boolean;
  /** Why not, in sentences: the first few reasons, which are enough to see what kind of deck it is not. */
  problems: string[];
  /** How many more reasons there are. */
  more: number;
}

const SHOWN = 3;

/** The deck against every format whose rules are known. Nothing, when Scryfall gave no cards: with none of them known the answer would be no everywhere, and would say nothing of the deck. */
export const legalityOf = (deck: Deck, cards: Card[]): Legality[] => {
  if (cards.length === 0) {
    return [];
  }
  const board = (section: string): Entry[] =>
    deck.slots
      .filter((slot) => slot.section === section)
      .map((slot) => {
        const card = cardOf(slot, { sets: [], cards });
        return {
          quantity: slot.quantity,
          // Scryfall's name for the card where it has one, so that two printings of a card count as the one card they are.
          name: card?.name ?? String(slot.card["name"]),
          card
        };
      });
  return checkAll({
    commander: board("commander"),
    companion: board("companion"),
    mainboard: board("mainboard"),
    sideboard: board("sideboard")
  }).map(({ format, name, legal, problems }) => ({
    format,
    name,
    legal,
    problems: problems.slice(0, SHOWN).map(({ message }) => message),
    more: Math.max(0, problems.length - SHOWN)
  }));
};
