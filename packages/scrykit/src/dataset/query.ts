// Reads a search as a person writes it, in the part of Scryfall's syntax (https://scryfall.com/docs/syntax) that the search file can answer: words of a card's name, and `key:value` terms for its type, text, colours, colour identity, mana cost and value, power, toughness and loyalty, keyword abilities, the mana it makes, rarity, legality, the games and sets it is printed in, the year of its first printing, and a few of the things `is:` asks, joined by `or`, grouped in parentheses and turned round with `-`; and `order:` and `direction:`, which say how what is found is sorted. What it cannot read it says, term by term, and leaves out, so that the rest of the search still answers and the person is told what was not searched for. `describeQuery` says a search back in words, as Scryfall does over its results, so that a person sees how it was read. Pure, and needing nothing of the search file but its formats.

import { slips, tolerance } from "./names.ts";

/** How a term compares: `:` is the keyword's own way (`c:rg` is at least red and green, `id:rg` at most), and the rest are as written. */
export type Operator = ":" | "=" | "!=" | "<" | "<=" | ">" | ">=";

/** A search, read: what a card has to be for the search to find it. */
export type Query =
  | { kind: "and"; of: Query[] }
  | { kind: "or"; of: Query[] }
  | { kind: "not"; of: Query }
  /** Every card: an empty search, and what a term that could not be read is left as. */
  | { kind: "all" }
  /** The name has these letters, as `normalizeName` writes a name; `exact`, it is them. */
  | { kind: "name"; text: string; exact: boolean }
  /** The type line has these letters; `whole`, it has them as whole words of it, which is what `=` asks where `:` asks for the letters: `t:orc` is every sorcery too. */
  | { kind: "type"; text: string; whole?: true }
  /** What the card says has this, in lower case, `~` standing for the card's own name. */
  | { kind: "text"; text: string }
  /** Colours as bits (`COLOURS`). `many` asks for more than one colour, whichever they are. */
  | { kind: "colors"; operator: Operator; bits: number }
  | { kind: "identity"; operator: Operator; bits: number }
  | { kind: "many"; of: "colors" | "identity" }
  /** How many colours, whichever they are. */
  | {
      kind: "count";
      of: "colors" | "identity";
      operator: Operator;
      value: number;
    }
  | { kind: "mv"; operator: Operator; value: number }
  /** A mana value that is even, or odd. */
  | { kind: "parity"; odd: boolean }
  /** A rarity by its place in `RARITIES`. */
  | { kind: "rarity"; operator: Operator; value: number }
  /** A format by Scryfall's key for it, and the letters of the standings wanted (`l` legal, `r` restricted, `b` banned). */
  | { kind: "legal"; format: string; standings: string }
  /** A number one of the card's faces has, against a number or against another of them (`pow>tou`). */
  | { kind: "stat"; of: Stat; operator: Operator; value: number | Stat }
  /** A keyword ability by Scryfall's name for it, in lower case: `flying`, `first strike`. */
  | { kind: "keyword"; text: string }
  /** The mana it can make, as bits (`MANA`). */
  | { kind: "produces"; operator: Operator; bits: number }
  /** A game one of its printings is in, by its place in `GAMES`. */
  | { kind: "game"; game: number }
  /** A set one of its printings is in, by Scryfall's code for it in lower case. */
  | { kind: "set"; code: string }
  /** The year of its first printing. */
  | { kind: "year"; operator: Operator; value: number }
  /** Its mana cost against one written (`costOf`). */
  | { kind: "cost"; operator: Operator; cost: Cost }
  | { kind: "is"; what: Is };

/** How what is found is ordered. `rank`: the cards Commander decks play most first, where the `rank` part is read, and the card whose name the search spells first of all. `name`: by name. `mv`: by mana value, least first. `color`: white, blue, black, red and green, then cards of several colours, then of none. `released`: by the year of a card's first printing, the newest first; `power` and `toughness`: by the highest any of its faces has, the highest first. Those three read the `more` part, put the most played first among cards alike, and put a card with no year or no such number last whichever way they are turned. */
export type Sort =
  | "rank"
  | "name"
  | "mv"
  | "color"
  | "released"
  | "power"
  | "toughness";

/** The orders that begin with the most, and not the least, unless a direction is asked for. */
export const FALLING: readonly Sort[] = ["released", "power", "toughness"];

export interface Parsed {
  query: Query;
  /** What could not be searched for, each said so that a person can put it right. */
  problems: string[];
  /** Whether one of those is a term this search has no word for (a keyword it does not read, a regular expression), and not a slip in a word of its own: Scryfall's syntax is wider than a file of cards can answer, and Scryfall's own search may read it. */
  foreign?: boolean;
  /** The order the search asks for itself (`order:name`), which is the one it is answered in. */
  sort?: Sort;
  /** Whether it asks for that order turned round (`direction:desc`). */
  descending?: boolean;
  /** Whether it asks for the cards no deck holds too (`include:extras`), which a search otherwise leaves out. */
  extras?: boolean;
}

/** The numbers a face may have. */
export type Stat = "power" | "toughness" | "loyalty";

/** A mana cost: its generic mana as one number, and every other symbol without its braces, in upper case and in order (`W`, `G/U`, `X`). */
export interface Cost {
  generic: number;
  symbols: string[];
}

/** The games a printing may be in, by Scryfall's keys for them. */
export const GAMES: readonly string[] = ["paper", "arena", "mtgo"];

/** What `is:` may ask here. */
export const IS = [
  "permanent",
  "spell",
  "historic",
  "commander",
  "hybrid",
  "phyrexian",
  "vanilla",
  "split",
  "flip",
  "transform",
  "meld",
  "leveler",
  "dfc",
  "mdfc",
  "adventure",
  "reserved",
  "gamechanger",
  "companion",
  "party",
  "bear",
  "frenchvanilla",
  "modal",
  "partner",
  "dual",
  "fetchland",
  "shockland",
  "checkland",
  "fastland",
  "slowland",
  "painland",
  "filterland",
  "bounceland",
  "creatureland",
  "scryland",
  "gainland",
  "canopyland",
  "shadowland",
  "tangoland",
  "bikeland",
  "tricycleland",
  "triland",
  "surveilland",
  "bondland",
  "storageland"
] as const;
export type Is = (typeof IS)[number];

const isIs = (text: string): text is Is => IS.some((one) => one === text);

