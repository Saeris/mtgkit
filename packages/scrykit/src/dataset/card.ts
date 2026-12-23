// What is kept of a Scryfall card: what a deck needs of it, which printing it is, what a view of a deck shows (mana cost, type, the card's picture, where it is legal), and what tells the cards a deck is about from the rest where only a few can be named (rarity, how much Commander decks play it). The index stores each printing in this shape, and the decklist tile reads Scryfall's API answers with it, so the two cannot drift apart.
import * as v from "valibot";

// What a card says under its name and type, or what one face of it says: Scryfall has these on the card where it has one face, and on each face where it has more.
const rules = {
  oracle_text: v.optional(v.string()),
  power: v.optional(v.string()),
  toughness: v.optional(v.string()),
  loyalty: v.optional(v.string()),
  defense: v.optional(v.string())
};

// A card's pictures, or those of one face of it: Scryfall has them on the card where its faces share one side, and on each face where the card has two sides. Only the two a view shows are kept, as WebP, which Scryfall serves in place of its JPEGs at about half their size: the whole card (`grid`, 488 × 680, for `normal`), and its art alone (`art`, 626 × 457, for `art_crop`), which has to be shown with the artist's name.
const pictures = {
  image_uris: v.optional(v.object({ grid: v.string(), art: v.string() })),
  artist: v.optional(v.string())
};

/** The fields of a Scryfall card object that are kept. Parsing a card with it drops every other field. */
export const card = v.pipe(
  v.object({
    id: v.string(),
    oracle_id: v.optional(v.string()),
    name: v.string(),
    set: v.string(),
    collector_number: v.string(),
    lang: v.string(),
    layout: v.string(),
    mana_cost: v.optional(v.string()),
    cmc: v.optional(v.number()),
    type_line: v.optional(v.string()),
    color_identity: v.array(v.string()),
    // Each format by Scryfall's key for it, and whether the card is `legal`, `not_legal`, `restricted` or `banned` there.
    legalities: v.optional(v.record(v.string(), v.string())),
    // How rare the printing is: `common`, `uncommon`, `rare`, `mythic`, `special` or `bonus`. The printing's own, so one card can have several.
    rarity: v.optional(v.string()),
    // Where the card stands among those Commander decks on EDHREC play most, 1 the most played. The card's own, the same on every printing of it; none for a card EDHREC has no count of.
    edhrec_rank: v.optional(v.number()),
    // The mana the card can make, by Scryfall's letters for it (`W`, `U`, `B`, `R`, `G`, and `C` for colourless), where it makes any: what a deck's costs are weighed against.
    produced_mana: v.optional(v.array(v.string())),
    // The card's keyword abilities and ability words by Scryfall's names for them (`Flying`, `First strike`, `Landfall`), where it has any: what a card read can be asked for more of, without the part of the search file that has every card's.
    keywords: v.optional(v.array(v.string())),
    ...rules,
    ...pictures,
    card_faces: v.optional(
      v.array(
        v.object({
          name: v.string(),
          oracle_id: v.optional(v.string()),
          mana_cost: v.optional(v.string()),
          cmc: v.optional(v.number()),
          type_line: v.optional(v.string()),
          ...rules,
          ...pictures
        })
      )
    )
  }),
  // A card whose two sides are each a whole card (Scryfall's `reversible_card`, which the Jurassic World lands on Arena are) has no mana value, type or Oracle id of its own: each side has them. They are read from the sides, the front's first, so that every card has them in one place. A card refused for lacking them would take its whole deck with it.
  v.transform(({ oracle_id, cmc, type_line, keywords, ...read }) => {
    const [front] = read.card_faces ?? [];
    const identity = oracle_id ?? front?.oracle_id;
    return {
      ...read,
      ...(identity === undefined ? {} : { oracle_id: identity }),
      // Scryfall writes an empty list on a card with none, which is half the printings there are: none is kept for those.
      ...(keywords === undefined || keywords.length === 0 ? {} : { keywords }),
      cmc: cmc ?? front?.cmc ?? 0,
      type_line:
        type_line ??
        (read.card_faces ?? []).map((face) => face.type_line ?? "").join(" // ")
    };
  })
);

export type Card = v.InferOutput<typeof card>;
