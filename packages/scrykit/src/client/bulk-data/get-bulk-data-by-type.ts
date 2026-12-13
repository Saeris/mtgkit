import * as v from "valibot";
import { segment } from "../inputs.ts";
import { open } from "../open.ts";
import type { Scryfall } from "../scryfall.ts";
import {
  scryfallBulkData,
  type BulkDataType,
  type ScryfallBulkData
} from "./bulk-data.ts";

export const getBulkDataByTypeSchema = v.object({
  /** Such as `default_cards`, as a Bulk Data object's `type` has it. */
  type: v.pipe(open<BulkDataType>(), v.nonEmpty())
});

/**
 * ### [Bulk data by type](https://scryfall.com/docs/api/bulk-data/type)
 *
 * **GET** `/bulk-data/:type`
 *
 * The bulk file of a type, as Scryfall made it last. The type is sent with hyphens for its underscores (`/bulk-data/oracle-cards`), as the documentation's example has it.
 */
export const getBulkDataByType = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof getBulkDataByTypeSchema>
): Promise<ScryfallBulkData> => {
  const { type } = v.parse(getBulkDataByTypeSchema, params);
  return scryfall.request({
    path: `/bulk-data/${segment(type.replaceAll("_", "-"))}`,
    schema: scryfallBulkData
  });
};
