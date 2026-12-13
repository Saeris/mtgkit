// Scryfall's Catalog object: https://scryfall.com/docs/api/catalogs, read 12 December 2026.
import * as v from "valibot";

/** A [Catalog object](https://scryfall.com/docs/api/catalogs): a list of words or values, such as every creature type. */
export const scryfallCatalog = v.looseObject({
  object: v.literal("catalog"),
  /** Missing from an autocompletion's answer. */
  uri: v.nullish(v.string()),
  total_values: v.number(),
  data: v.array(v.string())
});

export type ScryfallCatalog = v.InferOutput<typeof scryfallCatalog>;
