// What someone browsing everyone's decks asks of the list (src/listing.ts), and what they are answered: the decks whose name, owner or cards have the words searched for, of the format and the colours chosen, in the order chosen, a page of them at a time. With no page and no network in it: a search is the address it is at (`/decks?q=…`), so that it can be sent to someone, opened again, and answered by the server to a browser that runs no script.
import { formats } from "@mtgkit/formats";
import type { Listed } from "./listing.ts";

/** How many decks a page of the list has, and how many more each asking for more adds. */
export const PAGE = 60;
// How many decks one answer has at the most, however many were asked for: an address is whatever anyone types.
const MOST = 600;
// How many of the cards a search found in a deck are said on its tile.
const SAID = 3;

/** The colours a deck may be asked for by, as Magic orders them, and `C` for a deck of none. */
export const COLOURS = ["W", "U", "B", "R", "G", "C"] as const;

/** The orders the list can be put in. The first is the one it is in when none is asked for; the last is offered only where decks are rated (src/rating.ts). */
export const SORTS = [
  { key: "new", name: "Newest" },
  { key: "name", name: "Name" },
  { key: "rated", name: "Top rated" }
] as const;
export type Sort = (typeof SORTS)[number]["key"];

/** What was asked of the list. */
export interface Asked {
  /** The words searched for, as they were typed. */
  q: string;
  /** The key of the format the decks are to be legal in, or none. */
  format: string;
  /** The colours the decks are to have, in Magic's order: `C` alone is a deck of no colour. */
  colours: string[];
  /** Whether the decks are to have those colours and no other. */
  only: boolean;
  sort: Sort;
  /** How many decks are shown. */
  shown: number;
}

/** A search for nothing in particular: every deck, the newest first. */
export const EVERYTHING: Asked = {
  q: "",
  format: "",
  colours: [],
  only: false,
  sort: "new",
  shown: PAGE
};

const isSort = (key: string | undefined): key is Sort =>
  SORTS.some((sort) => sort.key === key);

/** The colours among `letters`, each once and in Magic's order. No colour goes with colourless: a deck is one or the other, so the last of the two to be asked for is the one meant. */
export const coloursOf = (letters: string): string[] => {
  const asked = letters.toUpperCase();
  const chosen = COLOURS.filter(
    (colour) => colour !== "C" && asked.includes(colour)
  );
  const last = Math.max(
    -1,
    ...chosen.map((colour) => asked.lastIndexOf(colour))
  );
  return asked.lastIndexOf("C") > last ? ["C"] : chosen;
};

/**
 * What an address asks for, from its query (`?q=…&format=…&c=…&only=1&sort=…&shown=…`). Whatever of it is not something the list can be asked is taken as not asked: an address is what anyone types, and a list is what it answers with.
 */
export const askedOf = (
  query: Readonly<Record<string, string | undefined>>
): Asked => {
  const shown = Number(query["shown"]);
  return {
    q: (query["q"] ?? "").trim().slice(0, 200),
    format: formats.some(({ key }) => key === query["format"])
      ? (query["format"] ?? "")
      : "",
    colours: coloursOf(query["c"] ?? ""),
    only: query["only"] === "1",
    sort: isSort(query["sort"]) ? query["sort"] : "new",
    shown:
      Number.isInteger(shown) && shown > PAGE ? Math.min(shown, MOST) : PAGE
  };
};

/** The address of a search: the list's own, with only what was asked for that is not what the list does unasked, so that the same search has one address and a search for nothing is `/decks`. */
export const addressOf = (
  asked: Partial<Asked>
): "/decks" | `/decks?${string}` => {
  const { q, format, colours, only, sort, shown } = {
    ...EVERYTHING,
    ...asked
  };
  const query = new URLSearchParams();
  if (q.trim() !== "") {
    query.set("q", q.trim());
  }
  if (format !== "") {
    query.set("format", format);
  }
  if (colours.length > 0) {
    query.set("c", colours.join("").toLowerCase());
    if (only && !colours.includes("C")) {
      query.set("only", "1");
    }
  }
  if (sort !== "new") {
    query.set("sort", sort);
  }
  if (shown > PAGE) {
    query.set("shown", String(shown));
  }
  const said = query.toString();
  return said === "" ? "/decks" : `/decks?${said}`;
};

/** Whether anything narrows the list: a search for nothing in particular, in whatever order, narrows nothing. */
export const narrowed = ({ q, format, colours }: Asked): boolean =>
  q !== "" || format !== "" || colours.length > 0;

/** Text as a search reads it: without case, without the marks over letters, and with one kind of apostrophe, so that "lim-dul's vault" finds Lim-Dûl's Vault. */
export const folded = (text: string): string =>
  text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[\u2018\u2019]/gu, "'")
    .toLowerCase();

/** The words of a search: each run of letters between spaces, and what is between two quotation marks as one, spaces and all. */
export const termsOf = (q: string): string[] =>
  [...folded(q).matchAll(/"(?<phrase>[^"]+)"?|(?<word>\S+)/gu)]
    // A mark with nothing after it yet is no word.
    .map(({ groups }) =>
      (groups?.["phrase"] ?? groups?.["word"] ?? "").replaceAll('"', "").trim()
    )
    .filter((term) => term !== "");

