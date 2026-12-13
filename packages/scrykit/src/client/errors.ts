// The three ways a request can fail other than not arriving (which throws whatever `fetch` throws): Scryfall refused it, Scryfall asked to be left alone, or Scryfall answered with something the client cannot read. Each is its own class, so that a caller tells them apart with `instanceof` and a field, never by reading a message.
// Written without parameter properties, as the rest of the client is, so that Node can run it as it is written, with its types stripped.
import * as v from "valibot";

/** Scryfall's [Error object](https://scryfall.com/docs/api/errors), which it sends with every 4xx and 5xx status it answers itself. */
export const scryfallError = v.looseObject({
  object: v.literal("error"),
  /** The HTTP status. */
  status: v.number(),
  /** The status as a word, such as `not_found` or `bad_request`. */
  code: v.string(),
  /** What went wrong, for a person. */
  details: v.string(),
  /** Which kind of failure it is where a status covers several, such as `ambiguous` for a fuzzy name that matched more than one card. */
  type: v.nullish(v.string()),
  /** What else was wrong with the request that did not make it fail. */
  warnings: v.nullish(v.array(v.string()))
});

/**
 * Scryfall refused the request: it answered with a status of 400 or more (other than 429, which is a {@link RateLimitError}). Its fields are Scryfall's Error object's where it sent one; where it sent something else, such as a page from its CDN for a 502, `code` is undefined and `details` is the start of what it sent.
 *
 * A card that is not there is `error.status === 404`: a lookup by id, by set and number, or by name all answer that way.
 */
export class ScryfallError extends Error {
  override readonly name = "ScryfallError";
  readonly status: number;
  readonly code: string | undefined;
  readonly details: string;
  readonly type: string | undefined;
  readonly warnings: string[];

  constructor(
    url: string,
    {
      status,
      code,
      details,
      type,
      warnings
    }: {
      status: number;
      code?: string | undefined;
      details: string;
      type?: string | null | undefined;
      warnings?: string[] | null | undefined;
    }
  ) {
    super(`Scryfall answered ${status} for ${url}: ${details}`);
    this.status = status;
    this.code = code;
    this.details = details;
    this.type = type ?? undefined;
    this.warnings = warnings ?? [];
  }
}

/**
 * Scryfall answered 429, Too Many Requests, or did so earlier and the time it asked for has not passed: nothing was sent. Scryfall shuts out a client that asks too fast for 30 seconds, says "it is not acceptable to ignore HTTP 429", and may ban an application that keeps asking, so the client that got the 429 refuses every request until then, without sending it. Wait `seconds` and ask again, or answer from what is kept.
 */
export class RateLimitError extends Error {
  override readonly name = "RateLimitError";
  /** How long until the client will send a request again, in whole seconds. */
  readonly seconds: number;

  constructor(
    seconds: number,
    message = `Scryfall asked to be left alone for ${seconds} seconds more: nothing was sent`
  ) {
    super(message);
    this.seconds = seconds;
  }
}

/** Scryfall answered with a success status and something the client cannot read: not JSON, or not the shape its documentation gives for what was asked. A field Scryfall added, or a value of a list it added to, is never the cause: those are read. `issues` says what did not fit, and is empty when the answer was not JSON. */
export class UnexpectedResponseError extends Error {
  override readonly name = "UnexpectedResponseError";
  readonly url: string;
  readonly issues: ReadonlyArray<v.BaseIssue<unknown>>;

  constructor(
    url: string,
    why: string,
    issues: ReadonlyArray<v.BaseIssue<unknown>> = []
  ) {
    super(`Scryfall's answer for ${url} ${why}`);
    this.url = url;
    this.issues = issues;
  }
}
