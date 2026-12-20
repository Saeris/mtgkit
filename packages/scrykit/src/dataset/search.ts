// The search file: what is asked of every card at once, which the index's chunks and shards cannot answer, since each holds a few cards by their key. It has a row for every card a player puts in a deck (not its printings, and not tokens, emblems or art cards), in four parts with their rows in one order, so that a page reads only the parts a search needs (layout.ts, `SEARCH_PARTS`). `writeSearch` lays the parts out, for the builder; `createCardSearch` reads them and answers searches, in a page's worker or anywhere else, since making it over every card takes longer than a Worker's request may spend. Pure, and needing nothing but the parts.
import type { SearchPart } from "./layout.ts";
import { normalizeName } from "./names.ts";
import {
  COLOURS,
  parseQuery,
  RARITIES,
  type Operator,
  type Query
} from "./query.ts";

/** The version of the parts' layout, which the first line of `cards` says. A reader refuses another. */
export const SEARCH_FORMAT = 1;

/** What the builder knows of a card, from the printing that stands for it and, for its rarities, from every printing. */
export interface SearchSource {
  /** The card's whole name, as Scryfall writes it, and the name of each of its faces, which its text may say. */
  name: string;
  faces: readonly string[];
  /** The cost as Scryfall writes it: `{1}{R}`, or `{1}{R} // {1}{U}` for a card cast as either half. */
  cost: string;
  mv: number;
  colors: readonly string[];
  identity: readonly string[];
  type: string;
  /** Scryfall's word for the rarity of each printing. */
  rarities: Iterable<string>;
  /** Each format by Scryfall's key, and Scryfall's word for how the card stands there. */
  legalities: Readonly<Record<string, string>>;
  /** The Scryfall id of the printing that stands for the card, whose picture a result shows. */
  id: string;
  /** Whether that printing has a picture on its back as well. */
  twoSided: boolean;
  text: string;
  /** Where the card stands among those Commander decks play most, 1 the most played. */
  rank: number | undefined;
}

const rarityLetters: Record<string, string> = {
  common: "c",
  uncommon: "u",
  rare: "r",
  special: "s",
  mythic: "m",
  bonus: "b"
};

const REMINDER = /\s*\([^)]*\)/gu;

/** What a card says, as it is searched: without its reminder text, its own name and its faces' as `~`, in lower case, and a paragraph's end as `|`, so that it is one line and no words are found across two paragraphs. */
const searchable = ({ name, faces, text }: SearchSource): string => {
  let said = text.replaceAll(REMINDER, "");
  // The longest name first: a face's name is part of the whole card's.
  for (const own of [name, ...faces].toSorted((a, b) => b.length - a.length)) {
    if (own !== "") {
      said = said.replaceAll(own, "~");
    }
  }
  return said
    .toLowerCase()
    .replaceAll(/\s*\n\s*/gu, "|")
    .replaceAll("\t", " ");
};

const lettersOf = (colours: readonly string[]): string =>
  COLOURS.filter((colour) => colours.includes(colour)).join("");

const HEX = /^[0-9a-f]{32}$/u;

