import * as v from "valibot";
import { scryfallId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallMigration, type ScryfallMigration } from "./migration.ts";

export const getMigrationSchema = v.object({ id: scryfallId });

/**
 * ### [Migration by id](https://scryfall.com/docs/api/migrations/id)
 *
 * **GET** `/migrations/:id`
 *
 * One migration, by its id.
 */
export const getMigration = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getMigrationSchema>
): Promise<ScryfallMigration> => {
  const { id } = v.parse(getMigrationSchema, params);
  return scryfall.request({
    path: `/migrations/${id}`,
    schema: scryfallMigration
  });
};
