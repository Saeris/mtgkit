import * as v from "valibot";
import { text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByNameSchema = v.union([
  v.strictObject({
    /** The card's whole name. Case and punctuation do not matter. */
    exact: text,
    /** A set code, to find the card's printing in that set. */
    set: v.optional(text)
  }),
  v.strictObject({
    /** Some of the card's name, which may be misspelt: `aust comm` finds Austere Command. */
    fuzzy: text,
    set: v.optional(text)
  })
]);

/**
 * ### [Named card](https://scryfall.com/docs/api/cards/named)
 *
 * **GET** `/cards/named`, at most 2 a second
 *
 * The card of a name, by its `exact` name or a `fuzzy` one. A name that matches no card, or (fuzzy) more than one, is a {@link ScryfallError} of status 404, whose `type` is `ambiguous` for more than one.
 */
export const getCardByName = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByNameSchema>
): Promise<ScryfallCard> =>
  scryfall.request({
    path: "/cards/named",
    query: v.parse(getCardByNameSchema, params),
    schema: scryfallCard
  });
