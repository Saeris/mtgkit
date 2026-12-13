import * as v from "valibot";
import { text } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import { open } from "../open.ts";
import type { Scryfall } from "../scryfall.ts";

/** One card of the manifest: which printing it is, and when its picture last changed. Scryfall's documentation does not give the shape; this is the one its answer had on 12 December 2026, with `created_at` and `data_updated_at` null on every card of the first page. */
export const scryfallManifestEntry = v.looseObject({
  id: v.string(),
  oracle_id: v.nullish(v.string()),
  name: v.string(),
  set_code: v.string(),
  collector_number: v.string(),
  lang: v.string(),
  created_at: v.nullish(v.string()),
  data_updated_at: v.nullish(v.string()),
  image_updated_at: v.nullish(v.string())
});

export type ScryfallManifestEntry = v.InferOutput<typeof scryfallManifestEntry>;

export const getCardManifestSchema = v.object({
  /** A language's code. Without it, the cards a search finds by default: English, and the one language a card was printed in where it was not printed in English. */
  lang: v.optional(text),
  /** `released` (the default) or `imageupdated`, newest first either way. */
  order: v.optional(open<"released" | "imageupdated">()),
  /** Which page, of 15,000 cards each, from 1. */
  page: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)))
});

/**
 * ### [Card manifest](https://scryfall.com/docs/api/cards/manifest)
 *
 * **GET** `/cards/manifest`, at most 10 a minute
 *
 * Every card Scryfall has, 15,000 to a page, with when its picture last changed: for keeping a copy of Scryfall's cards or pictures in step with it, rather than asking for each card.
 */
export const getCardManifest = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCardManifestSchema> = {}
): Promise<ScryfallList<ScryfallManifestEntry>> =>
  scryfall.request({
    path: "/cards/manifest",
    query: v.parse(getCardManifestSchema, params),
    schema: scryfallList(scryfallManifestEntry)
  });
