import * as v from "valibot";
import { text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallManaCost, type ScryfallManaCost } from "./mana-cost.ts";

export const parseManaSchema = v.object({
  /** A mana cost as people write it: `2WW`, `{2}{W}{W}`, `2{g}2`. */
  cost: text
});

/**
 * ### [Parse mana](https://scryfall.com/docs/api/card-symbols/parse-mana)
 *
 * **GET** `/symbology/parse-mana`
 *
 * A mana cost as Scryfall reads it: in order, each symbol in braces, with its mana value and colours. A cost it cannot read is a {@link ScryfallError}.
 */
export const parseMana = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof parseManaSchema>
): Promise<ScryfallManaCost> =>
  scryfall.request({
    path: "/symbology/parse-mana",
    query: v.parse(parseManaSchema, params),
    schema: scryfallManaCost
  });
