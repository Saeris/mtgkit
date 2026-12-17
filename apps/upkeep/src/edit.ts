// A deck whose list was edited as text. Arena's lines say a card, how many and where; a record can say more of a card, which another app may have written, and which an edit of the list as text would otherwise drop from every card it kept.
import { isPrinting } from "@mtgkit/arena/deck";
import type { Deck, Slot } from "@mtgkit/lexicons";

/** Which card a slot is, and where, as far as a line of Arena's says it: its printing, or its name, in its section. */
const placeOf = ({ card, section }: Slot): string =>
  `${section} ${isPrinting(card) ? card.scryfallId : `name:${String(card["name"]).toLowerCase()}`}`;

/** `before` with the cards of `slots`, read from the list as edited, called `name`. A card still in the list, in the same section, keeps its finish and its tags. Everything else of the deck is as it was: its format, description, tags, where it came from and when it was made. */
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
    slots: slots.map((slot) => {
      const old = was.get(placeOf(slot))?.shift();
      return {
        ...slot,
        ...(old?.finish === undefined ? {} : { finish: old.finish }),
        ...(old?.tags === undefined ? {} : { tags: old.tags })
      };
    })
  };
};
