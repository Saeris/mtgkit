// The card data a deck needs from Scryfall: which printing an Arena line names, and what a view of the deck shows (mana cost, type, the card's picture, where it is legal). Records hold references only (SPEC.md §6), so this is looked up when a deck is imported and when a view of it is built, and is never written to a record.
import type { ArenaDeck } from "@mtgkit/arena";
import {
  isPrinting,
  scryfallSet,
  type Catalogue as Cards,
  type SetCode
} from "@mtgkit/arena/deck";
import type { Deck } from "@mtgkit/lexicons";
import { getCardCollection, listSets, type Scryfall } from "@mtgkit/scrykit";
import { card, type Card, type Identifier } from "@mtgkit/scrykit/dataset";

// The fields of a Scryfall card object a deck keeps are @mtgkit/scrykit's, which keeps cards in the same shape in its index of Scryfall's bulk data, so that a card from either is the same.
export type { Card, Identifier };

/** The cards of a deck, as fully as a view of it needs them. */
export type Catalogue = Cards<Card>;

/** Looks cards up by the identifiers Scryfall's /cards/collection takes, each asked for once: the cards found, and nothing for one that is not. Scryfall's API (`fromScryfall`), or anything that answers the same, such as an index of Scryfall's bulk data that asks Scryfall only for what it lacks. */
export type LookUp = (identifiers: Identifier[]) => Promise<Card[]>;

/** Scryfall's set codes, with Arena's where they differ: what writing a deck back as an Arena export needs, and no more. Asked of Scryfall's /sets through `scryfall`, the client of `@mtgkit/scrykit`. */
export const fetchSets = async (scryfall: Scryfall): Promise<SetCode[]> =>
  (await listSets(scryfall)).data.map(({ code, arena_code: arena }) =>
    arena === undefined || arena === null || arena === code
      ? { code }
      : { code, arena_code: arena }
  );

/** Looks cards up on Scryfall's /cards/collection through `scryfall`, the client of `@mtgkit/scrykit`, which sends them 75 a request, one request after another at Scryfall's pace, and refuses to send anything while a 429's wait lasts. Each card is read with `card`, for what a deck keeps of it, and not whole: reading every field of 75 cards takes about twice as long, on a Worker allowed 10 ms of CPU time a request, and a card would be refused for a field the deck never reads. */
export const fromScryfall =
  (scryfall: Scryfall): LookUp =>
  async (identifiers) =>
    identifiers.length === 0
      ? []
      : (await getCardCollection(scryfall, { identifiers }, card)).data;

// Each card asked for once, however many lines name it: Scryfall would find it, and count it, as many times.
const distinct = (identifiers: Identifier[]): Identifier[] => [
  ...new Map(
    identifiers.map((identifier) => [JSON.stringify(identifier), identifier])
  ).values()
];

/** Looks up the cards a deck record names, for a view of it: the printing where the record names one, and otherwise the card, by Scryfall's id for it where the record has that and by its name where it does not. */
export const fetchCards = async (deck: Deck, lookUp: LookUp): Promise<Card[]> =>
  lookUp(
    distinct(
      deck.slots.flatMap(({ card: named }): Identifier[] => {
        if (isPrinting(named)) {
          return [{ set: named.set, collector_number: named.collectorNumber }];
        }
        if (typeof named["oracleId"] === "string") {
          return [{ oracle_id: named["oracleId"] }];
        }
        // Scryfall finds a card of two names (Fire // Ice) under its first, and not under both together, which is how a record names it.
        return typeof named["name"] === "string"
          ? [{ name: named["name"].split(" // ")[0] ?? named["name"] }]
          : [];
      })
    )
  );

const within = (written: string, least: number, most: number): boolean =>
  written.length >= least && written.length <= most;

/** Looks up every card of an Arena deck, with `sets`, Scryfall's set codes with Arena's (`fetchSets`, or a copy the caller keeps, as Scryfall asks its clients to), to translate Arena's codes into Scryfall's. */
export const fetchCatalogue = async (
  deck: ArenaDeck,
  sets: SetCode[],
  lookUp: LookUp
): Promise<Catalogue> => {
  // A card Scryfall does not know is left out: the importer keeps its line as a card known only by name.
  const cards = await lookUp(
    distinct(
      deck.blocks
        .flatMap(({ lines }) => lines)
        .flatMap(({ set, collectorNumber, name }): Identifier[] => {
          if (set === undefined || collectorNumber === undefined) {
            // Scryfall finds a card of two names (Fire // Ice) under its first, and not under both together, which is how a line may name it, as `fetchCards` asks for one.
            return [{ name: name.split(" // ")[0] ?? name }];
          }
          const code = scryfallSet(sets, set);
          // Scryfall answers 400 to the whole request, every card in it, when one printing's set code is not 3 to 6 characters or its collector number not 1 to 10. No printing it has is written that way, so such a line is not asked about, and is left out as a printing it does not know would be.
          return within(code, 3, 6) && within(collectorNumber, 1, 10)
            ? [{ set: code, collector_number: collectorNumber }]
            : [];
        })
    )
  );
  return { sets, cards };
};
