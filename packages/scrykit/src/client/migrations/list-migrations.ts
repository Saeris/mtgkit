import * as v from "valibot";
import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallMigration, type ScryfallMigration } from "./migration.ts";

export const listMigrationsSchema = v.object({
  /** Which page, of 350 each, from 1, the newest first. */
  page: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)))
});

/**
 * ### [All migrations](https://scryfall.com/docs/api/migrations/all)
 *
 * **GET** `/migrations`
 *
 * One page of the cards Scryfall has merged into others or removed, newest first, for whoever keeps Scryfall's ids to update them; {@link pages} reads them all.
 */
export const listMigrations = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof listMigrationsSchema> = {}
): Promise<ScryfallList<ScryfallMigration>> =>
  scryfall.request({
    path: "/migrations",
    query: v.parse(listMigrationsSchema, params),
    schema: scryfallList(scryfallMigration)
  });
