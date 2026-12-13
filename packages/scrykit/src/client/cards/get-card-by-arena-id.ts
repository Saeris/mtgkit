import * as v from "valibot";
import { numericId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByArenaIdSchema = v.object({ id: numericId });

/**
 * ### [Card by Arena id](https://scryfall.com/docs/api/cards/arena)
 *
 * **GET** `/cards/arena/:id`
 *
 * The printing by its MTG Arena id. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardByArenaId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByArenaIdSchema>
): Promise<ScryfallCard> => {
  const { id } = v.parse(getCardByArenaIdSchema, params);
  return scryfall.request({ path: `/cards/arena/${id}`, schema: scryfallCard });
};