/** The parts of a search file over `cards`, in the order of their names and then of their ids, so that the same cards give the same bytes. */
export const writeSearch = (
  cards: readonly SearchSource[]
): Record<SearchPart, string | Uint8Array> => {
  const ordered = cards.toSorted(
    (a, b) =>
      (a.name < b.name ? -1 : Number(a.name > b.name)) ||
      (a.id < b.id ? -1 : Number(a.id > b.id))
  );
  const formats = [
    ...new Set(ordered.flatMap(({ legalities }) => Object.keys(legalities)))
  ].toSorted();
  const ids = new Uint8Array(ordered.length * 16);
  const rows = ordered.map((card, row) => {
    const hex = card.id.toLowerCase().replaceAll("-", "");
    if (!HEX.test(hex)) {
      throw new TypeError(`${card.name} has no Scryfall id: ${card.id}`);
    }
    for (let byte = 0; byte < 16; byte++) {
      ids[row * 16 + byte] = Number.parseInt(
        hex.slice(byte * 2, byte * 2 + 2),
        16
      );
    }
    const rarities = new Set(
      [...card.rarities].map((rarity) => rarityLetters[rarity])
    );
    return [
      card.name,
      card.cost,
      String(card.mv),
      lettersOf(card.colors),
      lettersOf(card.identity),
      card.type,
      RARITIES.filter((letter) => rarities.has(letter)).join(""),
      // One letter a format: l(egal), r(estricted), b(anned) or n(ot legal), as is anything else Scryfall may come to say.
      formats
        .map((format) => {
          const letter = (card.legalities[format] ?? "n").charAt(0);
          return "lrb".includes(letter) ? letter : "n";
        })
        .join(""),
      card.twoSided ? "2" : "1"
    ]
      .map((field) => field.replaceAll(/[\t\n]/gu, " "))
      .join("\t");
  });
  const head = JSON.stringify({
    format: SEARCH_FORMAT,
    columns: [
      "name",
      "cost",
      "mv",
      "colors",
      "identity",
      "type",
      "rarities",
      "legal",
      "sides"
    ],
    formats
  });
  return {
    cards: `${[head, ...rows].join("\n")}\n`,
    ids,
    text: `${ordered.map(searchable).join("\n")}\n`,
    rank: `${ordered.map(({ rank }) => (rank === undefined ? "" : String(rank))).join("\n")}\n`
  };
};

/** A card as a search finds it: enough to show it among results and to ask the index for the rest. */
export interface Found {
  /** Which row of the search file it is, which is what a search answers with. */
  row: number;
  name: string;
  cost: string;
  mv: number;
  /** Colours by their letters, in Magic's order: `RG`. */
  colors: string;
  identity: string;
  type: string;
  /** The rarities it has been printed at, by their letters, least first. */
  rarities: string;
  twoSided: boolean;
  /** The Scryfall id of the printing that stands for it; none until the `ids` part is read. */
  id?: string;
}

export interface Searched {
  /** The rows found, in the order asked for. */
  rows: number[];
  /** What of the search could not be read, and was left out of it. */
  problems: string[];
  /** A part the search needs and the reader was not given: nothing is found until it is. */
  needs?: SearchPart;
}

/** `rank`: the cards Commander decks play most first, where the `rank` part is read, and the card whose name the search spells first of all. `name`: by name. `mv`: by mana value, least first. */
export type Sort = "rank" | "name" | "mv";

export interface CardSearch {
  /** How many cards the file has. */
  readonly cards: number;
  /** Scryfall's keys for the formats it has legalities for. */
  readonly formats: readonly string[];
  search(text: string, options?: { sort?: Sort }): Searched;
  card(row: number): Found;
  /** How the card stands in a format: `l` legal, `r` restricted, `b` banned, `n` not legal. */
  standing(row: number, format: string): string;
}

const lines = (part: string): string[] => {
  const split = part.split("\n");
  if (split.at(-1) === "") {
    split.pop();
  }
  return split;
};

const bitsOf = (letters: string): number => {
  let bits = 0;
  for (const letter of letters) {
    bits |= 1 << COLOURS.indexOf(letter);
  }
  return bits;
};

const same = (a: number, b: number): boolean => a === b;

const comparisons: Record<Operator, (a: number, b: number) => boolean> = {
  ":": same,
  "=": same,
  "!=": (a, b) => a !== b,
  "<": (a, b) => a < b,
  "<=": (a, b) => a <= b,
  ">": (a, b) => a > b,
  ">=": (a, b) => a >= b
};

const within = (held: number, asked: number): boolean => (held & ~asked) === 0;

/** Colours `held` against those `asked`, as sets: `<=` is "no colour but these", `>=` "every one of these". */
const setComparisons: Record<
  Exclude<Operator, ":">,
  (held: number, asked: number) => boolean
> = {
  "=": same,
  "!=": (held, asked) => held !== asked,
  "<=": within,
  "<": (held, asked) => within(held, asked) && held !== asked,
  ">=": (held, asked) => within(asked, held),
  ">": (held, asked) => within(asked, held) && held !== asked
};

const hex = (byte: number): string => byte.toString(16).padStart(2, "0");

/**
 * A reader of a search file. `cards` is needed; a search that sorts by rank reads `rank`, a result's `id` reads `ids`, and a search of what cards say reads `text`, and answers that it `needs` it when it has not been given.
 */
