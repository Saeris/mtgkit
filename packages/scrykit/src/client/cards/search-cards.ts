import * as v from "valibot";
import { text } from "../inputs.ts";
import { scryfallList, type ScryfallList } from "../list.ts";
import { open } from "../open.ts";
import type { Scryfall } from "../scryfall.ts";
import { scryfallCard, type ScryfallCard } from "./card.ts";

export const searchCardsSchema = v.object({
  /** A search in [Scryfall's syntax](https://scryfall.com/docs/syntax), up to 1,000 characters. */
  q: v.pipe(text, v.maxLength(1000)),
  /** Which of the cards that match are left out as the same: `cards` (the default) keeps one printing of each card, `art` one of each illustration, `prints` every printing. */
  unique: v.optional(open<"cards" | "art" | "prints">()),
  /** How the cards are sorted: by `name` (the default), `set`, `released`, `rarity`, `color`, `usd`, `tix`, `eur`, `cmc`, `power`, `toughness`, `edhrec`, `penny`, `artist` or `review`. */
  order:
    v.optional(
      open<
        | "name"
        | "set"
        | "released"
        | "rarity"
        | "color"
        | "usd"
        | "tix"
        | "eur"
        | "cmc"
        | "power"
        | "toughness"
        | "edhrec"
        | "penny"
        | "artist"
        | "review"
      >()
    ),
  dir: v.optional(open<"auto" | "asc" | "desc">()),
  /** Tokens, planes and other extras too. */
  include_extras: v.optional(v.boolean()),
  /** Cards in every language, not only English. */
  include_multilingual: v.optional(v.boolean()),
  /** Rare variants of a card too. */
  include_variations: v.optional(v.boolean()),
  /** Which page, of 175 cards each, from 1. */
  page: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)))
});

/**
 * ### [Search cards](https://scryfall.com/docs/api/cards/search)
 *
 * **GET** `/cards/search`, at most 2 a second
 *
 * One page of the cards that match a search, 175 at a time; {@link pages} reads them all. A search that matches nothing is a {@link ScryfallError} of status 404; a term Scryfall ignored is in the list's `warnings`. Unlike the search on Scryfall's site, it does not try again with extras or other languages, and does not correct spelling.
 */
export const searchCards = async (
  scryfall: Scryfall,
  params: v.InferInput<typeof searchCardsSchema>
): Promise<ScryfallList<ScryfallCard>> =>
  scryfall.request({
    path: "/cards/search",
    query: v.parse(searchCardsSchema, params),
    schema: scryfallList(scryfallCard)
  });