/** The other names a cycle of lands goes by, each as the one `IS` has. */
const IS_ALSO: Readonly<Record<string, Is>> = {
  cycleland: "bikeland",
  bicycleland: "bikeland",
  karoo: "bounceland",
  canland: "canopyland",
  manland: "creatureland",
  battleland: "tangoland",
  triome: "tricycleland",
  trikeland: "tricycleland"
};

/** The words of `known` that `word` is a slip or two from, as a name is from a card's, the nearest first. */
const nearTo = (word: string, known: readonly string[]): string[] => {
  const most = tolerance(word.length);
  // Three rows longer than the longest of them, which is what the measure writes in.
  const longest = known.reduce(
    (length, one) => Math.max(length, one.length),
    0
  );
  const rows = [0, 1, 2].map(() => new Int32Array(longest + 2));
  return (
    known
      // A word longer or shorter by more than that is further than that, and is not measured: only that much either side is.
      .filter((one) => Math.abs(one.length - word.length) <= most)
      .map((one) => ({ one, far: slips(word, one, most, rows) }))
      .filter(({ far }) => far <= most)
      .toSorted((a, b) => a.far - b.far)
      .map(({ one }) => one)
  );
};

/** What a value that is none of `known` points at, as the end of a sentence about it: half typed, the ones it begins, however many; misspelt, the ones it is near. Nothing where it is neither. */
const pointsAt = (
  value: string,
  known: readonly string[]
): string | undefined => {
  const begun = known.filter((one) => one.startsWith(value));
  if (begun.length > 0) {
    return `is how these begin: ${begun.join(", ")}`;
  }
  const near = nearTo(value, known);
  return near.length > 0 ? `is near to: ${near.join(", ")}` : undefined;
};

/** The colours, each a bit, in the order Magic writes them. */
export const COLOURS: readonly string[] = ["W", "U", "B", "R", "G"];

/** The kinds of mana a card may make, each a bit: the colours, and colourless. */
export const MANA: readonly string[] = [...COLOURS, "C"];

/** The rarities, least first, by the letter the search file writes each as. */
export const RARITIES: readonly string[] = ["c", "u", "r", "s", "m", "b"];

/** A table looked up by what a person typed, which has to find only what was put in it: a plain object answers `constructor` and `toString` with functions of its own, and a search that read one as a keyword or a colour broke. */
const table = <Value>(entries: Record<string, Value>): Record<string, Value> =>
  Object.assign<Record<string, Value>, Record<string, Value>>(
    Object.create(null),
    entries
  );

const rarityNames: Record<string, string> = table({
  common: "c",
  uncommon: "u",
  rare: "r",
  special: "s",
  mythic: "m",
  bonus: "b"
});

const colourNames: Record<string, string> = table({
  white: "w",
  blue: "u",
  black: "b",
  red: "r",
  green: "g"
});

/** Colours by the names players call them together, which is how a deck's colours are said: the guilds of two, the shards and wedges of three, the colleges, and four by the name of what they are without. Read after a keyword, as the colours' own names are. */
const together: Record<string, string | undefined> = table({
  azorius: "wu",
  dimir: "ub",
  rakdos: "br",
  gruul: "rg",
  selesnya: "gw",
  orzhov: "wb",
  izzet: "ur",
  golgari: "bg",
  boros: "rw",
  simic: "gu",
  bant: "gwu",
  esper: "wub",
  grixis: "ubr",
  jund: "brg",
  naya: "rgw",
  abzan: "wbg",
  jeskai: "urw",
  sultai: "bgu",
  mardu: "rwb",
  temur: "gur",
  silverquill: "wb",
  prismari: "ur",
  witherbloom: "bg",
  lorehold: "rw",
  quandrix: "gu",
  chaos: "ubrg",
  aggression: "brgw",
  altruism: "rgwu",
  growth: "gwub",
  artifice: "wubr"
});

/** What a term can ask about. */
type Keyword =
  | "name"
  | "type"
  | "text"
  | "colors"
  | "identity"
  | "mv"
  | "rarity"
  | "legal"
  | "banned"
  | "restricted"
  | Stat
  | "keyword"
  | "produces"
  | "game"
  | "in"
  | "set"
  | "year"
  | "cost"
  | "is"
  | "not";

/** The letters of the standings each way of asking about a format wants: a card restricted in a format is legal there. */
const standings = { legal: "lr", banned: "b", restricted: "r" };

/** A keyword as it may be written, by the one it is read as. */
const keywords: Record<string, Keyword | undefined> = table({
  name: "name",
  n: "name",
  t: "type",
  type: "type",
  o: "text",
  oracle: "text",
  c: "colors",
  color: "colors",
  colour: "colors",
  id: "identity",
  ci: "identity",
  identity: "identity",
  commander: "identity",
  mv: "mv",
  cmc: "mv",
  manavalue: "mv",
  r: "rarity",
  rarity: "rarity",
  f: "legal",
  format: "legal",
  legal: "legal",
  banned: "banned",
  restricted: "restricted",
  pow: "power",
  power: "power",
  tou: "toughness",
  toughness: "toughness",
  loy: "loyalty",
  loyalty: "loyalty",
  kw: "keyword",
  keyword: "keyword",
  produces: "produces",
  game: "game",
  in: "in",
  s: "set",
  e: "set",
  set: "set",
  edition: "set",
  year: "year",
  m: "cost",
  mana: "cost",
  is: "is",
  not: "not"
});

const stats: Record<string, Stat | undefined> = table({
  pow: "power",
  power: "power",
  tou: "toughness",
  toughness: "toughness",
  loy: "loyalty",
  loyalty: "loyalty"
});

/** The orders a search may ask for, by Scryfall's words for them. */
const orders: Record<string, Sort | undefined> = table({
  edhrec: "rank",
  name: "name",
  cmc: "mv",
  mv: "mv",
  color: "color",
  colour: "color",
  released: "released",
  power: "power",
  pow: "power",
  toughness: "toughness",
  tou: "toughness"
});

const operators = new Set<string>([":", "=", "!=", "<", "<=", ">", ">="]);

const isOperator = (text: string): text is Operator => operators.has(text);

/** The colours a value names, as bits: letters (`rg`), a colour's name, or `c` or `colorless` for none. Nothing for a value that is neither. */
const bitsOf = (value: string): number | undefined => {
  if (value === "c" || value === "colorless" || value === "colourless") {
    return 0;
  }
  let bits = 0;
  for (const letter of colourNames[value] ?? together[value] ?? value) {
    const at = COLOURS.indexOf(letter.toUpperCase());
    if (at === -1) {
      return undefined;
    }
    bits |= 1 << at;
  }
  return bits;
};

