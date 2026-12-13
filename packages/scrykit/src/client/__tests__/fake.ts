// A client whose `fetch` is a function of the test's and whose clock is the test's own, so that no test touches the network or waits for real: time moves only when every request still running is waiting on it.
import { createScryfall, type Scryfall } from "../scryfall.ts";

/** A request as the client sent it, and when, on the test's clock. */
export interface Sent {
  at: number;
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

/** An answer of Scryfall's: JSON with a status, 200 unless given. */
export const json = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response => Response.json(body, { status, headers });

// Lets every promise that can go on do so, which a timer of the event loop's own comes after.
const flush = async (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

export interface Fake {
  scryfall: Scryfall;
  /** Every request sent, in order. */
  sent: Sent[];
  /** The test's clock, in milliseconds, from 0. */
  now: () => number;
  /** Moves the clock on, as time passing between two things a test does. */
  pass: (ms: number) => void;
  /** Runs `work` to its end, moving the clock to each time something waits for, in order, and gives back how it ended. */
  settle: <T>(work: Promise<T>) => Promise<PromiseSettledResult<T>>;
}

export const fake = (
  answer: (sent: Sent) => Response | Promise<Response>,
  options: { userAgent?: string; headers?: Record<string, string> } = {}
): Fake => {
  let clock = 0;
  const timers: { at: number; wake: () => void }[] = [];
  const sent: Sent[] = [];
  const scryfall = createScryfall({
    userAgent: options.userAgent ?? "scrykit-tests/0.0",
    ...(options.headers === undefined ? {} : { headers: options.headers }),
    now: () => clock,
    sleep: async (ms) =>
      new Promise((resolve) => {
        timers.push({ at: clock + ms, wake: resolve });
      }),
    fetch: async (input, init) => {
      const request: Sent = {
        at: clock,
        method: init.method ?? "GET",
        url: new URL(input),
        headers: new Headers(init.headers),
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined
      };
      sent.push(request);
      return answer(request);
    }
  });
  return {
    scryfall,
    sent,
    now: () => clock,
    pass: (ms) => {
      clock += ms;
    },
    settle: async (work) => {
      const settled = Promise.allSettled([work]);
      for (;;) {
        // oxlint-disable-next-line no-await-in-loop -- each step waits for what the one before it let run.
        await flush();
        timers.sort((a, b) => a.at - b.at);
        const timer = timers.shift();
        if (timer === undefined) {
          break;
        }
        clock = Math.max(clock, timer.at);
        timer.wake();
      }
      const [result] = await settled;
      if (result === undefined) {
        throw new Error("Promise.allSettled gave nothing back for one promise");
      }
      return result;
    }
  };
};
