import * as v from "valibot";
import { numericId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallSet, type ScryfallSet } from "./set.ts";

export const getSetByTcgplayerIdSchema = v.object({ id: numericId });

/**
 * ### [Set by TCGplayer id](https://scryfall.com/docs/api/sets/tcgplayer)
 *
 * **GET** `/sets/tcgplayer/:id`
 *
 * The set with TCGplayer's id for it (`groupId`). One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getSetByTcgplayerId = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getSetByTcgplayerIdSchema>
): Promise<ScryfallSet> => {
  const { id } = v.parse(getSetByTcgplayerIdSchema, params);
  return scryfall.request({
    path: `/sets/tcgplayer/${id}`,
    schema: scryfallSet
  });
};
