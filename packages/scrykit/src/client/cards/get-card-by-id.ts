import * as v from "valibot";
import { scryfallId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByIdSchema = v.object({ id: scryfallId });

/**
 * ### [Card by Scryfall id](https://scryfall.com/docs/api/cards/id)
 *
 * **GET** `/cards/:id`
 *
 * The printing with Scryfall's id for it. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardById = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByIdSchema>
): Promise<ScryfallCard> => {
  const { id } = v.parse(getCardByIdSchema, params);
  return scryfall.request({ path: `/cards/${id}`, schema: scryfallCard });
};
