import * as v from "valibot";
import { text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getRandomCardSchema = v.object({
  /** A search in [Scryfall's syntax](https://scryfall.com/docs/syntax) that the card is picked from the matches of. */
  q: v.optional(text)
});

/**
 * ### [Random card](https://scryfall.com/docs/api/cards/random)
 *
 * **GET** `/cards/random`, at most 2 a second
 *
 * A card picked at random, from all of them or from those a search matches.
 */
export const getRandomCard = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getRandomCardSchema> = {}
): Promise<ScryfallCard> =>
  scryfall.request({
    path: "/cards/random",
    query: v.parse(getRandomCardSchema, params),
    schema: scryfallCard
  });
