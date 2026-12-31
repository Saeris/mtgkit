// The editor's page searches the cards here, off its own thread: fetching the parts of the search file (src/search.ts, about 1.2 MB compressed the first time), reading them (about 90 ms on a desktop, more on a phone) and searching every card for each query as it is typed (up to 13 ms) would each hold up the page's typing. The page sends a query and which of its results it wants, and is sent those cards; the rules text, the larger half of the file, and the part with what fewer searches ask, are each fetched the first time a query reads them. The searching is `createCardSearch`'s, from @mtgkit/scrykit/dataset, which has its own tests.
import {
  FALLING,
  completeQuery,
  createCardSearch,
  describeQuery,
  mendQuery,
  normalizeName,
  parseQuery,
  type CardSearch,
  type Completion,
  type Found,
  type Sort
} from "@mtgkit/scrykit/dataset";
import type { SearchPaths } from "./search.ts";

/** What the page asks of a card it was sent before: its Oracle id, which its own page is named by (pages/cards/[oracle].tsx). The ids are a part of the search file that is fetched the first time one is asked for, since a page that only searches reads none of them. */
export interface Named {
  id: number;
  parts: SearchPaths;
  /** The card's row, as it was found. */
  oracle: number;
}

/** What the page asks: `count` of the cards a query finds, from the `from`th, of the search file at these addresses. `within` is what the page's filters ask, as a search of its own that every card found must answer too. */
export interface Asked {
  id: number;
  parts: SearchPaths;
  query: string;
  within?: string;
  /** The names of the only cards to find, where the search is among a deck's. */
  among?: readonly string[];
  sort?: Sort;
  /** Whether that order runs the greatest first, where it is turned round from the way it runs of itself. An order the query types runs its own way. */
  descending?: boolean;
  from: number;
  count: number;
}

/** What the page is told: the cards, how many the query finds in all, the search said back in words as it was read, what of it could not be read, and the formats a search may ask for; or that the search file could not be had. */
export type Answered =
  | {
      id: number;
      total: number;
      from: number;
      cards: Found[];
      said: string;
      problems: string[];
      /** How many more it would have found among the cards no deck holds, which a search leaves out unless it asks for them. */
      apart: number;
      formats: readonly string[];
      /** How the last term of the query, as it was sent, could be finished. */
      offers: Completion[];
      /** The order the query asks for itself (`order:name`), which is then the order the cards are in whatever the page asked for. */
      sort?: Sort;
      /** The way the query asks for itself (`direction:desc`), or the way the order it asks for runs of itself: whether the cards come the greatest first, whatever the page asked for. */
      descending?: boolean;
      /** The search these cards are of, where it is not the one sent: that one found nothing as it was spelt, and this is it with its names spelt as cards spell them. */
      respelt?: string;
      /** The search sent with the slips in its terms' values put right, where it found cards as it was and finds some so written too: offered, and not searched in its place. */
      meant?: string;
      /** Whether the query, as it was sent, has a term this search has no word for, which Scryfall's own search may read. */
      foreign?: true;
    }
  | { id: number; failed: true };

/** What the page is told of a card it asked the Oracle id of: the id, or null where the cards kept here were laid out before their ids were; or that the ids could not be had. */
export type Naming =
  | { id: number; oracle: string | null }
  | { id: number; failed: true };

/** How many ways to finish a term are offered: what one line under the search's field has room for. */
const OFFERS = 4;

// Ahead of the pictures of the cards already found, which are many and are asked of the network at the same time: a search waits on this, and nothing waits on a picture.
const fetched = async (address: string): Promise<Response> => {
  const response = await fetch(address, { priority: "high" });
  if (!response.ok) {
    throw new Error(`The search file answered ${response.status}.`);
  }
  return response;
};

// The parts every search reads, fetched once, and the reader made of them: again with the rules text or with what fewer searches ask, once a query has asked for either. A part that could not be had forgets itself as it fails, and so is asked for again by the next query that reads it, and fails no search that does not.
interface Basis {
  cards: string;
  ids: Uint8Array;
  rank: string;
}
let basis: Promise<Basis> | undefined;
/** The reader being made, of every part asked for so far. */
let reader: Promise<CardSearch> | undefined;
/** The reader last made, of the parts that were here then: what answers a search that asks for no more than those while a part another asked for is on its way, which on a poor connection is many seconds. */
let ready: CardSearch | undefined;
/** The parts a query has asked for so far, as text once each is fetched, or as nothing where it could not be; and the cards' Oracle ids, as bytes, once a card's has been asked for. */
const extra: Record<"text" | "more", Promise<string | undefined> | undefined> &
  Record<"oracles", Promise<Uint8Array | undefined> | undefined> = {
  text: undefined,
  more: undefined,
  oracles: undefined
};

