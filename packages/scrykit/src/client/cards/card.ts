// Scryfall's Card object as its API and its bulk files give it, whole: https://scryfall.com/docs/api/cards, read 12 December 2026. Not to be confused with the dataset's `card` (`@mtgkit/scrykit/dataset`), which is the little of a card an index keeps.
//
// How it is read: a field Scryfall adds is kept (`v.looseObject`), a value Scryfall adds to a list is read like the ones before it (`open`), and a field Scryfall documents as Nullable may be missing or null (`v.nullish`). A field is required only where the documentation says it is always there and every card of the 12 December 2026 `default_cards` file has it; `cmc`, `type_line` and `card_back_id`, which the documentation gives as always there, are optional, because the cards whose two sides are each a whole card (`reversible_card`) and the double-sided ones do not have them.
import * as v from "valibot";
import { open } from "../open.ts";
import type { SetType } from "../sets/set.ts";

/** Scryfall's [layouts](https://scryfall.com/docs/api/layouts). */
export type Layout =
  | "normal"
  | "split"
  | "flip"
  | "transform"
  | "modal_dfc"
  | "meld"
  | "leveler"
  | "class"
  | "case"
  | "saga"
  | "adventure"
  | "prepare"
  | "mutate"
  | "prototype"
  | "battle"
  | "planar"
  | "scheme"
  | "vanguard"
  | "token"
  | "double_faced_token"
  | "emblem"
  | "augment"
  | "host"
  | "art_series"
  | "reversible_card"
  | "front_card";

/** The [frames](https://scryfall.com/docs/api/frames) a card is printed in. */
export type Frame = "1993" | "1997" | "2003" | "2015" | "future";

/** The [frame effects](https://scryfall.com/docs/api/frames) a card's frame has. */
export type FrameEffect =
  | "legendary"
  | "miracle"
  | "enchantment"
  | "draft"
  | "devoid"
  | "tombstone"
  | "colorshifted"
  | "inverted"
  | "sunmoondfc"
  | "compasslanddfc"
  | "originpwdfc"
  | "mooneldrazidfc"
  | "waxingandwaningmoondfc"
  | "showcase"
  | "extendedart"
  | "companion"
  | "etched"
  | "snow"
  | "lesson"
  | "shatteredglass"
  | "convertdfc"
  | "fandfc"
  | "upsidedowndfc"
  | "spree"
  | "dark";

/** A colour, by its letter. */
export type Color = "W" | "U" | "B" | "R" | "G";

export type Game = "paper" | "arena" | "mtgo" | "astral" | "sega";

export type Finish = "nonfoil" | "foil" | "etched";

export type Rarity =
  | "common"
  | "uncommon"
  | "rare"
  | "special"
  | "mythic"
  | "bonus";

export type BorderColor =
  | "black"
  | "white"
  | "borderless"
  | "yellow"
  | "silver"
  | "gold";

export type ImageStatus = "missing" | "placeholder" | "lowres" | "highres_scan";

export type Legality = "legal" | "not_legal" | "restricted" | "banned";

export type SecurityStamp =
  | "oval"
  | "triangle"
  | "acorn"
  | "circle"
  | "arena"
  | "heart";

const colors = v.array(open<Color>());

/**
 * A card's pictures, or those of one face of it, by size: https://scryfall.com/docs/api/images.
 *
 * Scryfall's blog post of 14 October 2026 (https://scryfall.com/blog/new-webp-images-jpeg-deprecations-237) moved them to WebP: `thumb`, `grid`, `display`, `crop` and `art` replace the JPEGs `small`, `normal`, `large`, `border_crop` and `art_crop`, which stop on 1 January 2027, except `normal`, which goes on as `jpeg`. `png` stays, but may not be linked to from a page after that date. So the WebP sizes and `png` are required, and the rest are optional, for the answers of today and of 2027 alike.
 */
