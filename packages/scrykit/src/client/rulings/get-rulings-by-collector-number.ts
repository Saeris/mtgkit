import * as v from "valibot";
import { segment, text } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallRuling, type ScryfallRuling } from "./ruling.ts";

export const getRulingsByCollectorNumberSchema = v.object({
  set: text,
  collector_number: text
});

/**
 * ### [Rulings by set and collector number](https://scryfall.com/docs/api/rulings/collector)
 *
 * **GET** `/cards/:code/:number/rulings`
 *
 * The rulings of the card one of whose printings is the one of that set and collector number.
 */
export const getRulingsByCollectorNumber = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getRulingsByCollectorNumberSchema>
): Promise<ScryfallList<ScryfallRuling>> => {
  const { set, collector_number } = v.parse(
    getRulingsByCollectorNumberSchema,
    params
  );
  return scryfall.request({
    path: `/cards/${segment(set)}/${segment(collector_number)}/rulings`,
    schema: scryfallList(scryfallRuling)
  });
};
