// Scryfall's Ruling object: https://scryfall.com/docs/api/rulings, read 12 December 2026. Read as the Card object is (`cards/card.ts`).
import * as v from "valibot";
import { open } from "../open.ts";

/** A [Ruling object](https://scryfall.com/docs/api/rulings): a ruling, a release note, or a note of Scryfall's on a card. Every printing of a card has the same ones. */
export const scryfallRuling = v.looseObject({
  object: v.literal("ruling"),
  oracle_id: v.string(),
  /** Who made it: Wizards of the Coast (`wotc`) or Scryfall. */
  source: open<"wotc" | "scryfall">(),
  published_at: v.string(),
  comment: v.string()
});

export type ScryfallRuling = v.InferOutput<typeof scryfallRuling>;
