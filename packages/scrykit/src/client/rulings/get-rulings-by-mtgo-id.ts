import * as v from "valibot";
import { numericId } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallRuling, type ScryfallRuling } from "./ruling.ts";

export const getRulingsByMtgoIdSchema = v.object({ id: numericId });

/**
 * ### [Rulings by MTGO id](https://scryfall.com/docs/api/rulings/mtgo)
 *
 * **GET** `/cards/mtgo/:id/rulings`
 *
 * The rulings of the card with the MTGO id of one of its printings, foil or not.
 */
export const getRulingsByMtgoId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getRulingsByMtgoIdSchema>
): Promise<ScryfallList<ScryfallRuling>> => {
  const { id } = v.parse(getRulingsByMtgoIdSchema, params);
  return scryfall.request({
    path: `/cards/mtgo/${id}/rulings`,
    schema: scryfallList(scryfallRuling)
  });
};
