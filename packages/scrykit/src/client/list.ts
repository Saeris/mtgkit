// Scryfall's List object, which every answer of more than one thing comes in, and a way to read one page after another.
import * as v from "valibot";

/** A [List object](https://scryfall.com/docs/api/lists): one page of `data`, and whether there is another. */
export interface ScryfallList<T> {
  object: "list";
  data: T[];
  /** Whether there is a page after this one. Scryfall leaves it out of a collection's answer, which is one page; it is then `false`. */
  has_more: boolean;
  /** The address of the next page, where there is one. {@link pages} asks for it by number instead, through the client, so that it is paced. */
  next_page?: string | null | undefined;
  /** How many cards there are on every page together, for a list of cards. */
  total_cards?: number | null | undefined;
  /** What was wrong with the request that did not make it fail, such as a search term Scryfall ignored. The list may be missing what such a term asked for. */
  warnings?: string[] | null | undefined;
  [key: string]: unknown;
}

/** The schema of a List of `item`. */
export const scryfallList = <T>(
  item: v.GenericSchema<unknown, T>
): v.GenericSchema<unknown, ScryfallList<T>> =>
  v.looseObject({
    object: v.literal("list"),
    data: v.array(item),
    has_more: v.optional(v.boolean(), false),
    next_page: v.nullish(v.string()),
    total_cards: v.nullish(v.number()),
    warnings: v.nullish(v.array(v.string()))
  });

/**
 * Every page of a list, one after another, from the first until Scryfall says there are no more. `page` asks for one page by its number, through an endpoint function, so that each is sent at the client's pace:
 *
 * ```ts
 * for await (const { data } of pages((page) => searchCards(scryfall, { q: "t:goblin", page }))) {
 *   // 175 cards a page
 * }
 * ```
 *
 * Stop early with `break`; no page is asked for before it is wanted.
 */
export async function* pages<T>(
  page: (number: number) => Promise<ScryfallList<T>>
): AsyncGenerator<ScryfallList<T>, void, undefined> {
  for (let number = 1; ; number += 1) {
    // oxlint-disable-next-line no-await-in-loop -- one page at a time, and only when it is wanted.
    const list = await page(number);
    yield list;
    if (!list.has_more) {
      return;
    }
  }
}
