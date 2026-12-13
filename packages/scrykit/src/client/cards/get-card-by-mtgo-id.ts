import * as v from "valibot";
import { numericId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByMtgoIdSchema = v.object({ id: numericId });

/**
 * ### [Card by MTGO id](https://scryfall.com/docs/api/cards/mtgo)
 *
 * **GET** `/cards/mtgo/:id`
 *
 * The printing by its Magic Online id (also called its Catalog ID), foil or not. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardByMtgoId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByMtgoIdSchema>
): Promise<ScryfallCard> => {
  const { id } = v.parse(getCardByMtgoIdSchema, params);
  return scryfall.request({ path: `/cards/mtgo/${id}`, schema: scryfallCard });
};
