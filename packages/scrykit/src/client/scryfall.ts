// The client's one way to Scryfall's API, which every endpoint goes through, and which keeps to Scryfall's rules so that whoever calls it cannot break them by accident: it names the application in every request, keeps requests as far apart as Scryfall's rate limits page asks, and after a 429 sends nothing until Scryfall's time is up. Scryfall's rules: https://scryfall.com/docs/api (required headers) and https://scryfall.com/docs/api/rate-limits, both read 12 December 2026.
import * as v from "valibot";
import {
  RateLimitError,
  ScryfallError,
  scryfallError,
  UnexpectedResponseError
} from "./errors.ts";

/** Scryfall's API. */
export const SCRYFALL_API = "https://api.scryfall.com";

/**
 * Who is asking. Scryfall requires a User-Agent "accurate to your usage context": for a script or an app, its name and version, such as `MTGExampleApp/1.0`, and it says not to let an HTTP library choose one. There is no default, so that no request goes out under a name that is not its application's.
 *
 * In a web page, Scryfall asks instead that the browser's own User-Agent be left as it is (browsers do not let a page change it anyway): say `browser: true`, and none is set.
 */
export type Identity =
  | { userAgent: string; browser?: never }
  | { browser: true; userAgent?: never };

export type ScryfallOptions = Identity & {
  /** What sends a request. `globalThis.fetch` when not given. A `fetch` that answers from a cache is still paced, and still refused during a 429's wait; to answer from a cache without either, wrap the client's `request` instead (see {@link Scryfall}). */
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** The time, in milliseconds since 1970. `Date.now` when not given; a test passes a clock of its own. */
  now?: () => number;
  /** Waits `ms` milliseconds. A timer when not given; a test passes one that moves its clock on instead of waiting. */
  sleep?: (ms: number) => Promise<void>;
  /** More headers for every request. Scryfall documents no key or token today; this is where one would go. `Accept` and `User-Agent` are the client's own and cannot be replaced here. */
  headers?: Record<string, string>;
  /** Where Scryfall's API is: {@link SCRYFALL_API}, or a stand-in for it, such as a local server in a test of an app. */
  origin?: string;
};

/** One request to Scryfall's API: a path under it, its query, a JSON body for a POST, and the schema its answer is read with. */
export interface ScryfallRequest<T> {
  /** Such as `/cards/search`. Its pace is chosen by it. */
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  /** Sent as JSON, by POST. A request without one is a GET. */
  body?: unknown;
  schema: v.GenericSchema<unknown, T>;
}

/**
 * A client of Scryfall's API, made by {@link createScryfall}. Every endpoint function takes one, and goes through its `request`.
 *
 * Its pace and its wait after a 429 are its own: make one for the whole of a program, or of a Worker's isolate, and share it, since two clients keep two paces and together ask twice as fast. Something with the same `request`, such as one that answers from a cache and asks the client only for what is not kept, can be passed to the endpoint functions in its place.
 */
export interface Scryfall {
  /** Sends the request at Scryfall's pace and reads its answer: what `schema` makes of it, or one of {@link ScryfallError}, {@link RateLimitError} and {@link UnexpectedResponseError}. A request that does not arrive throws what `fetch` throws. */
  request<T>(request: ScryfallRequest<T>): Promise<T>;
}

type Pace = "cards" | "manifest" | "other";

/** How far apart two requests of the same kind are kept, in milliseconds: Scryfall's limits of 2 a second for `/cards/search`, `/cards/named`, `/cards/random` and `/cards/collection`, which are kept to one pace between them although Scryfall gives each its own, since a client that asks too fast for any of them is refused everything; 10 a minute for `/cards/manifest`; and 10 a second for every other method, together. */
const pace: Record<Pace, number> = { cards: 500, manifest: 6000, other: 100 };

const paceOf = (path: string): Pace => {
  if (/^\/cards\/(?:search|named|random|collection)$/.test(path)) {
    return "cards";
  }
  return path === "/cards/manifest" ? "manifest" : "other";
};

/** How long Scryfall shuts out a client after a 429, which is the least the client waits. */
const lockout = 30_000;