export const imageUris = v.looseObject({
  /** 146 × 204, WebP. */
  thumb: v.string(),
  /** 488 × 680, WebP. */
  grid: v.string(),
  /** 672 × 936, WebP. */
  display: v.string(),
  /** 480 × 680, WebP, with the rounded corners and most of the border cropped off. */
  crop: v.string(),
  /** 626 × 457, WebP, the art alone. Show it with the artist's name, or with the whole card nearby. */
  art: v.string(),
  /** 744 × 1040, a transparent PNG. Not to be linked to from a page after 1 January 2027; download it instead. */
  png: v.string(),
  /** 488 × 680, JPEG: the one JPEG Scryfall keeps after 1 January 2027, the same picture as `normal`. */
  jpeg: v.optional(v.string()),
  /** 488 × 680, JPEG: renamed `jpeg` on 1 January 2027. `grid` is the WebP. */
  normal: v.optional(v.string()),
  /** A JPEG that stops on 1 January 2027: use `thumb`. */
  small: v.optional(v.string()),
  /** A JPEG that stops on 1 January 2027: use `display`. */
  large: v.optional(v.string()),
  /** A JPEG that stops on 1 January 2027: use `crop`. */
  border_crop: v.optional(v.string()),
  /** A JPEG that stops on 1 January 2027: use `art`. */
  art_crop: v.optional(v.string())
});

/** A [Related Card object](https://scryfall.com/docs/api/cards#related-card-objects): a token a card makes, a meld part, or a card it names. */
export const scryfallRelatedCard = v.looseObject({
  object: v.literal("related_card"),
  id: v.string(),
  component: open<"token" | "meld_part" | "meld_result" | "combo_piece">(),
  name: v.string(),
  type_line: v.string(),
  uri: v.string()
});

/** A [Card Face object](https://scryfall.com/docs/api/cards#card-face-objects): one face of a card of more than one. */
export const scryfallCardFace = v.looseObject({
  object: v.literal("card_face"),
  name: v.string(),
  mana_cost: v.string(),
  artist: v.nullish(v.string()),
  artist_id: v.nullish(v.string()),
  cmc: v.nullish(v.number()),
  color_indicator: v.nullish(colors),
  colors: v.nullish(colors),
  defense: v.nullish(v.string()),
  flavor_text: v.nullish(v.string()),
  illustration_id: v.nullish(v.string()),
  /** The face's pictures, where it is a side of its own; otherwise they are the card's. */
  image_uris: v.nullish(imageUris),
  layout: v.nullish(open<Layout>()),
  loyalty: v.nullish(v.string()),
  oracle_id: v.nullish(v.string()),
  oracle_text: v.nullish(v.string()),
  power: v.nullish(v.string()),
  printed_name: v.nullish(v.string()),
  printed_text: v.nullish(v.string()),
  printed_type_line: v.nullish(v.string()),
  toughness: v.nullish(v.string()),
  type_line: v.nullish(v.string()),
  watermark: v.nullish(v.string())
});

