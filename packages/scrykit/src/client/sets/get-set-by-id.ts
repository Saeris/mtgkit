import * as v from "valibot";
import { scryfallId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallSet, type ScryfallSet } from "./set.ts";

export const getSetByIdSchema = v.object({ id: scryfallId });

/**
 * ### [Set by Scryfall id](https://scryfall.com/docs/api/sets/id)
 *
 * **GET** `/sets/:id`
 *
 * The set with Scryfall's id for it. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getSetById = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getSetByIdSchema>
): Promise<ScryfallSet> => {
  const { id } = v.parse(getSetByIdSchema, params);
  return scryfall.request({ path: `/sets/${id}`, schema: scryfallSet });
};