const fetchBasis = async (parts: SearchPaths): Promise<Basis> => {
  const [cards, ids, rank] = await Promise.all([
    fetched(parts.cards),
    fetched(parts.ids),
    fetched(parts.rank)
  ]);
  return {
    cards: await cards.text(),
    ids: new Uint8Array(await ids.arrayBuffer()),
    rank: await rank.text()
  };
};

/** The parts every search reads, forgotten where they could not be had, with the reader that was waiting for them: the next search asks for them again. */
const basisOf = async (parts: SearchPaths): Promise<Basis> => {
  try {
    return await fetchBasis(parts);
  } catch (error) {
    basis = undefined;
    reader = undefined;
    throw error;
  }
};

const read = async (parts: SearchPaths): Promise<CardSearch> => {
  basis ??= basisOf(parts);
  // Its own, to the end: one that could not be had is forgotten while this waits, and is then no longer `basis`.
  const fetching = basis;
  const [text, more, oracles] = await Promise.all([
    extra.text,
    extra.more,
    extra.oracles
  ]);
  return createCardSearch({
    ...(await fetching),
    ...(text === undefined ? {} : { text }),
    ...(more === undefined ? {} : { more }),
    ...(oracles === undefined ? {} : { oracles })
  });
};

/** A part asked for, as text, or nothing where it could not be fetched, which it never fails for: a reader is made of every part asked for, and a search that reads one of them is not to be failed by another's connection. It is then forgotten, to be asked for again. */
const partOf = async (
  needs: "text" | "more",
  address: string
): Promise<string | undefined> => {
  try {
    return await (await fetched(address)).text();
  } catch {
    extra[needs] = undefined;
    return undefined;
  }
};

/** The cards' Oracle ids, as bytes, or nothing where they could not be fetched, and then forgotten, as a part a query asks for is. */
const oraclesOf = async (address: string): Promise<Uint8Array | undefined> => {
  try {
    return new Uint8Array(await (await fetched(address)).arrayBuffer());
  } catch {
    extra.oracles = undefined;
    return undefined;
  }
};

/** How many readers have been asked for, and which of them `ready` is: one asked for later has every part an earlier one has, and may be made first. */
const readers = { asked: 0, ready: 0 };

/** A reader of every part asked for so far, which is the one to search with once it is made, unless one asked for since was made first. */
const made = async (parts: SearchPaths): Promise<CardSearch> => {
  readers.asked += 1;
  const mine = readers.asked;
  const making = read(parts);
  reader = making;
  const search = await making;
  if (mine > readers.ready) {
    readers.ready = mine;
    ready = search;
  }
  return search;
};

/** Whether something waited for could not be had. */
const lost = async (part: Promise<unknown> | undefined): Promise<boolean> => {
  try {
    await part;
    return false;
  } catch {
    return true;
  }
};

// The rows the last query found, so that more of the same results are not searched for again.
let last:
  | {
      key: string;
      search: CardSearch;
      rows: number[];
      said: string;
      problems: string[];
      apart: number;
      offers: Completion[];
      respelt?: string;
      meant?: string;
      foreign: boolean;
      /** The order what was typed asks for, where it asks for one. */
      typed: Sort | undefined;
      /** The way what was typed asks for, or the way of the order it asks for. */
      way: boolean | undefined;
    }
  | undefined;

