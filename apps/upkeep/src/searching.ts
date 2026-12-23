// The page's one worker that searches the cards (src/search.worker.ts), for whatever on the page has a search to ask of it: the gallery of the deck's editor, and the palette while a deck is edited. One, because the worker reads the whole search file into memory, and two would each hold a copy of every card.
import type { Answered, Asked } from "./search.worker.ts";

// Not started yet, started, or not to be: a worker that could not start is not tried again on this page.
let worker: Worker | null | undefined;
let asked = 0;
const waiting = new Map<number, (answer: Answered) => void>();

/** Everything still waiting is told there is no answer to wait for. */
const fail = (): void => {
  for (const [id, tell] of waiting) {
    tell({ id, failed: true });
  }
  waiting.clear();
};

const start = (): Worker => {
  const started = new Worker(new URL("./search.worker.ts", import.meta.url), {
    type: "module"
  });
  started.addEventListener("message", ({ data }: MessageEvent<Answered>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  });
  started.addEventListener("error", () => {
    started.terminate();
    worker = null;
    fail();
  });
  return started;
};

/** What a search finds, or that the search file could not be had. Each answer goes to whoever asked for it, in the order the questions were asked. */
export const askCards = async (
  asking: Omit<Asked, "id">
): Promise<Answered> => {
  asked += 1;
  const id = asked;
  if (worker === undefined) {
    try {
      worker = start();
    } catch {
      worker = null;
    }
  }
  const { promise, resolve } = Promise.withResolvers<Answered>();
  if (worker === null) {
    resolve({ id, failed: true });
  } else {
    waiting.set(id, resolve);
    worker.postMessage({ ...asking, id } satisfies Asked);
  }
  return promise;
};

/** Stops the worker, which goes with the page that searches: what it had read goes with it, and the next question starts another. */
export const stopCards = (): void => {
  worker?.terminate();
  worker = undefined;
  fail();
};
