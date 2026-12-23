// Which formats a saved deck is legal in, for its page and for the list of decks: the record's cards by their boards, each with what Scryfall says of it, given to @mtgkit/formats.
import { cardOf, type Card } from "@mtgkit/decklist-tile/decks";
import {
  check,
  checkAll,
  formats,
  type Decklist,
  type Entry
} from "@mtgkit/formats";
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

/** The deck as its boards, each card with what Scryfall says of it. */
const listOf = (deck: Deck, cards: Card[]): Required<Decklist> => {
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
  return {
    commander: board("commander"),
    companion: board("companion"),
    mainboard: board("mainboard"),
    sideboard: board("sideboard")
  };
};

/** The deck against every format whose rules are known. Nothing, when Scryfall gave no cards: with none of them known the answer would be no everywhere, and would say nothing of the deck. */
export const legalityOf = (deck: Deck, cards: Card[]): Legality[] => {
  if (cards.length === 0) {
    return [];
  }
  return checkAll(listOf(deck, cards)).map(
    ({ format, name, legal, problems }) => ({
      format,
      name,
      legal,
      problems: problems.slice(0, SHOWN).map(({ message }) => message),
      more: Math.max(0, problems.length - SHOWN)
    })
  );
};

/** The board a deck of the format has beside its main one, which cards are added to next most: its commander's where the format has one, and its sideboard otherwise. */
export const besideOf = (format: string): "commander" | "sideboard" =>
  formats.some(({ key, commander }) => key === format && commander)
    ? "commander"
    : "sideboard";

/** A deck against the one format it is being built for, as its editor shows it while cards are added. */
export interface Check {
  format: string;
  name: string;
  legal: boolean;
  /** How many cards the format counts as the deck, its commander among them where it has one, and how many it asks for: exactly that many where it has a commander, and at least that many where it has not. */
  count: number;
  size: number;
  /** What is wrong other than how many cards there are, which the count says: every reason, as a sentence, in the order of the list. */
  problems: string[];
  /** What is wrong with a card, by its name as Scryfall has it, and by its front face's where it has two. */
  wrong: ReadonlyMap<string, string>;
}

const quantityOf = (entries: readonly Entry[]): number =>
  entries.reduce((sum, { quantity }) => sum + quantity, 0);

/** The deck against `format`, by Scryfall's key. Nothing for no format, for one whose deck-building rules are not known here, and when Scryfall gave no cards. */
export const checkOf = (
  deck: Deck,
  cards: Card[],
  format: string
): Check | undefined => {
  const rules = formats.find(({ key }) => key === format);
  if (rules === undefined || cards.length === 0) {
    return undefined;
  }
  const list = listOf(deck, cards);
  const { name, legal, problems } = check(list, rules.key);
  const rest = problems.filter(({ code }) => code !== "deck-size");
  const wrong = new Map<string, string>();
  for (const { card, message } of rest) {
    if (card !== undefined) {
      // By the name of its front face too, which is what the list calls a card that turns over or has an adventure.
      for (const called of new Set([card, card.split(" // ")[0] ?? card])) {
        wrong.set(
          called,
          [wrong.get(called), message].filter(Boolean).join(" ")
        );
      }
    }
  }
  return {
    format,
    name,
    legal,
    count:
      quantityOf(list.mainboard) +
      (rules.commander ? quantityOf(list.commander) : 0),
    size: rules.size,
    problems: rest.map(({ message }) => message),
    wrong
  };
};