export const createCardSearch = (
  parts: { cards: string } & Partial<Record<SearchPart, string | Uint8Array>>
): CardSearch => {
  const [head = "", ...rows] = lines(parts.cards);
  const { format: version, formats }: { format?: unknown; formats?: string[] } =
    JSON.parse(head);
  if (version !== SEARCH_FORMAT || formats === undefined) {
    throw new Error(
      `The search file is of format ${String(version)}, and this reader reads format ${SEARCH_FORMAT}`
    );
  }
  const count = rows.length;
  const names: string[] = [];
  const costs: string[] = [];
  const mvs = new Float64Array(count);
  const colors = new Uint8Array(count);
  const identities = new Uint8Array(count);
  const types: string[] = [];
  const typed: string[] = [];
  const rarities: string[] = [];
  const legal: string[] = [];
  const sides = new Uint8Array(count);
  for (const [row, line] of rows.entries()) {
    const [
      name = "",
      cost = "",
      mv = "",
      color = "",
      identity = "",
      type = "",
      rarity = "",
      standings = "",
      side = ""
    ] = line.split("\t");
    names.push(name);
    costs.push(cost);
    mvs[row] = Number(mv);
    colors[row] = bitsOf(color);
    identities[row] = bitsOf(identity);
    types.push(type);
    typed.push(type.toLowerCase());
    rarities.push(rarity);
    legal.push(standings);
    sides[row] = side === "2" ? 2 : 1;
  }

  const sized = <T extends { length: number }>(
    part: SearchPart,
    read: T,
    each: number
  ): T => {
    if (read.length !== count * each) {
      throw new Error(
        `The search file's ${part} has ${read.length / each} rows and its cards ${count}: they are not of one generation`
      );
    }
    return read;
  };
  const text =
    typeof parts.text === "string"
      ? sized("text", lines(parts.text), 1)
      : undefined;
  const ids =
    parts.ids instanceof Uint8Array ? sized("ids", parts.ids, 16) : undefined;
  // The rows from the most played card to the least, then those with no rank, each run in the order of the names.
  const ranked =
    typeof parts.rank === "string"
      ? ((): number[] => {
          const ranks = sized("rank", lines(parts.rank), 1).map((rank) =>
            rank === "" ? Number.POSITIVE_INFINITY : Number(rank)
          );
          return ranks
            .map((_, row) => row)
            .toSorted((a, b) => (ranks[a] ?? 0) - (ranks[b] ?? 0) || a - b);
        })()
      : undefined;

  // The names as they are compared, made for the first search that asks about names: a search by type or colour alone never needs them.
  let plain: string[] | undefined;
  const plainNames = (): string[] => {
    plain ??= names.map(normalizeName);
    return plain;
  };

  /** What tells whether a row is found, made once a search and asked of each row. */
  const test = (query: Query): ((row: number) => boolean) => {
    if (query.kind === "all") {
      return () => true;
    }
    if (query.kind === "and" || query.kind === "or") {
      const of = query.of.map(test);
      return query.kind === "and"
        ? (row): boolean => of.every((one) => one(row))
        : (row): boolean => of.some((one) => one(row));
    }
    if (query.kind === "not") {
      const of = test(query.of);
      return (row) => !of(row);
    }
    if (query.kind === "name") {
      const compared = plainNames();
      return query.exact
        ? (row): boolean => compared[row] === query.text
        : (row): boolean => compared[row]?.includes(query.text) ?? false;
    }
    if (query.kind === "type") {
      return (row) => typed[row]?.includes(query.text) ?? false;
    }
    if (query.kind === "text") {
      return (row) => text?.[row]?.includes(query.text) ?? false;
    }
    if (query.kind === "colors" || query.kind === "identity") {
      const held = query.kind === "colors" ? colors : identities;
      // A colour is asked for as "at least these", and an identity as "no more than these", which is what a commander allows. No colours at all is only ever asked for as itself.
      const own = query.kind === "colors" && query.bits !== 0 ? ">=" : "<=";
      const fits =
        setComparisons[query.operator === ":" ? own : query.operator];
      return (row) => fits(held[row] ?? 0, query.bits);
    }
    if (query.kind === "many") {
      const held = query.of === "colors" ? colors : identities;
      return (row) => {
        const bits = held[row] ?? 0;
        return (bits & (bits - 1)) !== 0;
      };
    }
    if (query.kind === "mv") {
      const fits = comparisons[query.operator];
      return (row) => fits(mvs[row] ?? 0, query.value);
    }
    if (query.kind === "rarity") {
      const fits = comparisons[query.operator];
      // One of its printings is enough: a card printed at common and at rare is both.
      return (row) => {
        for (const letter of rarities[row] ?? "") {
          if (fits(RARITIES.indexOf(letter), query.value)) {
            return true;
          }
        }
        return false;
      };
    }
    const at = formats.indexOf(query.format);
    return (row) => query.standings.includes(legal[row]?.charAt(at) ?? "n");
  };

  /** Whether a search asks what cards say, and the names it spells out where it must find them all, joined as one. */
  const asks = (query: Query): { text: boolean; named: string[] } => {
    if (query.kind === "text") {
      return { text: true, named: [] };
    }
    if (query.kind === "name") {
      return { text: false, named: [query.text] };
    }
    if (query.kind === "not") {
      return { text: asks(query.of).text, named: [] };
    }
    if (query.kind === "and" || query.kind === "or") {
      const of = query.of.map(asks);
      return {
        text: of.some((one) => one.text),
        // Names it may find either of say nothing of which card is meant.
        named: query.kind === "and" ? of.flatMap((one) => one.named) : []
      };
    }
    return { text: false, named: [] };
  };

  return {
    cards: count,
    formats,
    search: (written, { sort = "rank" } = {}) => {
      const { query, problems } = parseQuery(written, formats, normalizeName);
      const { text: reads, named } = asks(query);
      if (reads && text === undefined) {
        return { rows: [], problems, needs: "text" };
      }
      const found = test(query);
      const order = sort === "rank" ? ranked : undefined;
      const hits: number[] = [];
      for (let at = 0; at < count; at++) {
        const row = order?.[at] ?? at;
        if (found(row)) {
          hits.push(row);
        }
      }
      if (sort === "mv") {
        hits.sort((a, b) => (mvs[a] ?? 0) - (mvs[b] ?? 0) || a - b);
      } else if (sort === "rank" && named.length > 0) {
        // The card the words spell, before the rest: `opt` is Opt before it is Optimistic Scavenger. No further than that: of the cards whose names start with `bolt`, none is the Lightning Bolt most decks mean.
        const spelt = named.join(" ");
        const compared = plainNames();
        // A sort keeps the order of those it finds alike, which is the order of their ranks.
        hits.sort(
          (a, b) =>
            Number(compared[b] === spelt) - Number(compared[a] === spelt)
        );
      }
      return { rows: hits, problems };
    },
    card: (row) => {
      if (!Number.isInteger(row) || row < 0 || row >= count) {
        throw new RangeError(`The search file has no row ${row}`);
      }
      const at = row * 16;
      const bytes = ids?.subarray(at, at + 16);
      const id =
        bytes === undefined
          ? undefined
          : [4, 2, 2, 2, 6]
              .map((length, group, lengths) => {
                const start = lengths
                  .slice(0, group)
                  .reduce((sum, one) => sum + one, 0);
                return [...bytes.subarray(start, start + length)]
                  .map(hex)
                  .join("");
              })
              .join("-");
      return {
        row,
        name: names[row] ?? "",
        cost: costs[row] ?? "",
        mv: mvs[row] ?? 0,
        colors: COLOURS.filter(
          (_, bit) => ((colors[row] ?? 0) >> bit) & 1
        ).join(""),
        identity: COLOURS.filter(
          (_, bit) => ((identities[row] ?? 0) >> bit) & 1
        ).join(""),
        type: types[row] ?? "",
        rarities: rarities[row] ?? "",
        twoSided: sides[row] === 2,
        ...(id === undefined ? {} : { id })
      };
    },
    standing: (row, format) =>
      formats.includes(format)
        ? (legal[row]?.charAt(formats.indexOf(format)) ?? "n")
        : "n"
  };
};
