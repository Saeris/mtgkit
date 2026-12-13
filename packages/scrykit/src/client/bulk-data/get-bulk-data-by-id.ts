import * as v from "valibot";
import { scryfallId } from "../inputs.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallBulkData, type ScryfallBulkData } from "./bulk-data.ts";

export const getBulkDataByIdSchema = v.object({ id: scryfallId });

/**
 * ### [Bulk data by id](https://scryfall.com/docs/api/bulk-data/id)
 *
 * **GET** `/bulk-data/:id`
 *
 * The bulk file with Scryfall's id for it.
 */
export const getBulkDataById = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getBulkDataByIdSchema>
): Promise<ScryfallBulkData> => {
  const { id } = v.parse(getBulkDataByIdSchema, params);
  return scryfall.request({
    path: `/bulk-data/${id}`,
    schema: scryfallBulkData
  });
};
