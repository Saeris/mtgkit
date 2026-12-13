import * as v from "valibot";
import { segment, text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallSet, type ScryfallSet } from "./set.ts";

export const getSetByCodeSchema = v.object({
  /** The set's code, or its MTGO code. */
  code: text
});

/**
 * ### [Set by code](https://scryfall.com/docs/api/sets/code)
 *
 * **GET** `/sets/:code`
 *
 * The set of a code. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getSetByCode = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getSetByCodeSchema>
): Promise<ScryfallSet> => {
  const { code } = v.parse(getSetByCodeSchema, params);
  return scryfall.request({
    path: `/sets/${segment(code)}`,
    schema: scryfallSet
  });
};