/** The mana a value names, as bits of `MANA`: as `bitsOf` reads colours, but colourless is a kind of its own (`produces:c`), which may be asked for with the colours (`produces:wc`). */
const manaBits = (value: string): number | undefined => {
  if (value === "colorless" || value === "colourless") {
    return 1 << MANA.indexOf("C");
  }
  let bits = 0;
  for (const letter of colourNames[value] ?? together[value] ?? value) {
    const at = MANA.indexOf(letter.toUpperCase());
    if (at === -1) {
      return undefined;
    }
    bits |= 1 << at;
  }
  return bits;
};

const SYMBOL = /\{(?<braced>[^}]+)\}|(?<digits>\d+)|(?<letter>[a-z])/giu;

/** A mana cost as it is written, by Scryfall (`{1}{U/R}{U/R}`, and `{1}{R} // {1}{U}` for a card of two halves, whose symbols are taken together) or by a person in a search (`2ww`, `{g/u}`): a symbol that is two takes its braces, and anything else is passed over. */
export const costOf = (written: string): Cost => {
  let generic = 0;
  const symbols: string[] = [];
  for (const { groups } of written.matchAll(SYMBOL)) {
    const symbol = (
      groups?.["braced"] ??
      groups?.["digits"] ??
      groups?.["letter"] ??
      ""
    ).toUpperCase();
    if (/^\d+$/u.test(symbol)) {
      generic += Number(symbol);
    } else {
      symbols.push(symbol);
    }
  }
  return { generic, symbols: symbols.toSorted() };
};

/** How colours are compared when a term says only `:`. A colour is asked for as "at least these", and an identity as "no more than these", which is what a commander allows; no colours at all is only ever asked for as itself. The mana a card makes is asked for as a colour is. */
export const setOperator = (
  kind: "colors" | "identity" | "produces",
  operator: Operator,
  bits: number
): Exclude<Operator, ":"> => {
  if (operator !== ":") {
    return operator;
  }
  return kind === "produces" || (kind === "colors" && bits !== 0) ? ">=" : "<=";
};

interface Token {
  kind: "open" | "close" | "or" | "term";
  negated: boolean;
  /** A term's keyword, operator and value; a bare word has only its value. */
  key?: string;
  operator?: Operator;
  value: string;
  exact: boolean;
  /** The term as it was written, to say back. */
  written: string;
  /** Whether its value was written as a regular expression, between slashes after a keyword. */
  pattern?: boolean;
}

// A term: `-` to turn it round, `!` for a whole name, a keyword with how it compares, and a value, in quotation marks where it has spaces. A group may be turned round too. A value between slashes straight after a keyword is a regular expression, read whole, spaces and brackets and all, so that it can be said to be one and is not searched for in pieces: one that starts at its first slash and ends at a slash with nothing after it but the letters that say how it is read, so that a slash typed and not yet closed does not take the terms after it with it, as far as the slash of a hybrid cost.
const term =
  /\s*(?<not>-)?(?<open>\()|\s*(?<close>\))|\s*(?<negated>-)?(?<exact>!)?(?:(?<key>[a-z]+)(?<operator>!=|<=|>=|[:=<>]))?(?:"(?<quoted>[^"]*)"?|(?<=[:=<>])\/(?!\s)(?<pattern>(?:\\.|[^/\\])+)\/[a-z]*(?=[\s)]|$)|(?<bare>[^\s()"]+))/giuy;

/** How many characters of a search are read. */
const LONGEST = 1000;

const UNFINISHED = /^(?<key>[a-z]+)(?<operator>!=|<=|>=|[:=<>])$/iu;

const tokens = (text: string): Token[] => {
  const found: Token[] = [];
  term.lastIndex = 0;
  for (;;) {
    const at = term.lastIndex;
    const match = term.exec(text);
    if (match === null) {
      break;
    }
    const {
      not,
      open,
      close,
      negated,
      exact,
      key,
      operator,
      quoted,
      pattern,
      bare
    } = match.groups ?? {};
    const written = text.slice(at, term.lastIndex).trim();
    const plain = { negated: false, value: "", exact: false, written };
    if (open !== undefined) {
      found.push({ ...plain, kind: "open", negated: not !== undefined });
    } else if (close !== undefined) {
      found.push({ ...plain, kind: "close" });
    } else if (
      bare?.toLowerCase() === "or" &&
      key === undefined &&
      negated === undefined &&
      exact === undefined
    ) {
      found.push({ ...plain, kind: "or" });
    } else {
      // A keyword with nothing after it yet, as one being typed is, is read by the pattern as a word: it is a keyword with no value, to say so of.
      const unfinished =
        key === undefined ? UNFINISHED.exec(bare ?? "")?.groups : undefined;
      const keyed = unfinished?.["key"] ?? key;
      const compared = unfinished?.["operator"] ?? operator;
      found.push({
        kind: "term",
        negated: negated !== undefined,
        exact: exact !== undefined,
        value: unfinished ? "" : (quoted ?? pattern ?? bare ?? ""),
        written,
        ...(pattern === undefined ? {} : { pattern: true }),
        ...(keyed !== undefined &&
        compared !== undefined &&
        isOperator(compared)
          ? { key: keyed.toLowerCase(), operator: compared }
          : {})
      });
    }
  }
  return found;
};

/** Why a term cannot be searched for, where this search has no word for it at all. */
interface Foreign {
  foreign: string;
}

