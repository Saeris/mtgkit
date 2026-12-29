// Which formats a saved deck is legal in, for its page and for the list of decks: the record's cards by their boards, each with what Scryfall says of it, given to @mtgkit/formats.
import { cardOf, type Card } from "@mtgkit/decklist-tile/decks";
import {
  check,
  checkAll,
  formats,
  type Decklist,
  type Entry,
  type Problem
} from "@mtgkit/formats";
import type { Deck } from "@mtgkit/lexicons";
import { formatName } from "@mtgkit/scrykit/dataset";

/** One kind of fault a format finds with a deck's cards, and the cards it finds it with. */
export interface Fault {
  /** The kind, by @mtgkit/formats' code for it. */
  code: Problem["code"];
  /** The first few of the cards, each as the list calls it, with how many the deck has of it where how many is the fault. */
  cards: string[];
  /** How many more cards there are. */
  more: number;
}

/** A format's answer, as a page shows it. */
export interface Legality {
  format: string;
  name: string;
  legal: boolean;
  /** How many things keep the deck out of the format: none where it is legal. A page puts the formats a deck is nearest to first by it. */
  count: number;
  /** Why not, where it is the deck's shape (its size, its sideboard, whether it has a commander): each as a sentence. */
  shape: string[];
  /** Why not, where it is the deck's cards: by kind, in the order the format finds them, so that thirty cards a format does not have are one line and not thirty sentences. */
  faults: Fault[];
}

// The cards named for one kind of fault: enough to see what kind of deck it is not, in a card that is read at a glance.
const SHOWN = 6;

// The faults that are how many of a card there are, which the card's name alone does not say.
const COUNTED = new Set<Problem["code"]>(["too-many-copies", "restricted"]);

/** The problems that are about a card, by kind, and those that are about the deck as sentences. */
const sorted = (
  problems: readonly Problem[],
  quantities: ReadonlyMap<string, number>
): Pick<Legality, "shape" | "faults"> => {
  const kinds = Map.groupBy(
    problems.filter(({ card }) => card !== undefined),
    ({ code }) => code
  );
  return {
    shape: problems
      .filter(({ card }) => card === undefined)
      .map(({ message }) => message),
    faults: [...kinds].map(([code, found]) => ({
      code,
      cards: found
        .slice(0, SHOWN)
        .map(({ card = "" }) =>
          COUNTED.has(code) ? `${quantities.get(card) ?? ""} ${card}` : card
        ),
      more: Math.max(0, found.length - SHOWN)
    }))
  };
};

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
  const list = listOf(deck, cards);
  // How many of a card the deck has, as a format counts it: over every board it plays, which the sideboard is not where the format has none.
  const { sideboard, ...played } = list;
  const quantities = [
    Object.values(played).flat(),
    Object.values(list).flat()
  ].map((entries) => {
    const counted = new Map<string, number>();
    for (const { name, quantity } of entries) {
      counted.set(name, (counted.get(name) ?? 0) + quantity);
    }
    return counted;
  });
  return checkAll(list).map(({ format, name, legal, problems }) => ({
    format,
    name,
    legal,
    count: problems.length,
    ...sorted(
      problems,
      quantities[
        formats.some(({ key, commander }) => key === format && commander)
          ? 0
          : 1
      ] ?? new Map()
    )
  }));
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

/**
 * The formats a deck is played in, of those it was checked against (`legalityOf`): where it is listed among everyone's decks, and whether it has a tile at all.
 *
 * A deck that says which format it is for (the record's `format`) is a deck of that format alone: a Pioneer deck is legal in Modern and in Legacy too, where nobody would look for it, and listed under each it is two decks out of three that are in the wrong place. One that does not say is played wherever it is legal, which is all there is to go by. A deck that says a format it is not legal in is played nowhere, however many others would have it: it is not yet the deck it says it is. Neither is one for a format whose rules are not known here (a draft, a cube), which nothing can say is legal.
 */
export const playedIn = (
  { format }: Pick<Deck, "format">,
  formats_: readonly Legality[]
): Legality[] =>
  formats_.filter(
    (one) => one.legal && (format === undefined || one.format === format)
  );

/** The formats with the one the deck says it is for first, where it is among them, and the rest in the order they were in: what names a deck's formats names that one before the others. */
export const declaredFirst = <One extends Pick<Legality, "format">>(
  { format }: Pick<Deck, "format">,
  formats_: readonly One[]
): One[] => [
  ...formats_.filter((one) => one.format === format),
  ...formats_.filter((one) => one.format !== format)
];

/** The format a deck says it is for, as a page names it. */
export interface Declared {
  format: string;
  name: string;
}

/** The format the deck says it is for, where it says, by the name Scryfall's key for it reads as: a format another app wrote, or one with no rules to check (a cube, a draft), is still what the deck is for. */
export const declaredOf = ({
  format
}: Pick<Deck, "format">): Declared | undefined =>
  format === undefined ? undefined : { format, name: formatName(format) };
