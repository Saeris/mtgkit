// How an index is laid out as objects in a bucket, or as files in a folder: one pointer object, `current.json`, naming the generation that is live, and everything else under that generation's prefix, `g/<generation>/`. A generation is written whole and never changed; the pointer is rewritten last, so switching to a new generation is one write. Nothing here reads or writes: the builder, the publisher and the reader all name objects with it, so that they agree.

/** The layout's version. A reader refuses a manifest of another, rather than misread it. */
export const FORMAT = 1;

/** The one object outside any generation: which generation is live, and which was before it. */
export const POINTER = "current.json";

export interface Pointer {
  generation: string;
  /** The generation that was live before, kept so that a reader that started with it can finish. */
  previous?: string | undefined;
}

/** A set as the index has it: how many printings of it there are, in how many chunks, and Arena's code for it where it is not Scryfall's. A set Scryfall lists with no printing in the bulk file has none and no chunks, and is kept for its codes. */
export interface IndexedSet {
  printings: number;
  chunks: number;
  arena_code?: string;
  /** The set's name as Scryfall has it, which a list of a card's printings names each by. A generation built before the names were kept has none. */
  name?: string;
}

/** One printing of a card as a list of the card's printings has it: what names it (its set and collector number), what its picture and its page on Scryfall are found by, and what tells one printing from another at a glance. */
export interface Printing {
  id: string;
  set: string;
  collector_number: string;
  /** The set's name, from the generation's list of sets. */
  set_name?: string;
  rarity?: string;
  /** The day the printing was released, `yyyy-mm-dd`. */
  released_at?: string;
}

/** A ruling on a card, as Scryfall's rulings file has it: when it was published, by whom (`wotc` or `scryfall`), and what it says, with mana symbols written as a card's text writes them. */
export interface Ruling {
  published_at: string;
  source: string;
  comment: string;
}

/** What is known of a card that is of no one printing of it: every printing it has, the newest first, and the rulings on it, the oldest first. */
export interface About {
  printings: Printing[];
  rulings: Ruling[];
}

/** The kinds of key a card is found by, other than its set and collector number, each with its own shards. */
export type Kind = "id" | "oracle" | "name";

/** What a generation holds and where it came from. Written last into the generation and read first by a reader. */
export interface Manifest {
  format: typeof FORMAT;
  generation: string;
  /** The bulk file the generation was built from, as Scryfall's /bulk-data described it, with the SHA-256 of the bytes that were read. */
  source: {
    type: string;
    updated_at: string;
    uri: string;
    size: number;
    sha256: string;
  };
  printings: number;
  /** How many shards each index by id, Oracle id and name is spread over. */
  shards: Record<Kind, number>;
  sets: Record<string, IndexedSet>;
  /** How many card names the generation's list of names has (`namesKey`). A generation built before the list was written has none, and no list. */
  names?: number;
  /** The generation's search file (`searchKey`): how many cards each of its parts has a row for, and each part's size and SHA-256. A part whose bytes are those of the generation before has the same SHA-256, which is what a page asks for it by, so that a browser keeps it across generations. A generation built before the search file was written has none. */
  search?: { cards: number; parts: SearchObjects };
  /** What is kept of each card apart from its printings (`aboutKey`): over how many shards, for how many cards, and how many rulings in all. A generation built before it was kept has none. */
  about?: { shards: number; cards: number; rulings: number };
  /** Every object of the generation but the manifest: how many, their size together, and the SHA-256 of their keys and MD5s, one `<key>\t<md5>` line each in key order. A copy of the generation is whole when its objects give the same digest. */
  objects: { count: number; bytes: number; digest: string };
}

/** The parts of a generation's search file, each one object, with a row for every card a player puts in a deck, in the same order in each (search.ts): what is searched for every query (`cards`), the Scryfall id of the printing that stands for each card (`ids`), what each card says, for a query that searches it (`text`), where each stands among the cards Commander decks play (`rank`), what fewer searches ask of a card, its power and toughness, its keyword abilities and where it has been printed among them (`more`), and each card's Oracle id, which is the card's own whichever printing stands for it (`oracles`). Apart, so that a page reads `text`, `more` and `oracles`, the largest, only for what needs them, and so that a day on which only the ranks changed changes one small object. */
export const SEARCH_PARTS = [
  "cards",
  "ids",
  "text",
  "rank",
  "more",
  "oracles"
] as const;
export type SearchPart = (typeof SEARCH_PARTS)[number];

