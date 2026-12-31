// The page's one worker that searches the cards (src/search.worker.ts), for whatever on the page has a search to ask of it: the gallery of the deck's editor, the palette while a deck is edited, and the page of every card. One, because the worker reads the whole search file into memory, and two would each hold a copy of every card.
import type { SearchPaths } from "./search.ts";
import type { Answered, Asked, Named, Naming } from "./search.worker.ts";
import { asker } from "./worker.ts";

const cards = asker<Asked | Named, Answered | Naming>(
  () =>
    new Worker(new URL("./search.worker.ts", import.meta.url), {
      type: "module"
    })
);

/** What a search finds, or that the search file could not be had. */
export const askCards = async (
  asking: Omit<Asked, "id">
): Promise<Answered> => {
  const answer = await cards.ask(asking);
  return "oracle" in answer ? { id: answer.id, failed: true } : answer;
};

/** The Oracle id of the card at `row` of the search file at these addresses, which the card's own page is named by: null where the cards kept here have no ids yet. Throws where the ids could not be had, to be asked for again. */
export const askOracle = async (
  parts: SearchPaths,
  row: number
): Promise<string | null> => {
  const answer = await cards.ask({ parts, oracle: row });
  if ("oracle" in answer) {
    return answer.oracle;
  }
  throw new Error("The cards' ids could not be had.");
};

/** Stops the worker, which goes with the page that searches. */
export const stopCards = cards.stop;