/** What a `Retry-After` header asks for, in milliseconds, whether it gives seconds or a date. */
const askedFor = (header: string | null, at: number): number => {
  if (header === null || header.trim() === "") {
    return 0;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return seconds * 1000;
  }
  const date = Date.parse(header);
  return Number.isNaN(date) ? 0 : date - at;
};

const timer = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const refusal = (url: string, status: number, text: string): ScryfallError => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  const parsed = v.safeParse(scryfallError, json);
  return new ScryfallError(
    url,
    parsed.success ? parsed.output : { status, details: text.slice(0, 500) }
  );
};

/**
 * Makes a client of Scryfall's API.
 *
 * - Every request names the application (`userAgent`, or the browser's own) and accepts JSON, as Scryfall requires.
 * - Requests are kept apart as Scryfall's rate limits page asks: half a second between card searches, lookups by name, random cards and collections, which share one pace; six seconds between manifest pages; and a tenth of a second between any two other requests. A request waits only for its own kind, and requests of a kind made at once are sent in the order they were made.
 * - After a 429, every request is refused with a {@link RateLimitError}, unsent, until the time Scryfall asked for has passed: its `Retry-After`, and never less than the 30 seconds its documentation gives. Nothing is sent again by itself.
 * - Nothing is retried: a 5xx is a {@link ScryfallError} for the caller to try again, if it can wait.
 */
export const createScryfall = (options: ScryfallOptions): Scryfall => {
  const {
    // Looked up when a request is sent, and called as a function of its own: a browser refuses `fetch` called on anything but `window`.
    fetch: send = async (input: string, init: RequestInit): Promise<Response> =>
      globalThis.fetch(input, init),
    now = Date.now,
    sleep = timer,
    origin = SCRYFALL_API
  } = options;
  if (
    options.browser !== true &&
    (typeof options.userAgent !== "string" || options.userAgent.trim() === "")
  ) {
    throw new TypeError(
      "Scryfall requires every request to name its application in its User-Agent, such as MyDeckApp/1.0: pass createScryfall({ userAgent }), or { browser: true } in a web page, where the browser's own is kept"
    );
  }
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.browser !== true) {
    headers.set("User-Agent", options.userAgent);
  }

  // When each kind of request may next be sent, and when Scryfall's wait after a 429 ends.
  const next: Record<Pace, number> = { cards: 0, manifest: 0, other: 0 };
  let quietUntil = 0;

  const refuseWhileQuiet = (): void => {
    const left = quietUntil - now();
    if (left > 0) {
      throw new RateLimitError(Math.ceil(left / 1000));
    }
  };

  return {
    async request<T>({
      path,
      query = {},
      body,
      schema
    }: ScryfallRequest<T>): Promise<T> {
      refuseWhileQuiet();
      // The turn is taken before waiting, with no await between reading the times and moving them on, so that requests made at once each take their own.
      const kind = paceOf(path);
      const at = Math.max(now(), next[kind]);
      next[kind] = at + pace[kind];
      if (at > now()) {
        await sleep(at - now());
      }
      // A 429 may have come while this one waited.
      refuseWhileQuiet();

      const url = new URL(`${origin}${path}`);
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      }
      const init: RequestInit =
        body === undefined
          ? { method: "GET", headers }
          : {
              method: "POST",
              headers: new Headers([
                ...headers,
                ["Content-Type", "application/json"]
              ]),
              body: JSON.stringify(body)
            };
      const response = await send(url.href, init);
      const text = await response.text();

      if (response.status === 429) {
        const wait = Math.max(
          lockout,
          askedFor(response.headers.get("Retry-After"), now())
        );
        quietUntil = Math.max(quietUntil, now() + wait);
        throw new RateLimitError(
          Math.ceil(wait / 1000),
          `Scryfall answered 429 for ${url.href}, and nothing will be sent for ${Math.ceil(wait / 1000)} seconds: ${text.slice(0, 500)}`
        );
      }
      if (!response.ok) {
        throw refusal(url.href, response.status, text);
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new UnexpectedResponseError(
          url.href,
          `is not JSON: ${text.slice(0, 200)}`
        );
      }
      const parsed = v.safeParse(schema, json);
      if (!parsed.success) {
        throw new UnexpectedResponseError(
          url.href,
          `is not what Scryfall's documentation describes:\n${v.summarize(parsed.issues)}`,
          parsed.issues
        );
      }
      return parsed.output;
    }
  };
};