/** Each part of a generation's search file, as its manifest records them. A generation built before `more` was written has none, and a search that needs it cannot be answered from that generation; one built before `oracles` was has none of that, and its cards are found without their Oracle ids. */
export type SearchObjects = Record<
  Exclude<SearchPart, "more" | "oracles">,
  SearchObject
> & {
  more?: SearchObject;
  oracles?: SearchObject;
};

/** One part of a search file, as the manifest records it. */
export interface SearchObject {
  bytes: number;
  sha256: string;
}

/** The generation built from a bulk file, named after the time Scryfall made it, to the second: `2026-12-12T22:06:27.281+00:00` is `20261212T220627Z`. Names sort in time order. */
export const generationOf = (updatedAt: string): string => {
  const time = new Date(updatedAt);
  if (Number.isNaN(time.getTime())) {
    throw new TypeError(`Not a time: ${updatedAt}`);
  }
  return `${time.toISOString().slice(0, 19).replaceAll(/[-:]/gu, "")}Z`;
};

/** 32-bit FNV-1a over a string's UTF-16 code units: which chunk or shard a key is in. Cheap, and the same wherever it runs. */
export const fnv1a = (text: string): number => {
  let hash = 0x81_1c_9d_c5;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01_00_01_93) >>> 0;
  }
  return hash;
};

/** A card's name as the name index has it: the name of its front, lower case. Scryfall finds a card of two names (Fire // Ice) under its first, and a deck record names it by both. */
export const nameKey = (name: string): string =>
  (name.split(" // ")[0] ?? name).toLowerCase();

export const generationPrefix = (generation: string): string =>
  `g/${generation}/`;

export const manifestKey = (generation: string): string =>
  `${generationPrefix(generation)}manifest.json`;

/** The name of every card a player puts in a deck, one a line in code unit order, each once, as Scryfall writes it (`Fire // Ice`): for matching a name as a person wrote it (`createNameMatcher`), which needs every name at once. Not tokens, emblems or art cards. */
export const namesKey = (generation: string): string =>
  `${generationPrefix(generation)}names.tsv`;

const searchFiles: Record<SearchPart, string> = {
  cards: "cards.tsv",
  ids: "ids.bin",
  text: "text.tsv",
  rank: "rank.tsv",
  more: "more.tsv",
  oracles: "oracles.bin"
};

/** One part of the generation's search file. */
export const searchKey = (generation: string, part: SearchPart): string =>
  `${generationPrefix(generation)}s/${searchFiles[part]}`;

/** One chunk of a set's printings: `<collector number>\t<card JSON>` lines in collector number order. Every chunk is written, an empty one too, so that a reader that finds one missing knows its generation is gone. */
export const chunkKey = (
  generation: string,
  set: string,
  chunk: number
): string => `${generationPrefix(generation)}p/${set}/${chunk}.tsv`;

/** The chunk that holds a collector number. */
export const printingKey = (
  generation: string,
  set: string,
  chunks: number,
  collectorNumber: string
): string => chunkKey(generation, set, fnv1a(collectorNumber) % chunks);

const folders: Record<Kind, string> = { id: "i", oracle: "o", name: "n" };

/** One shard of an index: `<key>\t<set>\t<collector number>` lines in key order. Every shard is written, as every chunk is. */
export const shardKey = (
  generation: string,
  kind: Kind,
  shard: number
): string => `${generationPrefix(generation)}${folders[kind]}/${shard}.tsv`;

/** One shard of what is kept of each card apart from its printings: `<Oracle id>\t<JSON>` lines in key order, the JSON a pair of lists, the card's printings each as `[set, collector number, id, rarity, released]` and its rulings each as `[published, source, comment]`. Written small, since a card of many printings has a long line. */
export const aboutShardKey = (generation: string, shard: number): string =>
  `${generationPrefix(generation)}a/${shard}.tsv`;

/** The shard that holds what is kept of a card, by its Oracle id. */
export const aboutKey = (
  generation: string,
  shards: number,
  oracle: string
): string => aboutShardKey(generation, fnv1a(oracle) % shards);

/** The shard that holds a key. */
export const indexKey = (
  generation: string,
  kind: Kind,
  shards: number,
  key: string
): string => shardKey(generation, kind, fnv1a(key) % shards);
