import * as v from "valibot";
import { numericId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByMultiverseIdSchema = v.object({ id: numericId });

/**
 * ### [Card by Multiverse id](https://scryfall.com/docs/api/cards/multiverse)
 *
 * **GET** `/cards/multiverse/:id`
 *
 * The printing by the Multiverse id Gatherer gives it (either, where it has more than one). One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardByMultiverseId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByMultiverseIdSchema>
): Promise<ScryfallCard> => {
  const { id } = v.parse(getCardByMultiverseIdSchema, params);
  return scryfall.request({
    path: `/cards/multiverse/${id}`,
    schema: scryfallCard
  });
};
