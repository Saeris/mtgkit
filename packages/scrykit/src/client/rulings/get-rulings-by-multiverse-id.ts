import * as v from "valibot";
import { numericId } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallRuling, type ScryfallRuling } from "./ruling.ts";

export const getRulingsByMultiverseIdSchema = v.object({ id: numericId });

/**
 * ### [Rulings by Multiverse id](https://scryfall.com/docs/api/rulings/multiverse)
 *
 * **GET** `/cards/multiverse/:id/rulings`
 *
 * The rulings of the card with a Multiverse id of one of its printings.
 */
export const getRulingsByMultiverseId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getRulingsByMultiverseIdSchema>
): Promise<ScryfallList<ScryfallRuling>> => {
  const { id } = v.parse(getRulingsByMultiverseIdSchema, params);
  return scryfall.request({
    path: `/cards/multiverse/${id}/rulings`,
    schema: scryfallList(scryfallRuling)
  });
};
