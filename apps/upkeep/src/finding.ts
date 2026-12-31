// What the editor's search is asked beside what is typed. The filters a person sets with a press are each written in the syntax they could have typed (@mtgkit/scrykit/dataset) and searched as a second search that every card found must answer too, so that what the page says back of a search says its filters with it. The searches a person found a card by are kept to make again. Both are the browser's to keep (the filters for each deck, since a deck is built in one format and its colours from one sitting to the next), and neither is the account's. Pure: the page reads and writes the storage.
import type { Row } from "@mtgkit/decklist-tile/view";
import { FALLING, GAMES, type Found, type Sort } from "@mtgkit/scrykit/dataset";
import * as v from "valibot";

/** A card as it is shown when it is opened to be read: its faces, and its page on Scryfall. */
type Opened = NonNullable<Row["card"]>;

/** A printing's picture on Scryfall's image host, which is named by the printing's id alone. */
export const pictureOf = (id: string, size: "small" | "normal"): string =>
  `https://cards.scryfall.io/${size}/front/${id.charAt(0)}/${id.charAt(1)}/${id}.jpg`;

/**
 * A card a search found, as much of it as the search knows, to show while its record is asked for: its picture as the cards found show it, which the browser has by then, its name, its cost and its type. What it says, its page on Scryfall and this app's own copy of its picture are the record's: the first two are empty until it comes, and the picture is that copy from then on, since a page's pictures are not left to Scryfall's image host for longer than they must be. A press on a card opens something at once this way, however long the record takes.
 */
export const sketchOf = ({ id, name, cost, type }: Found): Opened => ({
  faces: [
    {
      name,
      cost: cost.match(/\{[^}]+\}/gu) ?? [],
      type,
      text: "",
      stats: "",
      ...(id === undefined ? {} : { image: pictureOf(id, "normal") })
    }
  ],
  url: ""
});

/** The colours a deck may be built in, and `C` for none. */
export const COLOURS = ["W", "U", "B", "R", "G", "C"] as const;

/** The card types a search is narrowed to, as a type line writes them. */
export const TYPES = [
  "Creature",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Planeswalker",
  "Battle",
  "Land"
] as const;

/** The orders the cards found may be shown in, each by what a person calls it. The first is called by whose count it is: it counts Commander decks, and a card Modern plays most is not first by it. */
export const SORTS: ReadonlyArray<{ key: Sort; name: string }> = [
  { key: "rank", name: "EDHREC rank" },
  { key: "name", name: "Name" },
  { key: "mv", name: "Mana value" },
  { key: "color", name: "Colour" },
  { key: "released", name: "Newest" },
  { key: "power", name: "Power" },
  { key: "toughness", name: "Toughness" }
];

/** What each order begins with: as it runs of itself, and turned round. */
const WAYS: Record<Sort, readonly [string, string]> = {
  rank: ["The most played first", "The least played first"],
  name: ["A to Z", "Z to A"],
  mv: ["The least mana value first", "The greatest mana value first"],
  color: ["White first and colourless last", "Colourless first and white last"],
  released: ["The newest first", "The oldest first"],
  power: ["The greatest power first", "The least power first"],
  toughness: ["The greatest toughness first", "The least toughness first"]
};

/** What comes first in an order that runs this way, in words: an order's name does not say, and three of them run from the greatest down of themselves (`FALLING`). */
export const wayOf = (sort: Sort, descending: boolean): string =>
  WAYS[sort][descending === FALLING.includes(sort) ? 0 : 1];

/** Whether an order that is to run this way is turned round from the way it runs of itself, which is what the filters keep of it. */
export const turnedTo = (sort: Sort, descending: boolean): boolean =>
  descending !== FALLING.includes(sort);

/** The games a card may be in, each by what a person calls it, in few letters: the filters share a line, and what was chosen is said in full under them ("it is on Magic Online"). */
export const GAME_NAMES: Record<string, string> = {
  paper: "Paper",
  arena: "Arena",
  mtgo: "MTGO"
};

export interface Filters {
  /** The colours the deck may play, by their letters, or `C` alone for a deck of none. */
  colours: readonly string[];
  /** A card type, or none. */
  type: string;
  /** A format by Scryfall's key, in which every card found is legal, or none. On a deck's editing page it is the deck's own, saved with the deck (src/draft.ts), and what the browser keeps here is only what was chosen before decks said theirs. */
  format: string;
  /** A game by Scryfall's key, in which every card found is, or none. */
  game: string;
  /** Whether only the cards the deck holds are found: the deck looked at as its pictures, and searched as every card is. */
  held: boolean;
  sort: Sort;
  /** Whether the order runs the other way round than it does of itself: an order chosen anew is not, whatever the last one was. */
  reversed: boolean;
}