/** One term, read: what it asks, or why it cannot be searched for. */
const read = (
  {
    key,
    operator = ":",
    value: written,
    exact,
    pattern,
    written: whole
  }: Token,
  formats: readonly string[],
  normalize: (name: string) => string
): Query | string | Foreign => {
  const value = written.toLowerCase();
  if (pattern) {
    // Searched for as words it would find nothing, which reads as there being no such card.
    return {
      foreign: `\`${whole}\` is a regular expression, which this search does not read: write the words it should find.`
    };
  }
  if (key === undefined) {
    return { kind: "name", text: normalize(written), exact };
  }
  const keyword = keywords[key];
  if (keyword === undefined) {
    return {
      foreign: `\`${key}${operator}\` is not something this search reads.`
    };
  }
  if (value === "") {
    return `\`${key}${operator}\` has nothing after it.`;
  }
  if (keyword === "name") {
    return { kind: "name", text: normalize(written), exact };
  }
  if (keyword === "type" && operator === "=") {
    return { kind: "type", text: value, whole: true };
  }
  if (keyword === "type" || keyword === "text") {
    return { kind: keyword, text: value };
  }
  if (keyword === "colors" || keyword === "identity") {
    if (value === "m" || value === "multicolor" || value === "multicolour") {
      return { kind: "many", of: keyword };
    }
    if (/^\d+$/u.test(value)) {
      // More than there are is a slip, and finds nothing: said, where no cards would look like an answer.
      return Number(value) > COLOURS.length
        ? `\`${key}${operator}${written}\` asks for more colours than there are: a card has at most five colours.`
        : { kind: "count", of: keyword, operator, value: Number(value) };
    }
    const bits = bitsOf(value);
    return bits === undefined
      ? `\`${written}\` is not a colour: write colours by their letters (w, u, b, r, g), as in \`${key}:rg\`, or \`c\` for colourless.`
      : { kind: keyword, operator, bits };
  }
  if (keyword === "mv") {
    if (value === "even" || value === "odd") {
      // Not even is odd; more or less than either is nothing a number is.
      return operator === ":" || operator === "=" || operator === "!="
        ? { kind: "parity", odd: (value === "odd") === (operator !== "!=") }
        : `\`${key}${operator}${written}\` asks for more or less than even or odd, which a mana value only is or is not: write \`${key}:${value}\`.`;
    }
    const number = Number(value);
    return Number.isFinite(number)
      ? { kind: "mv", operator, value: number }
      : `\`${written}\` is not a number, which a mana value is compared with, nor \`even\` or \`odd\`.`;
  }
  if (keyword === "rarity") {
    const at = RARITIES.indexOf(rarityNames[value] ?? value);
    return at === -1
      ? `\`${written}\` is not a rarity: common, uncommon, rare or mythic.`
      : { kind: "rarity", operator, value: at };
  }
  if (keyword === "power" || keyword === "toughness" || keyword === "loyalty") {
    const other = stats[value];
    const number = Number(value);
    return other === undefined && !Number.isFinite(number)
      ? `\`${written}\` is not a number, which ${keyword} is compared with, nor another of power, toughness and loyalty, as in \`pow>tou\`.`
      : { kind: "stat", of: keyword, operator, value: other ?? number };
  }
  if (keyword === "keyword") {
    return { kind: "keyword", text: value };
  }
  if (keyword === "produces") {
    const bits = manaBits(value);
    return bits === undefined
      ? `\`${written}\` is not mana: write it by its letters (w, u, b, r, g, and c for colourless), as in \`${key}:rg\`.`
      : { kind: "produces", operator, bits };
  }
  if (keyword === "game" || keyword === "in") {
    const game = GAMES.indexOf(value);
    if (game !== -1) {
      return { kind: "game", game };
    }
    if (keyword === "game") {
      return `\`${written}\` is not a game: ${GAMES.join(", ")}.`;
    }
    // `in:` asks where a card has been printed, whichever of these the value is.
    if (rarityNames[value] !== undefined) {
      return {
        kind: "rarity",
        operator: "=",
        value: RARITIES.indexOf(rarityNames[value])
      };
    }
  }
  if (keyword === "set" || keyword === "in") {
    return /^[a-z0-9]{2,6}$/u.test(value)
      ? { kind: "set", code: value }
      : `\`${written}\` is not a set's code, which is a few letters and digits, as in \`${key}:dmu\`.`;
  }
  if (keyword === "year") {
    return /^\d{4}$/u.test(value)
      ? { kind: "year", operator, value: Number(value) }
      : `\`${written}\` is not a year.`;
  }
  if (keyword === "cost") {
    const cost = costOf(value);
    return cost.generic === 0 && cost.symbols.length === 0
      ? `\`${written}\` is not a mana cost: write its symbols, as in \`${key}:2ww\` or \`${key}:{g/u}\`.`
      : { kind: "cost", operator, cost };
  }
  if (keyword === "is" || keyword === "not") {
    const what = IS_ALSO[value] ?? value;
    if (!isIs(what)) {
      // Named by what it points at and never by everything there is: the list is over forty long, which is a wall of words to whoever is on the way to one of them, and no help to whoever asked for something Scryfall reads and this does not (`is:foil`).
      const points = pointsAt(value, [...IS, ...Object.keys(IS_ALSO)]);
      return points === undefined
        ? {
            foreign: `\`${key}:${written}\` is not something this search reads.`
          }
        : `\`${key}:${written}\` is not something this search reads, but ${points}.`;
    }
    const is: Query = { kind: "is", what };
    return keyword === "is" ? is : { kind: "not", of: is };
  }
  if (formats.includes(value)) {
    return { kind: "legal", format: value, standings: standings[keyword] };
  }
  // By what it points at, as above, and by all of them only where it points at none: the formats are over twenty, said again at every letter typed on the way to one.
  const points = pointsAt(value, formats);
  return points === undefined
    ? `\`${written}\` is not a format: ${formats.join(", ")}.`
    : `\`${written}\` is not a format, but ${points}.`;
};

/** What `order:`, `direction:` and `include:` ask, which is how a search is shown and nothing a card is: the order, which way it runs, or that the cards no deck holds are wanted too; or why it could not be read; nothing for any other term. */
const shown = ({
  key,
  operator = ":",
  value: written
}: Token):
  | { sort: Sort }
  | { descending: boolean }
  | { extras: boolean }
  | Foreign
  | string
  | undefined => {
  const value = written.toLowerCase();
  if (key !== "include" && key !== "order" && key !== "direction") {
    return undefined;
  }
  // On its way to being written, which every one of them is once.
  if (value === "") {
    return `\`${key}${operator}\` has nothing after it.`;
  }
  if (key === "include") {
    return value === "extras"
      ? { extras: true }
      : `\`include:${written}\` is not something this search reads: extras.`;
  }
  if (key === "order") {
    const sort = orders[value];
    if (sort !== undefined) {
      return { sort };
    }
    // Half typed, it is named by what it could be, as a kind of card is.
    const begun = Object.keys(orders).filter((one) => one.startsWith(value));
    return begun.length > 0
      ? `\`order${operator}${written}\` is not an order this search has, but is how these begin: ${begun.join(", ")}.`
      : {
          // None of these and the beginning of none: an order of Scryfall's (by price, by artist), most likely.
          foreign: `\`${written}\` is not an order this search has: ${Object.keys(orders).join(", ")}.`
        };
  }
  return value === "asc" || value === "desc"
    ? { descending: value === "desc" }
    : `\`${written}\` is not a direction: asc or desc.`;
};

