// The page's one worker that searches the cards (src/search.worker.ts), for whatever on the page has a search to ask of it: the gallery of the deck's editor, and the palette while a deck is edited. One, because the worker reads the whole search file into memory, and two would each hold a copy of every card.
import type { Answered, Asked } from "./search.worker.ts";
import { asker } from "./worker.ts";

const cards = asker<Asked, Answered>(
  () =>
    new Worker(new URL("./search.worker.ts", import.meta.url), {
      type: "module"
    })
);

/** What a search finds, or that the search file could not be had. */
export const askCards = cards.ask;

/** Stops the worker, which goes with the page that searches. */
export const stopCards = cards.stop;