// A deck as a search reads it, folded once for as long as the deck is kept: the list is searched at every keystroke of everyone searching it.
interface Read {
  name: string;
  by: string;
  plays: Array<{ name: string; read: string }>;
}
const reads = new WeakMap<Listed, Read>();
const readOf = (deck: Listed): Read => {
  let read = reads.get(deck);
  if (read === undefined) {
    read = {
      name: folded(deck.name),
      // Whose it is, as it is written and as it is said: `@alice.test` finds what `alice.test` does.
      by:
        deck.handle === undefined
          ? folded(deck.did)
          : `@${folded(deck.handle)}`,
      plays: (deck.plays ?? []).map((name) => ({ name, read: folded(name) }))
    };
    reads.set(deck, read);
  }
  return read;
};

/**
 * Whether a deck has every word searched for, in its name, in whose it is, or in the name of a card it plays; and the cards the words were found in, where its name did not have them, since nothing else of a tile says why a deck called "Friday night" answers a search for a card. Nothing, for a deck that has not every word.
 */
export const matchOf = (
  deck: Listed,
  terms: readonly string[]
): string[] | undefined => {
  const { name, by, plays } = readOf(deck);
  const cards = new Set<string>();
  for (const term of terms) {
    if (name.includes(term) || by.includes(term)) {
      continue;
    }
    const found = plays.filter(({ read }) => read.includes(term));
    if (found.length === 0) {
      return undefined;
    }
    // The card the word is the most of: "bolt" is said to have found Lightning Bolt before Boltwave Elemental.
    const [nearest] = found.toSorted((a, b) => a.read.length - b.read.length);
    if (nearest !== undefined) {
      cards.add(nearest.name);
    }
  }
  return [...cards].slice(0, SAID);
};

/** Whether a deck has the colours asked for: all of them, and with `only` no other. A deck of no colour is asked for by `C`. */
export const coloured = (
  deck: Pick<Listed, "colours">,
  colours: readonly string[],
  only: boolean
): boolean => {
  if (colours.length === 0) {
    return true;
  }
  if (colours.includes("C")) {
    return deck.colours.length === 0;
  }
  return (
    colours.every((colour) => deck.colours.includes(colour)) &&
    (!only || deck.colours.length === colours.length)
  );
};

/** A deck of an answer: the deck, and the cards a search found in it. */
export type FoundDeck = Listed & { matched?: string[] };

/** What a search is answered with. */
export interface Found {
  /** The decks shown: as many as were asked for, of those that answer the search. */
  decks: FoundDeck[];
  /** How many decks answer the search. */
  total: number;
  /** How many decks answer the search in each format, were it asked for instead of the format that was: the formats there is something to see in, in the order Magic's formats are listed in. */
  formats: Array<{ key: string; name: string; count: number }>;
  /** How many decks the list has in all. */
  all: number;
}

type Order = (a: Listed, b: Listed) => number;

// How many ratings at the mean every deck is taken to have before its own are counted.
const PRIOR = 5;

/**
 * The best rated first, of `decks`, and those nobody has rated after them, the newest first.
 *
 * Not by the mean of a deck's ratings alone, which puts a deck one person gave five stars above one forty people gave four and a half. Each deck is taken to start with a few ratings at the mean of all the ratings there are, which its own then move: one rating moves it a little, and forty say what the deck is. It is the average a list of films or of board games is ordered by, for the same reason.
 */
const byRating = (decks: readonly Listed[]): Order => {
  const all = decks.reduce(
    (sums, { rated }) => ({
      count: sums.count + (rated?.count ?? 0),
      sum: sums.sum + (rated?.sum ?? 0)
    }),
    { count: 0, sum: 0 }
  );
  const mean = all.count === 0 ? 0 : all.sum / all.count;
  const score = ({ rated }: Listed): number =>
    rated === undefined
      ? Number.NEGATIVE_INFINITY
      : (PRIOR * mean + rated.sum) / (PRIOR + rated.count);
  return (a, b) => {
    const [one, other] = [score(a), score(b)];
    return one === other ? b.at - a.at : other - one;
  };
};

const orders: Record<Sort, (decks: readonly Listed[]) => Order> = {
  new: () => (a, b) => b.at - a.at,
  // By name as a person reads names, whatever their case, and the newer first of two called the same.
  name: () => (a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || b.at - a.at,
  rated: byRating
};

/** The list, as it answers a search. */
export const answerOf = (decks: readonly Listed[], asked: Asked): Found => {
  const terms = termsOf(asked.q);
  // Everything asked for but the format, which the count of each format is then of.
  const answering = decks.flatMap((deck): FoundDeck[] => {
    if (!coloured(deck, asked.colours, asked.only)) {
      return [];
    }
    const matched = matchOf(deck, terms);
    if (matched === undefined) {
      return [];
    }
    return [matched.length > 0 ? { ...deck, matched } : deck];
  });
  const counts = new Map<string, number>();
  for (const { formats: legal = [] } of answering) {
    for (const key of legal) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const of =
    asked.format === ""
      ? answering
      : answering.filter(({ formats: legal }) => legal?.includes(asked.format));
  return {
    decks: of.toSorted(orders[asked.sort](decks)).slice(0, asked.shown),
    total: of.length,
    formats: formats
      .map(({ key, name }) => ({ key, name, count: counts.get(key) ?? 0 }))
      // The format asked for is always among them, so that what was chosen is there to be seen chosen.
      .filter(({ key, count }) => count > 0 || key === asked.format),
    all: decks.length
  };
};
