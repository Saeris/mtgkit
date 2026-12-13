import * as v from "valibot";
import { numericId } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallRuling, type ScryfallRuling } from "./ruling.ts";

export const getRulingsByArenaIdSchema = v.object({ id: numericId });

/**
 * ### [Rulings by Arena id](https://scryfall.com/docs/api/rulings/arena)
 *
 * **GET** `/cards/arena/:id/rulings`
 *
 * The rulings of the card with the Arena id of one of its printings.
 */
export const getRulingsByArenaId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getRulingsByArenaIdSchema>
): Promise<ScryfallList<ScryfallRuling>> => {
  const { id } = v.parse(getRulingsByArenaIdSchema, params);
  return scryfall.request({
    path: `/cards/arena/${id}/rulings`,
    schema: scryfallList(scryfallRuling)
  });
};
