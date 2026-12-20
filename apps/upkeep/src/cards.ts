// Where a deck's cards come from: the card index first (@mtgkit/scrykit/dataset, Scryfall's bulk data kept in the app's own R2 bucket, CARDS), and Scryfall's API only for what the index does not have. Scryfall shuts out a client that asks /cards/collection faster than twice a second, for 30 seconds at a time, and says heavy lookups "must use the bulk data files". The index never makes a page fail: when it cannot answer, the app asks Scryfall, as it did before the index.
import type { SetCode } from "@mtgkit/arena/deck";
import type { Identifier, LookUp } from "@mtgkit/decklist-tile/decks";
import type {
  CardIndex,
  SearchObject,
  SearchPart
} from "@mtgkit/scrykit/dataset";
import type { Spender } from "./budgets.ts";

/**
 * The most objects a lookup of `identifiers` can read from the index, which is charged to the `r2-reads` budget before it reads any: the pointer and the manifest, then a chunk for each printing asked for by set and number, or a shard and then a chunk for each card asked for any other way; and all of that once more, when a new generation is published while the lookup reads and the generation it began with is removed under it, which the reader answers by looking everything up again in the new one (`packages/scrykit/src/dataset/client.ts`). A lookup reads each object once however many cards are in it, so it reads fewer, and what it did not read is given back afterwards.
 */
export const mostReads = (identifiers: readonly Identifier[]): number =>
  2 *
  (2 +
    identifiers.reduce(
      (objects, identifier) => objects + ("set" in identifier ? 1 : 2),
      0
    ));

// The set codes are in the manifest: reading them reads the pointer and the manifest at most, and the reader does not say how many it read, so both are charged and kept.
const SETS_READS = 2;
// A part of the search file is asked for by its SHA-256, which the manifest of the live generation or of the one before it names: the pointer and a manifest, the other manifest, and the part, and the first two once more when a publish removes the generation under the read. The reader does not say how many it read, so all are charged and kept; a part is kept by each data centre once read (src/search.ts), so that is once a generation in each.
const PART_READS = 5;

/** What the cards are asked of: the index, which is nothing where no bucket is bound for it (a machine with no copy of it); the budgets its reads are charged to; and Scryfall's API, for what the index cannot give. */
export interface Sources {
  index: CardIndex | undefined;
  budget: Spender;
  scryfall: LookUp;
}

/** One request's card lookups. */
export interface Cards {
  /** Scryfall's set codes with Arena's, from the index's manifest; nothing when the index cannot answer, for the caller to ask Scryfall. */
  sets: () => Promise<SetCode[] | undefined>;
  /** The cards the identifiers name: what the index has, and what Scryfall has of the rest. */
  lookUp: LookUp;
  /** The generation the index reads, and how many names its list of card names has, which a generation built before the list was written has none of; nothing when the index cannot answer. */
  generation: () => Promise<{ generation: string; names?: number } | undefined>;
  /** A generation's list of card names, one a line (src/names.ts); null when it has none, and nothing when the index cannot answer. One read. */
  names: (generation: string) => Promise<string | null | undefined>;
  /** The live generation's search file (src/search.ts): how many cards it has, and each part's size and SHA-256. Nothing when its generation has none, or the index cannot answer. */
  search: () => Promise<
    { cards: number; parts: Record<SearchPart, SearchObject> } | undefined
  >;
  /** A part of a search file by its SHA-256; null when no generation kept has it, and nothing when the index cannot answer. */
  searchPart: (
    part: SearchPart,
    sha256: string
  ) => Promise<Uint8Array | null | undefined>;
}

/**
 * The lookups of one request, index first. When the index cannot answer (no bucket bound, nothing published to it yet, the budget for reads spent, the budgets not to be asked, a read that failed) the request asks Scryfall for everything instead, asks the index nothing more, and says once in the Worker's log why, as text, which the log Cloudflare keeps has (it keeps an error's stack and not its message).
 */
export const cardsFrom = ({ index, budget, scryfall }: Sources): Cards => {
  let unanswered = false;
  const without = (why: string): void => {
    if (!unanswered) {
      unanswered = true;
      console.warn(
        `Upkeep's card index could not answer, so Scryfall is asked: ${why}`
      );
    }
    return undefined;
  };

  // `read` against the index, once `reads` are charged and not before.
  const ask = async <T>(
    reads: number,
    read: (cards: CardIndex) => Promise<T>
  ): Promise<T | undefined> => {
    if (unanswered) {
      return undefined;
    }
    if (index === undefined) {
      without("no bucket is bound as CARDS");
      return undefined;
    }
    if (!(await budget.spend({ "r2-reads": reads }))) {
      without(
        budget.spent("r2-reads")
          ? "the budget r2-reads is spent"
          : "the budgets could not be asked"
      );
      return undefined;
    }
    try {
      return await read(index);
    } catch (error) {
      // Everything charged is kept: how much was read before it failed is not known.
      without(error instanceof Error ? error.message : String(error));
      return undefined;
    }
  };

  return {
    sets: async () => ask(SETS_READS, async (cards) => cards.sets()),
    // The generation is in the pointer and the manifest, as the set codes are.
    generation: async () =>
      ask(SETS_READS, async (cards) => cards.generation()),
    names: async (generation) =>
      ask(1, async (cards) => cards.names(generation)),
    // In the pointer and the manifest too.
    search: async () => ask(SETS_READS, async (cards) => cards.search()),
    searchPart: async (part, sha256) =>
      ask(PART_READS, async (cards) => cards.searchPart(part, sha256)),
    lookUp: async (identifiers) => {
      if (identifiers.length === 0) {
        return [];
      }
      const most = mostReads(identifiers);
      const charged = new Date();
      const looked = await ask(most, async (cards) =>
        cards.lookup(identifiers)
      );
      if (looked === undefined) {
        return scryfall(identifiers);
      }
      budget.refund({ "r2-reads": most - looked.reads }, charged);
      return looked.missing.length === 0
        ? looked.found
        : [...looked.found, ...(await scryfall(looked.missing))];
    }
  };
};
