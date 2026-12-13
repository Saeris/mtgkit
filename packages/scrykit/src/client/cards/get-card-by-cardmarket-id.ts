import * as v from "valibot";
import { numericId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByCardmarketIdSchema = v.object({ id: numericId });

/**
 * ### [Card by Cardmarket id](https://scryfall.com/docs/api/cards/cardmarket)
 *
 * **GET** `/cards/cardmarket/:id`
 *
 * The printing by its Cardmarket id (`idProduct`). One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardByCardmarketId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByCardmarketIdSchema>
): Promise<ScryfallCard> => {
  const { id } = v.parse(getCardByCardmarketIdSchema, params);
  return scryfall.request({
    path: `/cards/cardmarket/${id}`,
    schema: scryfallCard
  });
};