/**
 * Reads a search.
 * @param formats Scryfall's keys for the formats the search file has legalities for.
 * @param normalize how a name is written to be compared (`normalizeName`).
 */
export const parseQuery = (
  text: string,
  formats: readonly string[],
  normalize: (name: string) => string
): Parsed => {
  const problems: string[] = [];
  // What is said of the search as a whole, beside what it asks of a card.
  const display: {
    sort?: Sort;
    descending?: boolean;
    extras?: boolean;
    foreign?: boolean;
  } = {};
  // As far as Scryfall takes a search, which is further than a person types one: what is pasted by mistake may be thousands of brackets deep.
  const list = tokens(text.slice(0, LONGEST));
  if (text.length > LONGEST) {
    problems.push(
      `The search is longer than ${new Intl.NumberFormat("en").format(LONGEST)} characters, and was read no further than that.`
    );
  }
  let at = 0;

  /** `of` as one query: nothing when it is empty, the one it holds, or all of them joined. */
  const joined = (kind: "and" | "or", of: Query[]): Query | undefined => {
    const [only] = of;
    return of.length > 1 ? { kind, of } : only;
  };

  // Terms side by side must all be so, which binds tighter than `or`.
  const both = (): Query | undefined => {
    const of: Query[] = [];
    for (;;) {
      const token = list[at];
      if (
        token === undefined ||
        token.kind === "close" ||
        token.kind === "or"
      ) {
        break;
      }
      at += 1;
      const how = shown(token);
      if (token.kind === "open") {
        // oxlint-disable-next-line no-use-before-define -- the two read each other: a group holds alternatives, each of which is terms side by side.
        const group = either();
        if (group !== undefined) {
          of.push(token.negated ? { kind: "not", of: group } : group);
        }
        if (list[at]?.kind === "close") {
          at += 1;
        }
      } else if (typeof how === "string") {
        problems.push(how);
      } else if (how !== undefined && "foreign" in how) {
        problems.push(how.foreign);
        display.foreign = true;
      } else if (how) {
        Object.assign(display, how);
      } else {
        const asked = read(token, formats, normalize);
        if (typeof asked === "string") {
          problems.push(asked);
        } else if ("foreign" in asked) {
          problems.push(asked.foreign);
          display.foreign = true;
        } else if (asked.kind !== "name" || asked.text !== "") {
          of.push(token.negated ? { kind: "not", of: asked } : asked);
        }
      }
    }
    return joined("and", of);
  };

  // An alternative with nothing in it, as a term that could not be read leaves, is no alternative: it would find every card.
  const either = (): Query | undefined => {
    const of: Query[] = [];
    for (;;) {
      const one = both();
      if (one !== undefined) {
        of.push(one);
      }
      if (list[at]?.kind !== "or") {
        break;
      }
      at += 1;
    }
    return joined("or", of);
  };

  const parts: Query[] = [];
  // A `)` with nothing open before it is passed over, and the rest read on.
  for (;;) {
    const part = either();
    if (part !== undefined) {
      parts.push(part);
    }
    if (at >= list.length) {
      break;
    }
    at += 1;
  }
  return {
    query: joined("and", parts) ?? { kind: "all" },
    problems,
    ...display
  };
};

const colourWords = ["white", "blue", "black", "red", "green", "colourless"];

const rarityWords = [
  "common",
  "uncommon",
  "rare",
  "special",
  "mythic",
  "bonus"
];

const gameWords = ["in paper", "on Arena", "on Magic Online"];

const statWords: Record<Stat, string> = {
  power: "power",
  toughness: "toughness",
  loyalty: "loyalty"
};

/** Each thing `is:` asks, as a card is said to be it and not to be it. */
const isWords: Record<Is, [string, string]> = {
  permanent: ["it is a permanent", "it is not a permanent"],
  spell: ["it is a spell", "it is not a spell"],
  historic: ["it is historic", "it is not historic"],
  commander: ["it can be a commander", "it cannot be a commander"],
  hybrid: ["its cost has hybrid mana", "its cost has no hybrid mana"],
  phyrexian: ["its cost has Phyrexian mana", "its cost has no Phyrexian mana"],
  vanilla: [
    "it is a creature with no text",
    "it is not a creature with no text"
  ],
  split: ["it is a split card", "it is not a split card"],
  flip: ["it is a flip card", "it is not a flip card"],
  transform: ["it transforms", "it does not transform"],
  meld: ["it melds", "it does not meld"],
  leveler: ["it levels up", "it does not level up"],
  dfc: ["it has two faces", "it does not have two faces"],
  mdfc: [
    "it is a modal card of two faces",
    "it is not a modal card of two faces"
  ],
  adventure: ["it has an adventure", "it has no adventure"],
  reserved: ["it is on the Reserved List", "it is not on the Reserved List"],
  gamechanger: ["it is a game changer", "it is not a game changer"],
  companion: ["it can be a companion", "it cannot be a companion"],
  party: [
    "it is a creature a party is made of",
    "it is not a creature a party is made of"
  ],
  bear: [
    "it is a 2/2 creature for two mana",
    "it is not a 2/2 creature for two mana"
  ],
  frenchvanilla: [
    "it is a creature with keyword abilities and nothing else",
    "it is not a creature with keyword abilities and nothing else"
  ],
  modal: ["it has modes to choose from", "it has no modes to choose from"],
  partner: [
    "it can be one of two commanders",
    "it cannot be one of two commanders"
  ],
  dual: ["it is an original dual land", "it is not an original dual land"],
  fetchland: ["it is a fetch land", "it is not a fetch land"],
  shockland: ["it is a shock land", "it is not a shock land"],
  checkland: ["it is a check land", "it is not a check land"],
  fastland: ["it is a fast land", "it is not a fast land"],
  slowland: ["it is a slow land", "it is not a slow land"],
  painland: ["it is a pain land", "it is not a pain land"],
  filterland: ["it is a filter land", "it is not a filter land"],
  bounceland: ["it is a bounce land", "it is not a bounce land"],
  creatureland: [
    "it is a land that becomes a creature",
    "it is not a land that becomes a creature"
  ],
  scryland: ["it is a scry land", "it is not a scry land"],
  gainland: ["it is a gain land", "it is not a gain land"],
  canopyland: ["it is a canopy land", "it is not a canopy land"],
  shadowland: ["it is a shadow land", "it is not a shadow land"],
  tangoland: ["it is a battle land", "it is not a battle land"],
  bikeland: [
    "it is a land of two types with cycling",
    "it is not a land of two types with cycling"
  ],
  tricycleland: [
    "it is a land of three types with cycling",
    "it is not a land of three types with cycling"
  ],
  triland: ["it is a tri-land", "it is not a tri-land"],
  surveilland: ["it is a surveil land", "it is not a surveil land"],
  bondland: ["it is a bond land", "it is not a bond land"],
  storageland: ["it is a storage land", "it is not a storage land"]
};

