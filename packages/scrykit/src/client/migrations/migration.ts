// Scryfall's Card Migration object: https://scryfall.com/docs/api/migrations, read 12 December 2026.
import * as v from "valibot";
import { open } from "../open.ts";

/** A [Card Migration](https://scryfall.com/docs/api/migrations): a card Scryfall has removed, and the card that replaces it, if any. */
export const scryfallMigration = v.looseObject({
  object: v.literal("migration"),
  uri: v.string(),
  id: v.string(),
  performed_at: v.string(),
  /** `merge`: replace `old_scryfall_id` with `new_scryfall_id` wherever it is kept. `delete`: the card is gone, with nothing in its place. */
  migration_strategy: open<"merge" | "delete">(),
  old_scryfall_id: v.string(),
  new_scryfall_id: v.nullish(v.string()),
  note: v.nullish(v.string()),
  /** More about it, for a person to read. */
  metadata: v.nullish(v.record(v.string(), v.unknown()))
});

export type ScryfallMigration = v.InferOutput<typeof scryfallMigration>;
