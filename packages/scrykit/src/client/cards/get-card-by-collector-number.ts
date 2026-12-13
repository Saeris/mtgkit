import * as v from "valibot";
import { segment, text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const getCardByCollectorNumberSchema = v.object({
  /** The set's code, such as `dom`. */
  set: text,
  /** The collector number, which is text: `1`, `1a`, `★12`. */
  collector_number: text,
  /** A language's code, such as `ja`, for the printing in that language rather than in English. */
  lang: v.optional(text)
});

/**
 * ### [Card by set and collector number](https://scryfall.com/docs/api/cards/collector)
 *
 * **GET** `/cards/:code/:number(/:lang)`
 *
 * The printing of a set with a collector number, in English or in the language asked for. One Scryfall does not have is a {@link ScryfallError} of status 404.
 */
export const getCardByCollectorNumber = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardByCollectorNumberSchema>
): Promise<ScryfallCard> => {
  const { set, collector_number, lang } = v.parse(
    getCardByCollectorNumberSchema,
    params
  );
  return scryfall.request({
    path: `/cards/${segment(set)}/${segment(collector_number)}${lang === undefined ? "" : `/${segment(lang)}`}`,
    schema: scryfallCard
  });
};