const listed = (words: string[]): string =>
  words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;

const named = (bits: number): string =>
  listed(colourWords.filter((_, bit) => (bits >> bit) & 1));

/** A number against another, as it is said, and as it is said not to be so: `at most 3` not so is `more than 3`. */
const numbered = (operator: Operator, value: string, not: boolean): string => {
  const [so, otherwise] = (
    {
      ":": ["is", "is not"],
      "=": ["is", "is not"],
      "!=": ["is not", "is"],
      "<": ["is less than", "is at least"],
      "<=": ["is at most", "is more than"],
      ">": ["is more than", "is at most"],
      ">=": ["is at least", "is less than"]
    } as const
  )[operator];
  return `${not ? otherwise : so} ${value}`;
};

/** Some of a set against those asked for, as it is said: `plural` for a subject that is several (the colours), and not for one that is one (the colour identity). Nothing for what has no plain words of its own, which is "fewer than" and "more than" said not to be so. */
const among = (
  operator: Exclude<Operator, ":">,
  plural: boolean,
  not: boolean
): string | undefined => {
  if (operator === ">=") {
    return plural
      ? not
        ? "do not include"
        : "include"
      : not
        ? "does not include"
        : "includes";
  }
  const be = plural ? "are" : "is";
  if (operator === "=" || operator === "!=") {
    return `${be}${not === (operator === "=") ? " not" : ""} exactly`;
  }
  if (operator === "<=") {
    return `${be}${not ? " not" : ""} within`;
  }
  if (not) {
    return undefined;
  }
  return operator === "<"
    ? `${be} within, and fewer than,`
    : `${plural ? "include" : "includes"}, and ${be} more than,`;
};

const costWords = ({ generic, symbols }: Cost): string =>
  [...(generic > 0 ? [String(generic)] : []), ...symbols]
    .map((symbol) => `{${symbol}}`)
    .join("");

// Scryfall's keys for the formats whose names are more than the key with a capital.
const formatNames: Record<string, string> = table({
  standardbrawl: "Standard Brawl",
  competitivebrawl: "Competitive Brawl",
  paupercommander: "Pauper Commander",
  duel: "Duel Commander",
  oldschool: "Old School",
  predh: "PreDH",
  penny: "Penny Dreadful",
  future: "Future Standard"
});

