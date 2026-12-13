import * as v from "valibot";
import { segment } from "../inputs.ts";
import { open } from "../open.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCatalog, type ScryfallCatalog } from "./catalog.ts";

/** Scryfall's [catalogs](https://scryfall.com/docs/api/catalogs). */
export type CatalogName =
  | "card-names"
  | "artist-names"
  | "word-bank"
  | "supertypes"
  | "card-types"
  | "artifact-types"
  | "battle-types"
  | "creature-types"
  | "enchantment-types"
  | "land-types"
  | "planeswalker-types"
  | "spell-types"
  | "powers"
  | "toughnesses"
  | "loyalties"
  | "keyword-abilities"
  | "keyword-actions"
  | "ability-words"
  | "flavor-words"
  | "watermarks";

export const getCatalogSchema = v.object({
  name: v.pipe(open<CatalogName>(), v.nonEmpty())
});

/**
 * ### [Catalogs](https://scryfall.com/docs/api/catalogs)
 *
 * **GET** `/catalog/:name`
 *
 * One of Scryfall's lists of words or values, such as every card name (`card-names`) or every creature type (`creature-types`). One function for all twenty, since they differ only in name.
 */
export const getCatalog = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getCatalogSchema>
): Promise<ScryfallCatalog> => {
  const { name } = v.parse(getCatalogSchema, params);
  return scryfall.request({
    path: `/catalog/${segment(name)}`,
    schema: scryfallCatalog
  });
};
