// Scryfall's Bulk Data object: https://scryfall.com/docs/api/bulk-data, read 12 December 2026.
import * as v from "valibot";
import { open } from "../open.ts";

/** The bulk files Scryfall makes, by type. */
export type BulkDataType =
  | "oracle_cards"
  | "unique_artwork"
  | "default_cards"
  | "all_cards"
  | "rulings"
  | "art_tags"
  | "oracle_tags";

/** A [Bulk Data object](https://scryfall.com/docs/api/bulk-data): one of the files Scryfall makes every 12 to 24 hours. Since July 2026 each is a gzipped JSON Lines file. */
export const scryfallBulkData = v.looseObject({
  object: v.literal("bulk_data"),
  id: v.string(),
  uri: v.string(),
  type: open<BulkDataType>(),
  name: v.string(),
  description: v.string(),
  updated_at: v.string(),
  /** The file, on `data.scryfall.io`, which has no rate limit. */
  jsonl_download_uri: v.string(),
  /** The file's size in bytes. */
  compressed_size: v.number()
});

export type ScryfallBulkData = v.InferOutput<typeof scryfallBulkData>;
