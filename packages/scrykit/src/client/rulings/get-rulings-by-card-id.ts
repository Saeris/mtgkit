import * as v from "valibot";
import { scryfallId } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallRuling, type ScryfallRuling } from "./ruling.ts";

export const getRulingsByCardIdSchema = v.object({ id: scryfallId });

/**
 * ### [Rulings by Scryfall id](https://scryfall.com/docs/api/rulings/id)
 *
 * **GET** `/cards/:id/rulings`
 *
 * The rulings of the card with Scryfall's id for one of its printings.
 */
export const getRulingsByCardId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getRulingsByCardIdSchema>
): Promise<ScryfallList<ScryfallRuling>> => {
  const { id } = v.parse(getRulingsByCardIdSchema, params);
  return scryfall.request({
    path: `/cards/${id}/rulings`,
    schema: scryfallList(scryfallRuling)
  });
};
