// What /symbology/parse-mana answers with: https://scryfall.com/docs/api/card-symbols/parse-mana, read 12 December 2026.
import * as v from "valibot";
import { open } from "../open.ts";
import type { Color } from "../cards/card.ts";

/** A mana cost as Scryfall reads it. */
export const scryfallManaCost = v.looseObject({
  object: v.literal("mana_cost"),
  /** The cost written out in order, each symbol in braces: `{X}{U}{R}` for `RUx`. */
  cost: v.string(),
  /** Its mana value, which can have a fraction for a symbol of an Un-set. */
  cmc: v.number(),
  colors: v.array(open<Color>()),
  colorless: v.boolean(),
  monocolored: v.boolean(),
  multicolored: v.boolean()
});

export type ScryfallManaCost = v.InferOutput<typeof scryfallManaCost>;
