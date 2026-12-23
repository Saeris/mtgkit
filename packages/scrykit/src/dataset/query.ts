// Reads a search as a person writes it, in the part of Scryfall's syntax (https://scryfall.com/docs/syntax) that the search file can answer: words of a card's name, and `key:value` terms for its type, colours, colour identity, mana value, rarity, legality and text, joined by `or`, grouped in parentheses and turned round with `-`. What it cannot read it says, term by term, and leaves out, so that the rest of the search still answers and the person is told what was not searched for. Pure, and needing nothing of the search file but its formats.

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
  | { kind: "type"; text: string }
  /** What the card says has this, in lower case, `~` standing for the card's own name. */
  | { kind: "text"; text: string }
  /** Colours as bits (`COLOURS`). `many` asks for more than one colour, whichever they are. */
  | { kind: "colors"; operator: Operator; bits: number }
  | { kind: "identity"; operator: Operator; bits: number }
  | { kind: "many"; of: "colors" | "identity" }
  | { kind: "mv"; operator: Operator; value: number }
  /** A rarity by its place in `RARITIES`. */
  | { kind: "rarity"; operator: Operator; value: number }
  /** A format by Scryfall's key for it, and the letters of the standings wanted (`l` legal, `r` restricted, `b` banned). */
  | { kind: "legal"; format: string; standings: string };

export interface Parsed {
  query: Query;
  /** What could not be searched for, each said so that a person can put it right. */
  problems: string[];
}

/** The colours, each a bit, in the order Magic writes them. */
export const COLOURS: readonly string[] = ["W", "U", "B", "R", "G"];

/** The rarities, least first, by the letter the search file writes each as. */
export const RARITIES: readonly string[] = ["c", "u", "r", "s", "m", "b"];

const rarityNames: Record<string, string> = {
  common: "c",
  uncommon: "u",
  rare: "r",
  special: "s",
  mythic: "m",
  bonus: "b"
};

const colourNames: Record<string, string> = {
  white: "w",
  blue: "u",
  black: "b",
  red: "r",
  green: "g"
};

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
  | "restricted";

/** The letters of the standings each way of asking about a format wants: a card restricted in a format is legal there. */
const standings = { legal: "lr", banned: "b", restricted: "r" };

/** A keyword as it may be written, by the one it is read as. */
const keywords: Record<string, Keyword | undefined> = {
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
  restricted: "restricted"
};

const operators = new Set<string>([":", "=", "!=", "<", "<=", ">", ">="]);

const isOperator = (text: string): text is Operator => operators.has(text);

/** The colours a value names, as bits: letters (`rg`), a colour's name, or `c` or `colorless` for none. Nothing for a value that is neither. */
const bitsOf = (value: string): number | undefined => {
  if (value === "c" || value === "colorless" || value === "colourless") {
    return 0;
  }
  let bits = 0;
  for (const letter of colourNames[value] ?? value) {
    const at = COLOURS.indexOf(letter.toUpperCase());
    if (at === -1) {
      return undefined;
    }
    bits |= 1 << at;
  }
  return bits;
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
}

// A term: `-` to turn it round, `!` for a whole name, a keyword with how it compares, and a value, in quotation marks where it has spaces.
const term =
  /\s*(?<open>\()|\s*(?<close>\))|\s*(?<negated>-)?(?<exact>!)?(?:(?<key>[a-z]+)(?<operator>!=|<=|>=|[:=<>]))?(?:"(?<quoted>[^"]*)"?|(?<bare>[^\s()"]+))/giuy;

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
    const { open, close, negated, exact, key, operator, quoted, bare } =
      match.groups ?? {};
    const written = text.slice(at, term.lastIndex).trim();
    const plain = { negated: false, value: "", exact: false, written };
    if (open !== undefined) {
      found.push({ ...plain, kind: "open" });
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
        value: unfinished ? "" : (quoted ?? bare ?? ""),
        written,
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

/** One term, read: what it asks, or why it cannot be searched for. */
const read = (
  { key, operator = ":", value: written, exact }: Token,
  formats: readonly string[],
  normalize: (name: string) => string
): Query | string => {
  const value = written.toLowerCase();
  if (key === undefined) {
    return { kind: "name", text: normalize(written), exact };
  }
  const keyword = keywords[key];
  if (keyword === undefined) {
    return `\`${key}${operator}\` is not something this search reads.`;
  }
  if (value === "") {
    return `\`${key}${operator}\` has nothing after it.`;
  }
  if (keyword === "name") {
    return { kind: "name", text: normalize(written), exact };
  }
  if (keyword === "type" || keyword === "text") {
    return { kind: keyword, text: value };
  }
  if (keyword === "colors" || keyword === "identity") {
    if (value === "m" || value === "multicolor" || value === "multicolour") {
      return { kind: "many", of: keyword };
    }
    const bits = bitsOf(value);
    return bits === undefined
      ? `\`${written}\` is not a colour: write colours by their letters (w, u, b, r, g), as in \`${key}:rg\`, or \`c\` for colourless.`
      : { kind: keyword, operator, bits };
  }
  if (keyword === "mv") {
    const number = Number(value);
    return Number.isFinite(number)
      ? { kind: "mv", operator, value: number }
      : `\`${written}\` is not a number, which a mana value is compared with.`;
  }
  if (keyword === "rarity") {
    const at = RARITIES.indexOf(rarityNames[value] ?? value);
    return at === -1
      ? `\`${written}\` is not a rarity: common, uncommon, rare or mythic.`
      : { kind: "rarity", operator, value: at };
  }
  return formats.includes(value)
    ? { kind: "legal", format: value, standings: standings[keyword] }
    : `\`${written}\` is not a format: ${formats.join(", ")}.`;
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
  const list = tokens(text);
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
      if (token.kind === "open") {
        // oxlint-disable-next-line no-use-before-define -- the two read each other: a group holds alternatives, each of which is terms side by side.
        const group = either();
        if (group !== undefined) {
          of.push(group);
        }
        if (list[at]?.kind === "close") {
          at += 1;
        }
      } else {
        const asked = read(token, formats, normalize);
        if (typeof asked === "string") {
          problems.push(asked);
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
  return { query: joined("and", parts) ?? { kind: "all" }, problems };
};
