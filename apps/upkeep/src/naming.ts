// The page's one worker that matches names against the name of every card (src/names.worker.ts), for the field a deck's list is typed or pasted into (pages/decks/_arena.tsx).
import type { Answered, Asked } from "./names.worker.ts";
import { asker } from "./worker.ts";

const names = asker<Asked, Answered>(
  () =>
    new Worker(new URL("./names.worker.ts", import.meta.url), {
      type: "module"
    })
);

/** The card a name is read as, or that the list of names could not be had. */
export const askNames = names.ask;

/** Stops the worker, which goes with the page that matches names. */
export const stopNames = names.stop;