const answer = async ({
  id,
  parts,
  query,
  within = "",
  among,
  sort = "rank",
  descending,
  from,
  count
}: Asked): Promise<Answered> => {
  try {
    const key = JSON.stringify([sort, within, query, among, descending]);
    if (last?.key !== key) {
      let search = ready ?? (await (reader ?? made(parts)));
      // The order as what was typed asks for it: the page's turning round is of the order chosen beside the search, and an order typed runs its own way unless it says which.
      const typed = parseQuery(query, search.formats, normalizeName);
      const how = {
        sort,
        within,
        ...(among === undefined ? {} : { among }),
        ...(descending === undefined || typed.sort !== undefined
          ? {}
          : { descending })
      };
      let found = search.search(query, how);
      // A query may read both of the parts fetched when asked for, one after the other.
      while (found.needs === "text" || found.needs === "more") {
        const { needs } = found;
        const address = parts[needs];
        if (address === undefined) {
          // The cards here were laid out before that part was: say so, and find nothing, as a search half answered would find the wrong cards.
          found = {
            query: found.query,
            rows: [],
            apart: 0,
            problems: [
              ...found.problems,
              "The cards kept here cannot yet be searched by that: they will be once they are next brought up to date."
            ]
          };
          break;
        }
        const before = search;
        let part = extra[needs];
        let making: Promise<CardSearch>;
        if (part === undefined) {
          part = partOf(needs, address);
          extra[needs] = part;
          making = made(parts);
        } else {
          // Asked for by a search before this one, and here or on its way: the reader being made has it, where the one this search began with did not.
          making = reader ?? made(parts);
        }
        // The part before the reader, which waits for every part asked for: a search whose own part could not be had says so now, and not once another's has come.
        // oxlint-disable-next-line no-await-in-loop -- one part after another, twice at most.
        if ((await part) === undefined) {
          // Nobody else waits for that reader, and whatever becomes of it is not this search's to say.
          void lost(making);
          throw new Error(`The ${needs} part could not be had.`);
        }
        // oxlint-disable-next-line no-await-in-loop -- as above.
        search = await making;
        if (search === before) {
          // A part fetched and still needed could not be read, and the search has nothing to find.
          break;
        }
        found = search.search(query, how);
      }
      // A name typed with a slip in it finds nothing, which reads as there being no such card: what it finds spelt as the cards spell it is answered in its place, and said to be.
      const respelt =
        found.rows.length === 0 && found.needs === undefined
          ? search.respell(query, how)
          : undefined;
      if (respelt !== undefined) {
        found = search.search(respelt, how);
      }
      // A term whose value has a slip in it is set aside, or finds nothing of its own, and the rest of the search finds cards all the same (`f:modren t:goblin` is every goblin, `t:gobiln or t:elf` the elves): cards were found, so nothing is spelt again, and they are not the ones asked for. The search with its values put right is offered beside them, where it finds any.
      const mended =
        respelt === undefined && found.rows.length > 0
          ? mendQuery(query, search)
          : query;
      const tried = mended === query ? undefined : search.search(mended, how);
      // One that reads a part not yet here may find cards or none, and megabytes are not fetched to say which of an offer nobody has taken up: it is offered, and the press fetches them.
      const meant =
        tried !== undefined &&
        (tried.rows.length > 0 || tried.needs !== undefined)
          ? mended
          : undefined;
      last = {
        key,
        search,
        ...(respelt === undefined ? {} : { respelt }),
        ...(meant === undefined ? {} : { meant }),
        foreign: typed.foreign === true,
        rows: found.rows,
        said: describeQuery(found.query),
        problems: found.problems,
        apart: found.apart,
        // Of what was typed alone: the filters are whole terms already.
        offers: completeQuery(query, search, OFFERS),
        typed: typed.sort,
        way:
          typed.descending ??
          (typed.sort === undefined ? undefined : FALLING.includes(typed.sort))
      };
    }
    const {
      search,
      rows,
      said,
      problems,
      apart,
      offers,
      respelt,
      meant,
      foreign,
      typed,
      way
    } = last;
    return {
      id,
      ...(respelt === undefined ? {} : { respelt }),
      ...(meant === undefined ? {} : { meant }),
      ...(foreign ? { foreign } : {}),
      ...(typed === undefined ? {} : { sort: typed }),
      ...(way === undefined ? {} : { descending: way }),
      total: rows.length,
      from,
      cards: rows.slice(from, from + count).map((row) => search.card(row)),
      said,
      problems,
      apart,
      formats: search.formats,
      offers
    };
  } catch {
    // What could not be fetched has forgotten itself, and is fetched again for the next query that reads it; what was fetched is kept: the parts are megabytes between them, and the connection that has just dropped one is the one to spare the others.
    return { id, failed: true };
  }
};

/** The Oracle id of a card found, from a reader that has the part with them, which is fetched and the reader made again the first time one is asked for. */
const name = async ({ id, parts, oracle: row }: Named): Promise<Naming> => {
  try {
    const address = parts.oracles;
    if (address === undefined) {
      return { id, oracle: null };
    }
    let part = extra.oracles;
    let making: Promise<CardSearch>;
    if (part === undefined) {
      part = oraclesOf(address);
      extra.oracles = part;
      making = made(parts);
    } else {
      // Asked for before, and here or on its way: the reader being made has it.
      making = reader ?? made(parts);
    }
    if ((await part) === undefined) {
      void lost(making);
      throw new Error("The oracles part could not be had.");
    }
    return { id, oracle: (await making).card(row).oracle ?? null };
  } catch {
    return { id, failed: true };
  }
};

// Each as soon as it can be: a search that waits for a part of the file does not hold up the ones asked after it, which are answered with the parts that are here. The page takes the answer to the search as it is now, by its number, and no other.
const told = async (asked: Asked | Named): Promise<void> => {
  globalThis.postMessage(
    "oracle" in asked ? await name(asked) : await answer(asked)
  );
};
globalThis.addEventListener("message", (event: MessageEvent<Asked | Named>) => {
  // Nothing to catch: a search that could not be answered is answered with that.
  void told(event.data);
});
