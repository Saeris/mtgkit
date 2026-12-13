import * as v from "valibot";
import { numericId, scryfallId, text } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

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
export interface ScryfallCardCollection<T = ScryfallCard> {
  object: "list";
  data: T[];
  not_found: CardIdentifier[];
  warnings?: string[] | null | undefined;
  [key: string]: unknown;
}

// The answer, with each card read with `card`.
const collectionOf = <T>(
  card: v.GenericSchema<unknown, T>
): v.GenericSchema<unknown, ScryfallCardCollection<T>> =>
  v.looseObject({
    object: v.literal("list"),
    data: v.array(card),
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

/** The schema of what /cards/collection answers with, each card read whole (`scryfallCard`). */
export const scryfallCardCollection = collectionOf(scryfallCard);

type Params = v.InferInput<typeof getCardCollectionSchema>;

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
 *
 * Each card is read whole, with `scryfallCard`, or with `card` where one is given: a program that keeps only some of a card, such as the dataset's `card` (`@mtgkit/scrykit/dataset`), reads only that, which takes less time and refuses no card for a field it never reads.
 */
export async function getCardCollection(
  scryfall: Scryfall,
  params: Params
): Promise<ScryfallCardCollection>;
export async function getCardCollection<T>(
  scryfall: Scryfall,
  params: Params,
  card: v.GenericSchema<unknown, T>
): Promise<ScryfallCardCollection<T>>;
export async function getCardCollection(
  scryfall: Scryfall,
  params: Params,
  card: v.GenericSchema<unknown, unknown> = scryfallCard
): Promise<ScryfallCardCollection<unknown>> {
  const { identifiers } = v.parse(getCardCollectionSchema, params);
  const schema = collectionOf(card);
  const merged: ScryfallCardCollection<unknown> = {
    object: "list",
    data: [],
    not_found: []
  };
  for (let from = 0; from < identifiers.length; from += most) {
    // oxlint-disable-next-line no-await-in-loop -- one request after another is the point: Scryfall takes two a second here.
    const page = await scryfall.request({
      path: "/cards/collection",
      body: { identifiers: identifiers.slice(from, from + most) },
      schema
    });
    merged.data.push(...page.data);
    merged.not_found.push(...page.not_found);
    if (page.warnings) {
      merged.warnings = [...(merged.warnings ?? []), ...page.warnings];
    }
  }
  return merged;
}
