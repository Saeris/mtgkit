import * as v from "valibot";
import { numericId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByTcgplayerIdSchema = v.object({ id: numericId });

/**
 * ### [Card by TCGplayer id](https://scryfall.com/docs/api/cards/tcgplayer)
 *
 * **GET** `/cards/tcgplayer/:id`
 *
 * The printing by its TCGplayer id (`productId`), etched or not. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardByTcgplayerId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByTcgplayerIdSchema>
): Promise<ScryfallCard> => {
  const { id } = v.parse(getCardByTcgplayerIdSchema, params);
  return scryfall.request({
    path: `/cards/tcgplayer/${id}`,
    schema: scryfallCard
  });
};
