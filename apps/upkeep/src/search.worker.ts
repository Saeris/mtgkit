// The editor's page searches the cards here, off its own thread: fetching the parts of the search file (src/search.ts, about 1.2 MB compressed the first time), reading them (about 90 ms on a desktop, more on a phone) and searching every card for each query as it is typed (up to 13 ms) would each hold up the page's typing. The page sends a query and which of its results it wants, and is sent those cards; the rules text, the larger half of the file, is fetched the first time a query reads it. The searching is `createCardSearch`'s, from @mtgkit/scrykit/dataset, which has its own tests.
import {
  createCardSearch,
  type CardSearch,
  type Found,
  type SearchPart,
  type Sort
} from "@mtgkit/scrykit/dataset";

/** What the page asks: `count` of the cards a query finds, from the `from`th, of the search file at these addresses. */
export interface Asked {
  id: number;
  parts: Record<SearchPart, string>;
  query: string;
  sort?: Sort;
  from: number;
  count: number;
}

/** What the page is told: the cards, how many the query finds in all and what of it could not be read; or that the search file could not be had. */
export type Answered =
  | {
      id: number;
      total: number;
      from: number;
      cards: Found[];
      problems: string[];
    }
  | { id: number; failed: true };

const fetched = async (address: string): Promise<Response> => {
  const response = await fetch(address);
  if (!response.ok) {
    throw new Error(`The search file answered ${response.status}.`);
  }
  return response;
};

// The parts every search reads, fetched once, and the reader made of them: again with the rules text, once a query has asked for it. A part that could not be had is asked for again by the next query.
interface Basis {
  cards: string;
  ids: Uint8Array;
  rank: string;
}
let basis: Promise<Basis> | undefined;
let reader: Promise<CardSearch> | undefined;
let withText = false;

const fetchBasis = async (
  parts: Record<SearchPart, string>
): Promise<Basis> => {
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

const read = async (
  parts: Record<SearchPart, string>,
  text: boolean
): Promise<CardSearch> => {
  basis ??= fetchBasis(parts);
  const rules = text ? await fetched(parts.text) : undefined;
  return createCardSearch({
    ...(await basis),
    ...(rules === undefined ? {} : { text: await rules.text() })
  });
};

// The rows the last query found, so that more of the same results are not searched for again.
let last:
  | { key: string; search: CardSearch; rows: number[]; problems: string[] }
  | undefined;

const answer = async ({
  id,
  parts,
  query,
  sort = "rank",
  from,
  count
}: Asked): Promise<Answered> => {
  try {
    const key = `${sort}\n${query}`;
    if (last?.key !== key) {
      reader ??= read(parts, withText);
      let search = await reader;
      let found = search.search(query, { sort });
      if (found.needs === "text") {
        withText = true;
        reader = read(parts, true);
        search = await reader;
        found = search.search(query, { sort });
      }
      last = { key, search, rows: found.rows, problems: found.problems };
    }
    const { search, rows, problems } = last;
    return {
      id,
      total: rows.length,
      from,
      cards: rows.slice(from, from + count).map((row) => search.card(row)),
      problems
    };
  } catch {
    // Whatever was being fetched is fetched again for the next query.
    basis = undefined;
    reader = undefined;
    return { id, failed: true };
  }
};

// One query at a time, in the order asked: each reads what the one before it left.
let turn: Promise<void> = Promise.resolve();
const after = async (before: Promise<void>, asked: Asked): Promise<void> => {
  await before;
  globalThis.postMessage(await answer(asked));
};
globalThis.addEventListener("message", (event: MessageEvent<Asked>) => {
  turn = after(turn, event.data);
});