export const NO_FILTERS: Filters = {
  colours: [],
  type: "",
  format: "",
  game: "",
  held: false,
  sort: "rank",
  reversed: false
};

/** Whether the cards the filters ask for come the greatest first. */
export const descends = ({ sort, reversed }: Filters): boolean =>
  FALLING.includes(sort) !== reversed;

/**
 * The filters as a search, for `search`'s `within`. The colours are those a deck is being built in, so a card is found when all its colours are among them: a deck of two colours plays the cards of each, of both, and of neither.
 */
export const withinOf = ({ colours, type, format, game }: Filters): string =>
  [
    colours.length === 0
      ? ""
      : `id<=${colours.includes("C") ? "c" : colours.join("").toLowerCase()}`,
    type === "" ? "" : `t:${type.toLowerCase()}`,
    format === "" ? "" : `f:${format}`,
    game === "" ? "" : `game:${game}`
  ]
    .filter((term) => term !== "")
    .join(" ");

/** How many of the filters narrow what is found, which the order does not. */
export const narrowing = (filters: Filters): number =>
  withinOf(filters)
    .split(" ")
    .filter((term) => term !== "").length;

/** The colours with one pressed: on if it was off, and off if it was on. Colourless is no colour, so it is chosen alone or not at all. */
export const toggled = (
  colours: readonly string[],
  colour: string
): string[] => {
  if (colours.includes(colour)) {
    return colours.filter((one) => one !== colour);
  }
  const kept = colour === "C" ? [] : colours.filter((one) => one !== "C");
  // In Magic's order, whichever was pressed first.
  return COLOURS.filter((one) => one === colour || kept.includes(one));
};

const kept = v.object({
  colours: v.array(v.picklist(COLOURS)),
  type: v.union([v.literal(""), v.picklist(TYPES)]),
  format: v.pipe(v.string(), v.regex(/^[a-z]*$/u)),
  game: v.union([v.literal(""), v.picklist(GAMES)]),
  // Not in what a page before this one kept, which is still read.
  held: v.optional(v.boolean(), false),
  sort: v.picklist(SORTS.map(({ key }) => key)),
  reversed: v.optional(v.boolean(), false)
});

/** Where the browser keeps the filters of one deck's search. */
export const filtersKey = (did: string, rkey: string): string =>
  `upkeep:filters:${did}/${rkey}`;

/** The filters the browser kept, when they are filters this page can read: anything else, written by an older page or not at all, is none. */
export const readFilters = (text: string | null): Filters => {
  if (text === null) {
    return NO_FILTERS;
  }
  try {
    const read = v.safeParse(kept, JSON.parse(text));
    return read.success ? read.output : NO_FILTERS;
  } catch {
    return NO_FILTERS;
  }
};

/** Where the browser keeps the searches a person found cards by, whichever deck they were for. */
export const RECENT_KEY = "upkeep:searches";

/** Under which the browser keeps how the cards found are shown, for every deck: it is how a person likes to look for cards. */
export const SHOWN_KEY = "upkeep:shown";

/** The ways the cards found are shown: as their pictures, or as a list of their names, types and costs, which shows four times as many at once. */
export const SHOWN = [
  { key: "pictures", name: "Pictures" },
  { key: "list", name: "A list" }
] as const;
export type Shown = (typeof SHOWN)[number]["key"];

/** The way the browser kept, and pictures for anything else. */
export const readShown = (text: string | null): Shown =>
  text === JSON.stringify("list") ? "list" : "pictures";

/** How many searches are kept. */
const RECENT = 6;

/** The searches the browser kept, the last made first. */
export const readRecent = (text: string | null): string[] => {
  try {
    const read = v.safeParse(v.array(v.string()), JSON.parse(text ?? "[]"));
    return read.success ? read.output.slice(0, RECENT) : [];
  } catch {
    return [];
  }
};

/** The searches with one more, which is now the last made: once, however it was spaced and in whatever case, and nothing for a search of no words. */
export const remembered = (
  recent: readonly string[],
  search: string
): string[] => {
  const written = search.trim().replaceAll(/\s+/gu, " ");
  if (written === "") {
    return [...recent];
  }
  return [
    written,
    ...recent.filter((one) => one.toLowerCase() !== written.toLowerCase())
  ].slice(0, RECENT);
};