/** A [Card object](https://scryfall.com/docs/api/cards), whole. */
export const scryfallCard = v.looseObject({
  // Core fields.
  object: v.literal("card"),
  id: v.string(),
  lang: v.string(),
  layout: open<Layout>(),
  arena_id: v.nullish(v.number()),
  mtgo_id: v.nullish(v.number()),
  mtgo_foil_id: v.nullish(v.number()),
  multiverse_ids: v.nullish(v.array(v.number())),
  resource_id: v.nullish(v.string()),
  tcgplayer_id: v.nullish(v.number()),
  tcgplayer_etched_id: v.nullish(v.number()),
  cardmarket_id: v.nullish(v.number()),
  /** Missing on a `reversible_card`, whose faces each have one. */
  oracle_id: v.nullish(v.string()),
  prints_search_uri: v.string(),
  rulings_uri: v.string(),
  scryfall_uri: v.string(),
  uri: v.string(),

  // Gameplay fields.
  all_parts: v.nullish(v.array(scryfallRelatedCard)),
  card_faces: v.nullish(v.array(scryfallCardFace)),
  /** Missing on a `reversible_card`, whose faces each have one. */
  cmc: v.nullish(v.number()),
  color_identity: colors,
  color_indicator: v.nullish(colors),
  colors: v.nullish(colors),
  defense: v.nullish(v.string()),
  edhrec_rank: v.nullish(v.number()),
  game_changer: v.nullish(v.boolean()),
  hand_modifier: v.nullish(v.string()),
  keywords: v.array(v.string()),
  /** Each format by Scryfall's key for it (`standard`, `commander`, …), and whether the card is legal there. */
  legalities: v.record(v.string(), open<Legality>()),
  life_modifier: v.nullish(v.string()),
  loyalty: v.nullish(v.string()),
  /** On the faces, rather than here, for a card of more than one. */
  mana_cost: v.nullish(v.string()),
  name: v.string(),
  oracle_text: v.nullish(v.string()),
  penny_rank: v.nullish(v.number()),
  power: v.nullish(v.string()),
  produced_mana: v.nullish(v.array(open<Color | "C">())),
  reserved: v.boolean(),
  toughness: v.nullish(v.string()),
  /** Missing on a `reversible_card`, whose faces each have one. */
  type_line: v.nullish(v.string()),

  // Print fields.
  artist: v.nullish(v.string()),
  artist_ids: v.nullish(v.array(v.string())),
  attraction_lights: v.nullish(v.array(v.number())),
  booster: v.boolean(),
  border_color: open<BorderColor>(),
  card_back_id: v.nullish(v.string()),
  collector_number: v.string(),
  content_warning: v.nullish(v.boolean()),
  digital: v.boolean(),
  finishes: v.array(open<Finish>()),
  flavor_name: v.nullish(v.string()),
  flavor_text: v.nullish(v.string()),
  frame_effects: v.nullish(v.array(open<FrameEffect>())),
  frame: open<Frame>(),
  full_art: v.boolean(),
  games: v.array(open<Game>()),
  highres_image: v.boolean(),
  illustration_id: v.nullish(v.string()),
  image_status: open<ImageStatus>(),
  /** When the card's pictures last changed. Added in October 2026. */
  image_updated_at: v.nullish(v.string()),
  /** The card's pictures, where its faces share one side; a card of two sides has them on its faces. */
  image_uris: v.nullish(imageUris),
  oversized: v.boolean(),
  /** Today's prices, as text, or null where there is none. */
  prices: v.looseObject({
    usd: v.nullish(v.string()),
    usd_foil: v.nullish(v.string()),
    usd_etched: v.nullish(v.string()),
    eur: v.nullish(v.string()),
    eur_foil: v.nullish(v.string()),
    eur_etched: v.nullish(v.string()),
    tix: v.nullish(v.string())
  }),
  printed_name: v.nullish(v.string()),
  printed_text: v.nullish(v.string()),
  printed_type_line: v.nullish(v.string()),
  promo: v.boolean(),
  promo_types: v.nullish(v.array(v.string())),
  /** Where the card is sold. Missing where it is not. */
  purchase_uris: v.nullish(v.record(v.string(), v.string())),
  rarity: open<Rarity>(),
  /** Where the card is on other Magic sites, by the site's key (`gatherer`, `edhrec`, …). */
  related_uris: v.record(v.string(), v.string()),
  released_at: v.string(),
  reprint: v.boolean(),
  scryfall_set_uri: v.string(),
  set_name: v.string(),
  set_search_uri: v.string(),
  set_type: open<SetType>(),
  set_uri: v.string(),
  set: v.string(),
  set_id: v.string(),
  story_spotlight: v.boolean(),
  textless: v.boolean(),
  variation: v.boolean(),
  variation_of: v.nullish(v.string()),
  security_stamp: v.nullish(open<SecurityStamp>()),
  watermark: v.nullish(v.string()),
  preview: v.nullish(
    v.looseObject({
      previewed_at: v.nullish(v.string()),
      source_uri: v.nullish(v.string()),
      source: v.nullish(v.string())
    })
  )
});

export type ScryfallCard = v.InferOutput<typeof scryfallCard>;
export type ScryfallCardFace = v.InferOutput<typeof scryfallCardFace>;
export type ScryfallRelatedCard = v.InferOutput<typeof scryfallRelatedCard>;
export type ImageUris = v.InferOutput<typeof imageUris>;
