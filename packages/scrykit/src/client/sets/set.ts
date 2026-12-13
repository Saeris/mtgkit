// Scryfall's Set object: https://scryfall.com/docs/api/sets, read 12 December 2026. Read as the Card object is (`cards/card.ts`).
import * as v from "valibot";
import { open } from "../open.ts";

/** Scryfall's [set types](https://scryfall.com/docs/api/sets#set-types). */
export type SetType =
  | "core"
  | "expansion"
  | "masters"
  | "eternal"
  | "alchemy"
  | "masterpiece"
  | "arsenal"
  | "from_the_vault"
  | "spellbook"
  | "premium_deck"
  | "duel_deck"
  | "draft_innovation"
  | "treasure_chest"
  | "commander"
  | "planechase"
  | "archenemy"
  | "vanguard"
  | "funny"
  | "starter"
  | "box"
  | "promo"
  | "token"
  | "memorabilia"
  | "minigame";

/** A [Set object](https://scryfall.com/docs/api/sets). */
export const scryfallSet = v.looseObject({
  object: v.literal("set"),
  id: v.string(),
  code: v.string(),
  mtgo_code: v.nullish(v.string()),
  /** The set's code on Arena, where it is not `code`. */
  arena_code: v.nullish(v.string()),
  tcgplayer_id: v.nullish(v.number()),
  name: v.string(),
  set_type: open<SetType>(),
  released_at: v.nullish(v.string()),
  block_code: v.nullish(v.string()),
  block: v.nullish(v.string()),
  parent_set_code: v.nullish(v.string()),
  card_count: v.number(),
  printed_size: v.nullish(v.number()),
  digital: v.boolean(),
  foil_only: v.boolean(),
  nonfoil_only: v.boolean(),
  scryfall_uri: v.string(),
  uri: v.string(),
  /** Scryfall asks that the set's icon be downloaded and served from your own app rather than linked to, since it may change. */
  icon_svg_uri: v.string(),
  search_uri: v.string()
});

export type ScryfallSet = v.InferOutput<typeof scryfallSet>;