const COUNTED = /^(?<count>[1-9]\d?)x?\s+(?<rest>\S.*)$/iu;

/**
 * A search with a number before it, as a line of a decklist is written (`4 lightning bolt`, `4x bolt`): how many copies are meant, and the search without the number. A number alone is a search for the number, and so is one of three figures or more, which is a card's name and not a count (1996 World Champion). No card's name begins with a smaller number and a space: Fifty Feet of Rope is spelt out, and 17-Year Cicadas has no space.
 */
export const counted = (written: string): { count?: number; rest: string } => {
  const { count, rest } = COUNTED.exec(written.trim())?.groups ?? {};
  return count === undefined || rest === undefined
    ? { rest: written.trim() }
    : { count: Number(count), rest };
};

/**
 * A search without what it says of its order (`order:`, `direction:`), the rest as it was typed: an order chosen beside the search is the order, and one typed before it would go on overruling the choice. A term is what stands between spaces, with what it has in quotation marks. A search that says nothing of its order is as it was, to the space.
 */
export const unordered = (text: string): string => {
  const terms = text.match(/(?:[^\s"]+|"[^"]*"?)+/gu) ?? [];
  const rest = terms.filter(
    (term) => !/^-?(?:order|direction)[:=]/iu.test(term)
  );
  return rest.length === terms.length ? text : rest.join(" ");
};

// The words of a type line a term can be written with as they stand: letters, and a hyphen within them.
const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(" ")
    .filter((word) => /^[a-z]+(?:-[a-z]+)*$/u.test(word));

// The keyword abilities every set has cards with, which say least of what a card is for: a card's others are offered before these. Only the order is read from it, so an ability that joins or leaves them changes no more than that.
const EVERGREEN = new Set([
  "deathtouch",
  "defender",
  "double strike",
  "enchant",
  "equip",
  "first strike",
  "flash",
  "flying",
  "haste",
  "hexproof",
  "indestructible",
  "lifelink",
  "menace",
  "reach",
  "trample",
  "vigilance",
  "ward"
]);

/** The search a colour's bar of a deck's sources opens onto, as it is typed: the lands that make the colour (or `C`, colourless mana), kept to those a deck of `colours` could play, which leaves out the many that make it beside a colour the deck has not. A deck of no colour is asked nothing more. */
export const landsFor = (colour: string, colours: readonly string[]): string =>
  [
    `t:land produces:${colour.toLowerCase()}`,
    ...(colours.length > 0 ? [`id:${colours.join("").toLowerCase()}`] : [])
  ].join(" ");

/** The cards a look at a column of the deck's charts is through, by name: the main deck's, which is what the charts count. A sideboard's cards of the same mana value, or a commander, are not the column's, and shown with them would be more cards than the column says. */
export const lookedAt = (
  copies: ReadonlyMap<string, ReadonlyMap<string, number>>
): string[] =>
  [...copies]
    .filter(([, boards]) => (boards.get("mainboard") ?? 0) > 0)
    .map(([name]) => name);

/**
 * How many copies the cards a search of the deck found are, as it is said beside how many cards: a column of the curve counts each copy and the search each card once, and eight spells that are two cards read as six gone missing. Nothing where the two are the same number, which has been said.
 * @param mainOnly whether the search is a look at a column, which is through the main deck and counts its copies alone.
 */
export const copiesSaid = (
  found: readonly string[],
  copies: ReadonlyMap<string, ReadonlyMap<string, number>>,
  mainOnly: boolean
): string | undefined => {
  let all = 0;
  for (const name of found) {
    const boards = copies.get(name);
    if (boards !== undefined) {
      for (const [board, held] of boards) {
        all += mainOnly && board !== "mainboard" ? 0 : held;
      }
    }
  }
  return all === found.length
    ? undefined
    : all === 0
      ? "no copies"
      : `${all} ${all === 1 ? "copy" : "copies"}`;
};

/** The search a column of a deck's colours opens onto, as it is typed and made among the deck's own cards: its spells of that colour, which are the cards whose costs have the colour's symbols (a symbol of two colours is of both, as the column counts it). The column for colourless mana (`C`) is the costs that ask for it, and not the cards of no colour, most of which ask for none. */
export const spellsOf = (colour: string): string =>
  `${colour === "C" ? "m:c" : `c:${colour.toLowerCase()}`} is:spell`;

/** The search a column of a deck's mana curve opens onto, as it is typed and made among the deck's own cards: its spells of that mana value, which is what the column counts (a land's mana value is none, and the curve has no lands in it). The last column, 7, stands for seven or more. */
export const spellsAt = (value: number): string =>
  `${value >= 7 ? "mv>=7" : `mv=${value}`} is:spell`;

/**
 * The searches a card opens onto, each as it is typed: one for each thing it is (`t=goblin`), four at most, and one for the cards that would take its place, which are those of its type, its colours and its mana value (`t=creature c=r mv=1`), or for a land, which has no cost to be alike in, the lands of its colours (`t=land id=wr`). A type is asked for by its whole word, which `=` asks where `:` asks for its letters: the letters of an orc are in every sorcery. Read from the front of a card of two, which is what it is while it is cast. After those, since the record that has them may come after the rest is shown and what is shown must not move, one for each keyword ability its record names (`kw:flying`, `kw:"first strike"`), three at most and those that fewer cards have first (`kw:proliferate` before `kw:flying`): a deck is as often built round what its cards do as round what they are.
 */
export const likeOf = (
  {
    type,
    colors,
    identity,
    mv
  }: Pick<Found, "type" | "identity" | "mv"> & {
    /** The card's colours, by their letters. Where they are not known, the cards that would take its place are offered for a land alone, which is alike by its identity. */
    colors?: string;
  },
  keywords: readonly string[] = []
): string[] => {
  const [front = ""] = type.split(" // ");
  const [kinds = "", under = ""] = front.split(" — ");
  // The last of its types, which is the one a card is spoken of as: an artifact creature is a creature, and what it is called before its types (legendary, basic, snow) is never last.
  const kind = words(kinds).at(-1);
  const alike =
    kind === undefined
      ? undefined
      : kind === "land"
        ? identity === ""
          ? undefined
          : `t=land id=${identity.toLowerCase()}`
        : colors === undefined
          ? undefined
          : `t=${kind} c=${colors === "" ? "c" : colors.toLowerCase()} mv=${mv}`;
  return [
    ...words(under)
      .slice(0, 4)
      .map((word) => `t=${word}`),
    ...(alike === undefined ? [] : [alike]),
    ...keywords
      .map((keyword) => keyword.toLowerCase())
      // In the order the record has them, but for those every set has, which go last.
      .toSorted(
        (one, other) =>
          Number(EVERGREEN.has(one)) - Number(EVERGREEN.has(other))
      )
      .slice(0, 3)
      // In quotation marks where it is more than a word, as a search of more than a word is written.
      .map(
        (written) => `kw:${written.includes(" ") ? `"${written}"` : written}`
      )
  ];
};

const COLOUR_NAMES: Record<string, string> = {
  w: "white",
  u: "blue",
  b: "black",
  r: "red",
  g: "green",
  c: "colourless"
};

const sentence = (said: string): string =>
  said.charAt(0).toUpperCase() + said.slice(1);

/**
 * One of a card's searches (`likeOf`) in the words a player has for it, which is what the card's page offers it by: `t=dwarf` is "Dwarf", `kw:"first strike"` is "First strike", `t=creature c=ur mv=2` is "Blue and red creatures of mana value 2" and `t=land id=wr` is "White and red lands". The search itself is written in Scryfall's syntax, which whoever is new to the cards has not learned, and they are who a way to more cards like this one is for. A search that is none of those is itself.
 */
export const inWords = (term: string): string => {
  const keyword = /^kw:"?(?<named>[^"]+)"?$/u.exec(term)?.groups?.["named"];
  if (keyword !== undefined) {
    return sentence(keyword);
  }
  const alike =
    /^t=(?<kind>\S+) (?:c|id)=(?<letters>\S+)(?: mv=(?<mv>\S+))?$/u.exec(
      term
    )?.groups;
  if (alike) {
    const { kind = "", letters = "", mv } = alike;
    const colours = letters
      .split("")
      .map((letter) => COLOUR_NAMES[letter] ?? letter);
    const named =
      colours.length < 2
        ? colours.join("")
        : `${colours.slice(0, -1).join(", ")} and ${colours.at(-1)}`;
    const many = kind === "sorcery" ? "sorceries" : `${kind}s`;
    return sentence(
      `${named} ${many}${mv === undefined ? "" : ` of mana value ${mv}`}`
    );
  }
  const type = /^t=(?<type>\S+)$/u.exec(term)?.groups?.["type"];
  return type === undefined ? term : sentence(type);
};
