// A worker the page asks things of, each asked once and answered once: the cards' search (src/searching.ts) and the names an import is matched against (src/naming.ts). What asks is TanStack Query, which keeps the answers; this is only the worker's side of it, the one place that says which answer is whose and what becomes of the questions when the worker is gone.

/** What is said to whoever asked when there is no worker to answer: it could not start, it failed, or the page stopped it. */
export interface Failed {
  id: number;
  failed: true;
}

/** A question without its number, which the asker gives it: of each kind of question, where a worker is asked more than one. */
type Asking<Asked> = Asked extends unknown ? Omit<Asked, "id"> : never;

export interface Asker<Asked extends { id: number }, Answered> {
  /** The worker's answer, or that there is none to wait for. Each answer goes to whoever asked for it, in the order the questions were asked. */
  ask: (asking: Asking<Asked>) => Promise<Answered | Failed>;
  /** Stops the worker, which goes with the page that asks: what it had read goes with it, and the next question starts another. */
  stop: () => void;
}

/**
 * One worker, started by `begin` at the first question and not before. One that could not start, or that failed, is not tried again until it is stopped: everything still waiting is told there is no answer, and so is everything asked after.
 */
export const asker = <
  Asked extends { id: number },
  Answered extends { id: number }
>(
  begin: () => Worker
): Asker<Asked, Answered> => {
  // Not started yet, started, or not to be.
  let worker: Worker | null | undefined;
  let asked = 0;
  const waiting = new Map<number, (answer: Answered | Failed) => void>();
  const fail = (): void => {
    for (const [id, tell] of waiting) {
      tell({ id, failed: true });
    }
    waiting.clear();
  };
  const start = (): Worker => {
    const started = begin();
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
  return {
    ask: async (asking) => {
      asked += 1;
      const id = asked;
      if (worker === undefined) {
        try {
          worker = start();
        } catch {
          worker = null;
        }
      }
      const { promise, resolve } = Promise.withResolvers<Answered | Failed>();
      if (worker === null) {
        resolve({ id, failed: true });
      } else {
        waiting.set(id, resolve);
        worker.postMessage({ ...asking, id });
      }
      return promise;
    },
    stop: () => {
      worker?.terminate();
      worker = undefined;
      fail();
    }
  };
};