/** A format's name, by Scryfall's key for it: `paupercommander` is Pauper Commander. A key not known here is itself with a capital, which is the name of most. */
export const formatName = (key: string): string =>
  formatNames[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

/** One term said in words, or nothing where it has none. */
const said = (query: Query, not: boolean): string | undefined => {
  const no = not ? " not" : "";
  if (query.kind === "name") {
    return query.exact
      ? `the name is${no} “${query.text}”`
      : `the name ${not ? "does not include" : "includes"} “${query.text}”`;
  }
  if (query.kind === "type" && query.whole) {
    return `the type ${not ? "does not have" : "has"} the word${query.text.includes(" ") ? "s" : ""} “${query.text}”`;
  }
  if (query.kind === "type" || query.kind === "text") {
    return `the ${query.kind} ${not ? "does not include" : "includes"} “${query.text}”`;
  }
  if (
    query.kind === "colors" ||
    query.kind === "identity" ||
    query.kind === "produces"
  ) {
    const subject =
      query.kind === "colors"
        ? "the colours"
        : query.kind === "identity"
          ? "the colour identity"
          : "the mana it makes";
    if (query.bits === 0 && query.kind !== "produces") {
      return query.kind === "colors"
        ? `it is${no} colourless`
        : `the colour identity is${no} colourless`;
    }
    const how = among(
      setOperator(query.kind, query.operator, query.bits),
      query.kind === "colors",
      not
    );
    return how === undefined
      ? undefined
      : `${subject} ${how} ${named(query.bits)}`;
  }
  if (query.kind === "many") {
    const subject = query.of === "colors" ? "it" : "the colour identity";
    return `${subject} has ${not ? "one colour or none" : "more than one colour"}`;
  }
  if (query.kind === "count") {
    const subject = query.of === "colors" ? "it" : "the colour identity";
    const many = `${query.value} ${query.value === 1 ? "colour" : "colours"}`;
    const [so, otherwise] = (
      {
        ":": [`has ${many}`, `does not have ${many}`],
        "=": [`has ${many}`, `does not have ${many}`],
        "!=": [`does not have ${many}`, `has ${many}`],
        "<": [`has fewer than ${many}`, `has at least ${many}`],
        "<=": [`has at most ${many}`, `has more than ${many}`],
        ">": [`has more than ${many}`, `has at most ${many}`],
        ">=": [`has at least ${many}`, `has fewer than ${many}`]
      } as const
    )[query.operator];
    return `${subject} ${not ? otherwise : so}`;
  }
  if (query.kind === "mv") {
    return `the mana value ${numbered(query.operator, String(query.value), not)}`;
  }
  if (query.kind === "parity") {
    return `the mana value is${no} ${query.odd ? "odd" : "even"}`;
  }
  if (query.kind === "year") {
    return `the year of its first printing ${numbered(query.operator, String(query.value), not)}`;
  }
  if (query.kind === "stat") {
    const value =
      typeof query.value === "number"
        ? String(query.value)
        : `the ${statWords[query.value]}`;
    return `the ${statWords[query.of]} ${numbered(query.operator, value, not)}`;
  }
  if (query.kind === "rarity") {
    const rarity = rarityWords[query.value] ?? "";
    const which = (
      {
        ":": rarity,
        "=": rarity,
        "!=": `a rarity other than ${rarity}`,
        "<": `a rarity below ${rarity}`,
        "<=": `${rarity} or below`,
        ">": `a rarity above ${rarity}`,
        ">=": `${rarity} or above`
      } as const
    )[query.operator];
    return `it was ${not ? "never" : "once"} printed at ${which}`;
  }
  if (query.kind === "legal") {
    const standing =
      query.standings === "b"
        ? "banned"
        : query.standings === "r"
          ? "restricted"
          : "legal";
    return `it is${no} ${standing} in ${formatName(query.format)}`;
  }
  if (query.kind === "keyword") {
    return `it ${not ? "does not have" : "has"} ${query.text}`;
  }
  if (query.kind === "game") {
    return `it is${no} ${gameWords[query.game] ?? ""}`;
  }
  if (query.kind === "set") {
    return `it was ${not ? "never" : "once"} printed in ${query.code.toUpperCase()}`;
  }
  if (query.kind === "cost") {
    const how = among(
      query.operator === ":" ? ">=" : query.operator,
      false,
      not
    );
    return how === undefined
      ? undefined
      : `the mana cost ${how} ${costWords(query.cost)}`;
  }
  if (query.kind === "is") {
    return isWords[query.what][not ? 1 : 0];
  }
  return undefined;
};

/**
 * A search said back in words, as what a card it finds is: `t:dragon mv<=4` is "the type includes “dragon” and the mana value is at most 4". Nothing for a search that asks nothing.
 */
export const describeQuery = (query: Query, not = false): string => {
  if (query.kind === "all") {
    return "";
  }
  if (query.kind === "not") {
    return describeQuery(query.of, !not);
  }
  if (query.kind === "and" || query.kind === "or") {
    // Each of several said apart, with one that is itself several in parentheses, so that "and" and "or" are never read as one run.
    const parts: string[] = [];
    // The words a name, a type or a text must all include, one after another, are said once with the words after: three words of a card's name are one thing asked, not three.
    let run: { kind: string; words: string[] } | undefined;
    const close = (): void => {
      if (run !== undefined) {
        const [last = "", ...before] = run.words.toReversed();
        parts.push(
          `the ${run.kind} includes ${[before.toReversed().join(", "), last].filter(Boolean).join(" and ")}`
        );
        run = undefined;
      }
    };
    for (const one of query.of) {
      const includes =
        query.kind === "and" &&
        ((one.kind === "name" && !one.exact) ||
          (one.kind === "type" && !one.whole) ||
          one.kind === "text");
      if (includes) {
        if (run?.kind !== one.kind) {
          close();
          run = { kind: one.kind, words: [] };
        }
        run.words.push(`“${one.text}”`);
      } else {
        close();
        const words = describeQuery(one, false);
        parts.push(
          one.kind === "and" || one.kind === "or" ? `(${words})` : words
        );
      }
    }
    close();
    const joined = parts.join(query.kind === "and" ? " and " : " or ");
    return not ? `not (${joined})` : joined;
  }
  return said(query, not) ?? `it is not so that ${said(query, false) ?? ""}`;
};

/** A way a search being typed could go on: the whole search with its last term finished (`text`), that term (`term`), and what the term asks, in words (`says`). */
export interface Completion {
  text: string;
  term: string;
  says: string;
}

/** The words a term may be finished with that the cards themselves give: the formats the file has legalities for, and the words of its cards' type lines, the most used first. */
export interface Vocabulary {
  formats: readonly string[];
  types: readonly string[];
  /** The keyword abilities the cards have, where they are known: a reader of a search file has them once it is given the part they are in. */
  keywords?: readonly string[];
}

/** The colours as a search writes them: each, then none of them, then the names of several together. */
const colourValues = [
  ...Object.keys(colourNames),
  "colorless",
  ...Object.keys(together)
];

/** The formats most decks are built for, which are offered before the rest: the file lists its formats by their letters, and few people are after Alchemy first. */
const played = [
  "commander",
  "standard",
  "modern",
  "pioneer",
  "legacy",
  "pauper",
  "vintage"
];

/** Whether what is typed after a keyword is already a whole value of it, though longer ones begin with it: a colour's letter, or letters together, are those colours (`b` is black, `gr` green and red), and to finish one as a name would be to change the search. */
const isWhole = (keyword: Keyword, begun: string): boolean =>
  ((keyword === "colors" || keyword === "identity" || keyword === "produces") &&
    /^[wubrgc]+$/u.test(begun)) ||
  // The cards of more than one colour, which is not the start of a name colours go by together.
  ((keyword === "colors" || keyword === "identity") && begun === "m");

/** What a keyword's value may be, where that is one of a list: in the order to offer them, each as it is written. */
const valuesOf = (
  keyword: Keyword,
  vocabulary: Vocabulary
): readonly string[] => {
  const { types } = vocabulary;
  const formats = [
    ...played.filter((one) => vocabulary.formats.includes(one)),
    ...vocabulary.formats.filter((one) => !played.includes(one))
  ];
  // The names of each kind, and then the other names players have for some of them.
  const kinds = [...IS, ...Object.keys(IS_ALSO)];
  const lists: Partial<Record<Keyword, readonly string[]>> = {
    type: types,
    legal: formats,
    banned: formats,
    restricted: formats,
    rarity: Object.keys(rarityNames),
    keyword: vocabulary.keywords ?? [],
    game: GAMES,
    in: GAMES,
    is: kinds,
    not: kinds,
    colors: colourValues,
    identity: colourValues,
    produces: colourValues
  };
  return lists[keyword] ?? [];
};

/** The keywords a word typed by itself may have been meant as a value of, in the order they are offered, each by the spelling of it most often written. */
const meant: ReadonlyArray<readonly [string, Keyword]> = [
  ["f", "legal"],
  ["t", "type"],
  ["c", "colors"],
  ["r", "rarity"],
  ["game", "game"],
  ["is", "is"]
];

/** What a term that says how a search is shown may be finished with, in the order to offer them, each with what it asks in words: such a term asks nothing of a card, so there is no question to say it by. A second spelling of one (`cmc`, `colour`) is offered only where the first does not begin as what was typed does. */
const shownValues: Record<
  string,
  ReadonlyArray<readonly [string, string]> | undefined
> = {
  order: [
    ["edhrec", "the most played come first"],
    ["name", "in the order of their names"],
    ["mv", "the least mana value comes first"],
    ["color", "in the order of their colours"],
    ["released", "the newest come first"],
    ["power", "the greatest power comes first"],
    ["toughness", "the greatest toughness comes first"],
    ["cmc", "the least mana value comes first"],
    ["colour", "in the order of their colours"]
  ],
  direction: [
    ["asc", "the least comes first"],
    ["desc", "the most comes first"]
  ],
  include: [["extras", "the cards no deck holds are found too"]]
};

const KEYED = /^(?<key>[a-z]+)(?<operator>!=|<=|>=|[:=<>])(?<value>.*)$/iu;

/** Whether a value that is none of its keyword's list is read as it is written all the same, and so is no slip, however near one of the list it is: a colour by a name or a spelling the list does not offer (`colourless`), a part of a type, which is what a type is found by (`t:zard` is the wizards and the lizards), and what may be a set's code, which is asked of the cards and of no list here (`in:`). */
const isRead = (
  keyword: Keyword,
  value: string,
  values: readonly string[]
): boolean =>
  keyword === "in" ||
  (keyword === "type" && values.some((one) => one.includes(value))) ||
  ((keyword === "colors" || keyword === "identity") &&
    bitsOf(value) !== undefined) ||
  (keyword === "produces" && manaBits(value) !== undefined);

/** The values of a keyword's list that what was written for one is a slip from, the nearest first, where it is none of them and begins none: `t:creatrue` finds nothing, which reads as there being no such cards, and is one slip from `creature`. Not of a colour's letters, which together are each a value, nor of two letters, which are near too much to say. */
const mended = (
  keyword: Keyword,
  begun: string,
  vocabulary: Vocabulary
): string[] => {
  const values = valuesOf(keyword, vocabulary);
  return begun.length < 3 ||
    isWhole(keyword, begun) ||
    isRead(keyword, begun, values) ||
    values.some((one) => one.startsWith(begun))
    ? []
    : nearTo(begun, values);
};

/** The terms that have a keyword and one word after it, each with its sign, in a piece of a search that is outside quotation marks. */
const TERMS = /-?[a-z]+(?:!=|<=|>=|[:=<>])[^\s()"]+/giu;

/**
 * A search with the values of its terms that have a slip in them written as the values they are nearest, by the measure `completeQuery` offers them by: `t:gobiln c:r` is `t:goblin c:r`. The search as it was written where none has. A term anywhere in it, and not only the last; what is in quotation marks is left as it is.
 */
export const mendQuery = (written: string, vocabulary: Vocabulary): string =>
  written
    .split('"')
    // Every other piece is inside quotation marks, the last too where one is still open.
    .map((piece, at) =>
      at % 2 === 1
        ? piece
        : piece.replaceAll(TERMS, (whole) => {
            const sign = whole.startsWith("-") ? "-" : "";
            const {
              key = "",
              operator = "",
              value = ""
            } = KEYED.exec(whole.slice(sign.length))?.groups ?? {};
            const keyword = keywords[key.toLowerCase()];
            const [nearest] =
              keyword === undefined
                ? []
                : mended(keyword, value.toLowerCase(), vocabulary);
            return nearest === undefined
              ? whole
              : `${sign}${key}${operator}${nearest.includes(" ") ? `"${nearest}"` : nearest}`;
          })
    )
    .join('"');

const WORD = /^[a-z]{3,}$/iu;

/**
 * How the last term of a search being typed could be finished, the likeliest first and `most` at the most. A keyword whose value is one of a list is offered the values that begin as its value does (`t:cre` is `t:creature`, `f:` every format, and `order:` every order), and a word of three letters or more that is, or begins, such a value is offered as that term (`modern` is `f:modern`): a person who does not know the syntax types the word, and is shown how the search would ask for it. Nothing is offered for a term already whole, for a search that ends in a space, or inside quotation marks, where the words are a name's or a rule's.
 */
export const completeQuery = (
  written: string,
  vocabulary: Vocabulary,
  most = 5
): Completion[] => {
  // An odd number of quotation marks is one still open.
  if (written.split('"').length % 2 === 0) {
    return [];
  }
  // The last term, from the last space or bracket: looked for from the end, since a pattern anchored there is tried from every place before it.
  let from = written.length;
  while (from > 0 && !/[\s()]/u.test(written[from - 1] ?? "")) {
    from -= 1;
  }
  const last = written.slice(from);
  const sign = last.startsWith("-") ? "-" : "";
  const rest = last.slice(sign.length);
  const before = written.slice(0, written.length - last.length);
  const offered = (finished: string): Completion => ({
    text: `${before}${sign}${finished}`,
    term: `${sign}${finished}`,
    says: describeQuery(
      parseQuery(`${sign}${finished}`, vocabulary.formats, (name) => name).query
    )
  });
  const { key = "", operator = "", value } = KEYED.exec(rest)?.groups ?? {};
  const keyword = keywords[key.toLowerCase()];
  const shows = sign === "" ? shownValues[key.toLowerCase()] : undefined;
  if (shows !== undefined && value !== undefined) {
    const begun = value.toLowerCase();
    return shows
      .filter(
        ([one, says], at) =>
          one.startsWith(begun) &&
          one !== begun &&
          !shows.some(
            ([other, same], earlier) =>
              earlier < at && same === says && other.startsWith(begun)
          )
      )
      .slice(0, most)
      .map(([one, says]) => ({
        text: `${before}${key}${operator}${one}`,
        term: `${key}${operator}${one}`,
        says
      }));
  }
  if (keyword !== undefined && value !== undefined) {
    const begun = value.toLowerCase();
    const begins = isWhole(keyword, begun)
      ? []
      : valuesOf(keyword, vocabulary).filter((one) => one.startsWith(begun));
    return (
      [
        ...begins.filter((one) => one !== begun),
        ...mended(keyword, begun, vocabulary)
      ]
        .slice(0, most)
        // A value of two words is one value only in quotation marks.
        .map((one) =>
          offered(`${key}${operator}${one.includes(" ") ? `"${one}"` : one}`)
        )
    );
  }
  if (!WORD.test(rest)) {
    return [];
  }
  const begun = rest.toLowerCase();
  const terms = meant.flatMap(([short, of]) =>
    valuesOf(of, vocabulary)
      // The names of several colours together are as often words of a card's name (Boros Charm, Rampant Growth), so a word by itself is not taken for one.
      .filter((one) => one.startsWith(begun) && together[one] === undefined)
      .map((one) => ({ as: `${short}:${one}`, whole: one === begun }))
  );
  // The word itself before the words it begins: `red` is the colour before it is a redcap.
  return [
    ...terms.filter(({ whole }) => whole),
    ...terms.filter(({ whole }) => !whole)
  ]
    .slice(0, most)
    .map(({ as }) => offered(as));
};
