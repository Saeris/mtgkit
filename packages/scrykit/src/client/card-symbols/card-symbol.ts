// Scryfall's Card Symbol object: https://scryfall.com/docs/api/card-symbols, read 12 December 2026. Read as the Card object is (`cards/card.ts`).
import * as v from "valibot";
import { open } from "../open.ts";
import type { Color } from "../cards/card.ts";

/** A [Card Symbol object](https://scryfall.com/docs/api/card-symbols): a symbol that can appear in a mana cost or in a card's text, such as `{W/U}` or `{T}`. */
export const scryfallCardSymbol = v.looseObject({
  object: v.literal("card_symbol"),
  symbol: v.string(),
  loose_variant: v.nullish(v.string()),
  /** What the symbol means, in English, for alt text. */
  english: v.string(),
  transposable: v.boolean(),
  represents_mana: v.boolean(),
  mana_value: v.nullish(v.number()),
  appears_in_mana_costs: v.boolean(),
  funny: v.boolean(),
  colors: v.array(open<Color>()),
  hybrid: v.boolean(),
  phyrexian: v.boolean(),
  // An array of strings, or null, where the documentation says a string.
  gatherer_alternates: v.nullish(v.array(v.string())),
  svg_uri: v.nullish(v.string())
});

export type ScryfallCardSymbol = v.InferOutput<typeof scryfallCardSymbol>;
