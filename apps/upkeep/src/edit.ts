// A deck whose list was edited as text. Arena's lines say a card, how many and where; a record can say more of a card, which another app may have written, and which an edit of the list as text would otherwise drop from every card it kept.
import { isPrinting } from "@mtgkit/arena/deck";
import type { Deck, Slot } from "@mtgkit/lexicons";

/** The sections an Arena list has a block for. A record may have others, which another app wrote (a maybeboard, attractions), and which the list as text never shows. */
const listed = new Set(["commander", "companion", "mainboard", "sideboard"]);

/** The sections of `deck` that its list as text does not show, each with how many cards it has, in the order the deck first has them. */
export const unlisted = (
  deck: Deck
): Array<{ section: string; count: number }> =>
  [
    ...Map.groupBy(
      deck.slots.filter(({ section }) => !listed.has(section)),
      ({ section }) => section
    )
  ].map(([section, slots]) => ({
    section,
    count: slots.reduce((total, { quantity }) => total + quantity, 0)
  }));

/** Which card a slot is, wherever it is: its printing, or its name. */
export const cardKey = ({ card }: Slot): string =>
  isPrinting(card)
    ? card.scryfallId
    : `name:${String(card["name"]).toLowerCase()}`;

/** Which card a slot is, and where, as far as a line of Arena's says it: its card, in its section. */
const placeOf = (slot: Slot): string => `${slot.section} ${cardKey(slot)}`;

/** `before` with the cards of `slots`, read from the list as edited, called `name`. A card still in the list, in the same section, keeps its finish and its tags. The sections the list does not show are kept as they were, after it. Everything else of the deck is as it was: its format, description, tags, where it came from and when it was made. */
export const edited = (
  before: Deck,
  slots: readonly Slot[],
  name: string
): Deck => {
  // Each slot of before, by its card and section, in order: a card listed twice is matched twice, each with one of its slots.
  const was = Map.groupBy(before.slots, placeOf);
  return {
    ...before,
    name,
    slots: [
      ...slots.map((slot) => {
        const old = was.get(placeOf(slot))?.shift();
        return {
          ...slot,
          ...(old?.finish === undefined ? {} : { finish: old.finish }),
          ...(old?.tags === undefined ? {} : { tags: old.tags })
        };
      }),
      // What the list could not show, it could not have taken away.
      ...before.slots.filter(({ section }) => !listed.has(section))
    ]
  };
};
