// The icon search shared by the docs site and the Figma plugin, so a query finds the same icons in both: the tokenizer, card-notation handling, MiniSearch options with field boosts, the documents for both families' icons, and the AND-then-OR search. Framework-free and DOM-free; it only imports MiniSearch's types, so a consumer decides when MiniSearch itself loads (the docs site loads it lazily).
import type MiniSearch from "minisearch";
import type { Options, SearchOptions, SearchResult } from "minisearch";

export type IconFamily = "keyrune" | "mana";

/** One searchable thing: an icon of either family, or (on the docs site) a guide. Short keys keep the docs site's JSON index small. */
export interface SearchDoc {
  /** `keyrune:leg`, `mana:w`, `guide:getting-started`. */
  readonly id: string;
  readonly type: "icon" | "guide";
  readonly family?: IconFamily | undefined;
  readonly code?: string | undefined;
  readonly name: string;
  readonly category?: string | undefined;
  /** Other codes drawn the same, space separated. */
  readonly aliases?: string | undefined;
  /** Card-text notation of a mana cost symbol (`{W/U}`). */
  readonly notation?: string | undefined;
  /** The sprite symbol and viewBox, so a result can show its icon. */
  readonly icon?: string | undefined;
  readonly viewBox?: string | undefined;
  /** Guides only: section headings and plain text. */
  readonly headings?: string | undefined;
  readonly text?: string | undefined;
  /** Where the result leads; the docs site sets it, the plugin has no pages. */
  readonly url?: string | undefined;
}

/** A search result with the stored fields of {@link indexOptions}. */
export type SearchHit = SearchResult & Partial<SearchDoc>;

/** The fraction slash (U+2044): it keeps `1/2` one term, apart from `12`. */
const fraction = "⁄";

/**
 * Splits on whitespace and punctuation, with these exceptions, so that card text and codes meet:
 * - a slash or braces between letters, or a letter and a digit, join: `2/w`, `{2/W}` and `2w` are one term, and so are `W/U` and `wu`;
 * - a slash between digits is a fraction and stays in the term: `1/2`, `{1/2}` and `½` are one term, not `12`;
 * - `∞` is a term of its own (`{∞}`).
 */
export const tokenize = (text: string): string[] =>
  text
    .toLowerCase()
    .replaceAll("½", `1${fraction}2`)
    .replaceAll(/[{}]/gu, " ")
    .replaceAll(/(?<=\p{N})\/(?=\p{N})/gu, fraction)
    .replaceAll(/(?<=[\p{L}\p{N}])\/(?=[\p{L}\p{N}])/gu, "")
    .split(/[^\p{L}\p{N}'’∞⁄]+/u)
    .map((term) => term.replaceAll(/['’]/gu, ""))
    .filter(Boolean);

export const searchOptions: SearchOptions = {
  boost: {
    code: 6,
    notation: 6,
    name: 3,
    aliases: 2,
    category: 1,
    headings: 1.5,
    text: 0.5
  },
  prefix: true,
  // A typo per four letters or so ("ravnika", "phyrexain"), none for short terms, where it would match half the index.
  fuzzy: (term) => (term.length > 3 ? 0.25 : false),
  combineWith: "AND",
  // An exact code (`leg`, `tap`, `2w`) is almost always what someone typing a code wants.
  boostDocument: (_id, term, stored) =>
    stored?.["code"] === term ? 4 : stored?.["type"] === "guide" ? 0.8 : 1
};

/** The options for `new MiniSearch(indexOptions)`. */
export const indexOptions: Options<SearchDoc> = {
  fields: [
    "code",
    "notation",
    "name",
    "aliases",
    "category",
    "headings",
    "text"
  ],
  storeFields: [
    "type",
    "family",
    "code",
    "name",
    "category",
    "icon",
    "viewBox",
    "url"
  ],
  tokenize,
  searchOptions
};

/**
 * Searches with every word required, and falls back to any word when that finds nothing, so one bad word does not empty the page.
 *
 * `filter` limits both passes to the results the caller will show. That matters for the fallback: a query whose every word matches only guides must still fall back for a consumer that shows only icons.
 */
export const runSearch = (
  index: MiniSearch<SearchDoc>,
  query: string,
  filter?: (result: SearchHit) => boolean
): SearchHit[] => {
  const options: SearchOptions = filter ? { filter } : {};
  const strict = index.search(query, options);
  return strict.length > 0
    ? strict
    : index.search(query, { ...options, combineWith: "OR" });
};

export const isIcon = (result: SearchHit): boolean => result.type === "icon";
export const isGuide = (result: SearchHit): boolean => result.type === "guide";

// ── Icons ─────────────────────────────────────────────────────────────────

/** What a core's metadata gives for each code (`sets` from `@mtgkit/keyrune`, `symbols` from `@mtgkit/mana`). */
export interface IconRecord {
  readonly code: string;
  readonly name: string;
  readonly category: string;
  /** The canonical code of the drawing; differs from `code` for an alias. */
  readonly icon: string;
  readonly viewBox: string;
}

/** Every code by the drawing it uses, so each code can list the others drawn the same. */
export const aliasesByIcon = (
  list: readonly IconRecord[]
): Map<string, string[]> => {
  const byIcon = new Map<string, string[]>();
  for (const { code, icon } of list) {
    byIcon.set(icon, [...(byIcon.get(icon) ?? []), code]);
  }
  return byIcon;
};

/** Mana's category of the symbols that sit in a cost on a card. */
export const costCategory = "Mana & Resource Symbols";

const specialNotation: Readonly<Record<string, string>> = {
  tap: "{T}",
  untap: "{Q}",
  "1-2": "{1/2}",
  infinity: "{∞}",
  energy: "{E}",
  chaos: "{CHAOS}"
};

/** Card-text notation for a Mana symbol: `wu` → `{W/U}`, `2w` → `{2/W}`, `wup` → `{W/U/P}`, `15` → `{15}`, `tap` → `{T}`. Undefined for symbols that are not written in card text. */
export const notationFor = (
  code: string,
  category: string
): string | undefined => {
  if (specialNotation[code]) return specialNotation[code];
  if (category !== costCategory) return undefined;
  if (/^\d+$/u.test(code)) return `{${code}}`;
  if (/^[wubrgcxyzslpdeh2]{1,3}$/u.test(code)) {
    // A slash between every pair of letters: wup → W/U/P.
    return `{${code.toUpperCase().replaceAll(/(?<=.)(?=.)/gu, "/")}}`;
  }
  return undefined;
};

/** The search documents for one family's icons, ids `family:code`. `urlFor` gives each its page, where there is one. */
export const iconDocuments = <T extends IconRecord>(
  family: IconFamily,
  list: readonly T[],
  urlFor?: (record: T) => string
): SearchDoc[] => {
  const aliases = aliasesByIcon(list);
  return list.map((record) => {
    const others = (aliases.get(record.icon) ?? []).filter(
      (code) => code !== record.code
    );
    const notation =
      family === "mana" ? notationFor(record.code, record.category) : undefined;
    return {
      id: `${family}:${record.code}`,
      type: "icon",
      family,
      code: record.code,
      name: record.name,
      category: record.category,
      ...(others.length > 0 && { aliases: others.join(" ") }),
      ...(notation && { notation }),
      icon: record.icon,
      viewBox: record.viewBox,
      ...(urlFor && { url: urlFor(record) })
    };
  });
};
