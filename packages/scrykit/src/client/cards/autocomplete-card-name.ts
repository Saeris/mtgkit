import * as v from "valibot";
import { scryfallCatalog, type ScryfallCatalog } from "../catalogs/catalog.ts";
import type { Scryfall } from "../scryfall.ts";

export const autocompleteCardNameSchema = v.object({
  /** What has been typed so far. Fewer than 2 characters finds nothing. */
  q: v.string(),
  /** Tokens, planes and other extras too. */
  include_extras: v.optional(v.boolean())
});

/**
 * ### [Autocomplete](https://scryfall.com/docs/api/cards/autocomplete)
 *
 * **GET** `/cards/autocomplete`
 *
 * Up to 20 English card names that what has been typed could be the start of, the nearest first, as a catalog. For a field where a card's name is typed.
 */
export const autocompleteCardName = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof autocompleteCardNameSchema>
): Promise<ScryfallCatalog> =>
  scryfall.request({
    path: "/cards/autocomplete",
    query: v.parse(autocompleteCardNameSchema, params),
    schema: scryfallCatalog
  });
