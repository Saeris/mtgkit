import * as v from "valibot";
import { numericId, scryfallId, text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard } from "./card.ts";

/** A card as /cards/collection takes it: by Scryfall's id, an MTGO or Multiverse id, an Oracle or illustration id, a name (with a set, or the newest printing), or a set and collector number. */
export const cardIdentifier = v.union([
  v.strictObject({ id: scryfallId }),
  v.strictObject({ mtgo_id: numericId }),
  v.strictObject({ multiverse_id: numericId }),
  v.strictObject({ oracle_id: scryfallId }),
  v.strictObject({ illustration_id: scryfallId }),
  v.strictObject({ name: text, set: text }),
  v.strictObject({ name: text }),
  v.strictObject({ set: text, collector_number: text })
]);

export type CardIdentifier = v.InferOutput<typeof cardIdentifier>;

export const getCardCollectionSchema = v.object({
  identifiers: v.array(cardIdentifier)
});

/** What /cards/collection answers with: the cards found, in the order asked for, and what was not found, as it was asked for. */
export const scryfallCardCollection = v.looseObject({
  object: v.literal("list"),
  data: v.array(scryfallCard),
  // Scryfall gives back the identifiers it found nothing for as they were sent, which were checked before they were.
  not_found: v.optional(
    v.array(
      v.custom<CardIdentifier>(
        (input) => typeof input === "object" && input !== null
      )
    ),
    []
  ),
  warnings: v.nullish(v.array(v.string()))
});

export type ScryfallCardCollection = v.InferOutput<
  typeof scryfallCardCollection
>;

/** The most identifiers Scryfall takes in one request. */
const most = 75;

/**
 * ### [Card collection](https://scryfall.com/docs/api/cards/collection)
 *
 * **POST** `/cards/collection`, at most 2 a second
 *
 * The cards the identifiers name, one each, in the order asked for, and the identifiers that named none in `not_found`. Scryfall takes 75 at a time: more are sent 75 at a time, one request after another at the client's pace, and their answers made one. Since a card not found leaves no gap in `data`, match the cards to what was asked by their fields, not by their place.
 *
 * Every identifier is sent as it is given, so the same card asked for twice is found twice and costs twice; leave out the ones that repeat first. Nothing is sent for none.
 */
export const getCardCollection = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardCollectionSchema>
): Promise<ScryfallCardCollection> => {
  const { identifiers } = v.parse(getCardCollectionSchema, params);
  const merged: ScryfallCardCollection = {
    object: "list",
    data: [],
    not_found: []
  };
  for (let from = 0; from < identifiers.length; from += most) {
    // oxlint-disable-next-line no-await-in-loop -- one request after another is the point: Scryfall takes two a second here.
    const page = await scryfall.request({
      path: "/cards/collection",
      body: { identifiers: identifiers.slice(from, from + most) },
      schema: scryfallCardCollection
    });
    merged.data.push(...page.data);
    merged.not_found.push(...page.not_found);
    if (page.warnings) {
      merged.warnings = [...(merged.warnings ?? []), ...page.warnings];
    }
  }
  return merged;
};
