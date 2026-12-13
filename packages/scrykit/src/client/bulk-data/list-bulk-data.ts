import { scryfallList, type ScryfallList } from "../list.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallBulkData, type ScryfallBulkData } from "./bulk-data.ts";

/**
 * ### [All bulk data](https://scryfall.com/docs/api/bulk-data/all)
 *
 * **GET** `/bulk-data`
 *
 * Every bulk file Scryfall makes, with where to download each.
 */
export const listBulkData = async (
  scryfall: Scryfall
): Promise<ScryfallList<ScryfallBulkData>> =>
  scryfall.request({
    path: "/bulk-data",
    schema: scryfallList(scryfallBulkData)
  });
