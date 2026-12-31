// The search file: what is asked of every card at once, which the index's chunks and shards cannot answer, since each holds a few cards by their key. It has a row for every card a player puts in a deck (not its printings, and not tokens, emblems or art cards), in six parts with their rows in one order, so that a page reads only the parts a search needs (layout.ts, `SEARCH_PARTS`). `writeSearch` lays the parts out, for the builder; `createCardSearch` reads them and answers searches, in a page's worker or anywhere else, since making it over every card takes longer than a Worker's request may spend. Pure, and needing nothing but the parts.
import type { SearchPart } from "./layout.ts";
import { normalizeName, slips } from "./names.ts";
import {
  COLOURS,
  FALLING,
  costOf,
  GAMES,
  MANA,
  mendQuery,
  parseQuery,
  RARITIES,
  setOperator,
  type Cost,
  type Is,
  type Operator,
  type Query,
  type Sort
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
  /** The card's Oracle id, which every printing of it has and no other card: what the card is named by where a printing is not meant. */
  oracle: string;
  /** Whether that printing has a picture on its back as well. */
  twoSided: boolean;
  text: string;
  /** Where the card stands among those Commander decks play most, 1 the most played. */
  rank: number | undefined;
  /** Power, toughness and loyalty as Scryfall writes them (`2`, `*`, `1+*`), of each face that has one. */
  power: readonly string[];
  toughness: readonly string[];
  loyalty: readonly string[];
  /** Scryfall's names for the card's keyword abilities: `Flying`, `First strike`. */
  keywords: readonly string[];
  /** The mana it can make: colours by their letters, and `C` for colourless. */
  produces: readonly string[];
  /** Scryfall's word for how the card is laid out: `normal`, `split`, `transform`, `modal_dfc`, `adventure`. */
  layout: string;
  /** Whether it is on the Reserved List, and whether it is one of Commander's game changers. */
  reserved: boolean;
  gameChanger: boolean;
  /** Of every printing: Scryfall's keys for the games it is in (`paper`, `arena`, `mtgo`), the codes of its sets, and the year of the first. */
  games: Iterable<string>;
  sets: Iterable<string>;
  year: number | undefined;
}

/** The columns of the `more` part, which its first line names, so that a reader finds each by its name and one more column is no other layout. */
const MORE = [
  "power",
  "toughness",
  "loyalty",
  "keywords",
  "produces",
  "games",
  "sets",
  "year",
  "layout",
  "flags"
] as const;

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
  const oracles = new Uint8Array(ordered.length * 16);
  const rows = ordered.map((card, row) => {
    for (const [into, id, what] of [
      [ids, card.id, "Scryfall"],
      [oracles, card.oracle, "Oracle"]
    ] as const) {
      const hex = id.toLowerCase().replaceAll("-", "");
      if (!HEX.test(hex)) {
        throw new TypeError(`${card.name} has no ${what} id: ${id}`);
      }
      for (let byte = 0; byte < 16; byte++) {
        into[row * 16 + byte] = Number.parseInt(
          hex.slice(byte * 2, byte * 2 + 2),
          16
        );
      }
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
    oracles,
    text: `${ordered.map(searchable).join("\n")}\n`,
    rank: `${ordered.map(({ rank }) => (rank === undefined ? "" : String(rank))).join("\n")}\n`,
    more: `${[
      JSON.stringify({ columns: MORE }),
      ...ordered.map((card) => {
        const games = new Set(card.games);
        const columns: Record<(typeof MORE)[number], string> = {
          // A face's number has no `|` in it, and a keyword and a set's code no comma.
          power: card.power.join("|"),
          toughness: card.toughness.join("|"),
          loyalty: card.loyalty.join("|"),
          keywords: card.keywords
            .map((keyword) => keyword.toLowerCase())
            .toSorted()
            .join(","),
          produces: MANA.filter((mana) => card.produces.includes(mana)).join(
            ""
          ),
          // One letter a game, the first of its key: p(aper), a(rena), m(tgo).
          games: GAMES.filter((game) => games.has(game))
            .map((game) => game.charAt(0))
            .join(""),
          sets: [...new Set(card.sets)]
            .map((set) => set.toLowerCase())
            .toSorted()
            .join(","),
          year: card.year === undefined ? "" : String(card.year),
          layout: card.layout,
          flags: `${card.reserved ? "r" : ""}${card.gameChanger ? "g" : ""}`
        };
        return MORE.map((column) =>
          columns[column].replaceAll(/[\t\n]/gu, " ")
        ).join("\t");
      })
    ].join("\n")}\n`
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
  /** Its Oracle id; none until the `oracles` part is read. */
  oracle?: string;
}

export interface Searched {
  /** The search as it was read, `within` and all, for `describeQuery` to say back. */
  query: Query;
  /** The rows found, in the order asked for. */
  rows: number[];
  /** What of the search could not be read, and was left out of it. */
  problems: string[];
  /** How many more it would have found among the cards no deck holds (planes, schemes and the like), which were left out because the search did not ask for them. */
  apart: number;
  /** A part the search needs and the reader was not given: nothing is found until it is. */
  needs?: SearchPart;
}

export interface CardSearch {
  /** How many cards the file has. */
  readonly cards: number;
  /** Scryfall's keys for the formats it has legalities for. */
  readonly formats: readonly string[];
  /** The words of its cards' type lines, in lower case, the one most cards have first: what a search by type may ask for. */
  readonly types: readonly string[];
  /** The keyword abilities its cards have, in lower case, the one most cards have first: what a search by keyword may ask for. None until the `more` part, which has them, is given. */
  readonly keywords: readonly string[];
  /** A search answered in the order asked for, or the one the search asks for itself (`order:name`, `direction:desc`), which a person typed last. `within` is another search that every card found must answer too, such as what a page's filters ask: read apart from the text, so that an `or` or a quotation mark left open in one does not reach the other. */
  search(
    text: string,
    options?: {
      sort?: Sort;
      descending?: boolean;
      within?: string;
      /** The names of the only cards to find, as a deck's list or a collection's has them: each a card's name as the card has it, or else its whole name or the name of its front face in any case, with or without its accents and punctuation. A name some card has to the letter is that card alone (Rampant Growth is not also the playtest card Rampant, Growth). Not a search to be said back in words, which a hundred names would not be. */
      among?: Iterable<string>;
    }
  ): Searched;
  /**
   * A search that finds nothing, written again with the words of its names spelt as the cards spell them, where that finds something: `lightnig bolt` is `lightning bolt`. Undefined for a search that finds cards, that has no name in it, or whose names are near no card's. Only the words typed as part of a name are spelt again, a word of four letters or more by one slip (a letter added, left out or changed, or two side by side swapped) and one of eight or more by two; a word still being typed is finished as the word it was begun as. Of the words as near, one that is a card's whole name is taken first, and then the one the most played card has. The rest of the search is as it was written.
   */
  respell(
    text: string,
    options?: { within?: string; among?: Iterable<string> }
  ): string | undefined;
  card(row: number): Found;
  /** How the card stands in a format: `l` legal, `r` restricted, `b` banned, `n` not legal. */
  standing(row: number, format: string): string;
}

/** How many slips a word may be from a word of a card's name to have been meant as it: none for a word of three letters or fewer, which is a slip from too many, one up to seven letters, and two from eight. */
const slipsAllowed = (length: number): number =>
  length <= 3 ? 0 : length <= 7 ? 1 : 2;

/** The fewest letters a word has before it is read as the beginning of a longer one with a slip in it. */
const BEGUN = 5;

/** How many words one misspelt word is tried as, and how many searches a respelling makes before it gives up: a search that finds nothing is answered in the time of a few that find something. */
const NEAR = 6;
const TRIES = 12;

/** The words of a search that are parts of a name it must find, each one word: what a slip may be in. A name asked for exactly, turned away, or one of several it may find, is not put right. */
const nameWords = (query: Query): string[] => {
  if (query.kind === "name") {
    return query.exact || query.text.includes(" ") ? [] : [query.text];
  }
  return query.kind === "and" ? query.of.flatMap(nameWords) : [];
};

/** What a way of spelling a search again comes to, over the words it changes: how many slips, or the places of the cards that have them. */
const slipsOf = (
  way: ReadonlyArray<{ away: number; place: number }>,
  of: "away" | "place"
): number => way.reduce((total, one) => total + one[of], 0);

/** A word of a search as it stands in what was typed, by itself: not a term with a keyword, a sign before it or a bracket about it. */
const BARE = /^[^\s:<>=!()"-][^\s:<>=!()"]*$/u;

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

/** The id a row has in a part of 16 bytes a row, written as Scryfall writes one: `8-4-4-4-12`. */
const idAt = (part: Uint8Array, row: number): string => {
  const bytes = part.subarray(row * 16, row * 16 + 16);
  return [4, 2, 2, 2, 6]
    .map((length, group, lengths) => {
      const start = lengths.slice(0, group).reduce((sum, one) => sum + one, 0);
      return [...bytes.subarray(start, start + length)].map(hex).join("");
    })
    .join("-");
};

/** The numbers of a card's faces, as they are compared: what is not a number is nought (`*`), and what starts with one is that (`1+*`), as Scryfall compares them. */
const numbers = (written: string): number[] =>
  written === ""
    ? []
    : written.split("|").map((face) => Number.parseFloat(face) || 0);

/** Whether a cost has all of another: as much generic mana, and each of its symbols as often. */
const has = (cost: Cost, asked: Cost): boolean => {
  if (cost.generic < asked.generic) {
    return false;
  }
  const left = [...cost.symbols];
  return asked.symbols.every((symbol) => {
    const at = left.indexOf(symbol);
    if (at !== -1) {
      left.splice(at, 1);
    }
    return at !== -1;
  });
};

const alike = (a: Cost, b: Cost): boolean =>
  a.generic === b.generic && a.symbols.join(" ") === b.symbols.join(" ");

/** A cost against one asked for, as sets of symbols: `>=`, which a bare `:` means, is "all of these and maybe more". */
const costComparisons: Record<Operator, (cost: Cost, asked: Cost) => boolean> =
  {
    ":": has,
    ">=": has,
    "=": alike,
    "!=": (cost, asked) => !alike(cost, asked),
    ">": (cost, asked) => has(cost, asked) && !alike(cost, asked),
    "<=": (cost, asked) => has(asked, cost),
    "<": (cost, asked) => has(asked, cost) && !alike(cost, asked)
  };

/** Scryfall's layouts that each thing `is:` asks of a layout means. */
const layouts: Partial<Record<Is, readonly string[]>> = {
  split: ["split"],
  flip: ["flip"],
  transform: ["transform"],
  meld: ["meld"],
  leveler: ["leveler"],
  dfc: ["transform", "modal_dfc", "meld", "reversible_card"],
  mdfc: ["modal_dfc"],
  adventure: ["adventure"]
};

// One mana a land makes, and a basic land type, as the rules text and the type line of the search file have them: in lower case.
const MADE = String.raw`\{[wubrgc]\}`;
const BASIC = "(?:plains|island|swamp|mountain|forest)";
const EITHER = String.raw`\{t\}: add ${MADE} or ${MADE}\.`;
const said = (text: string): RegExp => new RegExp(`^${text}$`, "u");

/**
 * The cycles of lands players have names for, each by what its lands say, whole, and by how many basic land types they have where that is what tells one from another: a land that differs by a word is of another cycle (a fast land is untapped with two or fewer other lands and a slow land with two or more), and no printed word says which. The rules text is as the search file keeps it: in lower case, its lines parted by `|`, and without what is in parentheses, so a land whose mana is only its types' begins with an empty line.
 */
const lands: Partial<Record<Is, { basics?: number; says: RegExp }>> = {
  dual: { basics: 2, says: said("") },
  shockland: {
    basics: 2,
    says: said(
      String.raw`\|as this land enters, you may pay 2 life\. if you don't, it enters tapped\.`
    )
  },
  // One of two types, as the ten are: the land that finds any basic is not called one.
  fetchland: {
    says: said(
      String.raw`\{t\}, pay 1 life, sacrifice this land: search your library for an? ${BASIC} or ${BASIC} card, put it onto the battlefield, then shuffle\.`
    )
  },
  checkland: {
    says: said(
      String.raw`this land enters tapped unless you control an? ${BASIC} or an? ${BASIC}\.\|${EITHER}`
    )
  },
  fastland: {
    says: said(
      String.raw`this land enters tapped unless you control two or fewer other lands\.\|${EITHER}`
    )
  },
  slowland: {
    says: said(
      String.raw`this land enters tapped unless you control two or more other lands\.\|${EITHER}`
    )
  },
  painland: {
    says: said(
      String.raw`\{t\}: add \{c\}\.\|\{t\}: add ${MADE} or ${MADE}\. this land deals 1 damage to you\.`
    )
  },
  filterland: {
    says: /^\{t\}: add \{c\}\.\|\{[wubrg]\/[wubrg]\}, \{t\}: add /u
  },
  // The ten that return any land, the five they are named for, which are lost unless a land of one type is returned, and the one that says more of what was returned.
  bounceland: {
    says: said(
      String.raw`this land enters tapped\.\|when this land enters, (?:return a land|sacrifice it unless you return an untapped ${BASIC}) you control to its owner's hand\.[^|]*\|\{t\}: add ${MADE}${MADE}\.`
    )
  },
  // Itself, and a creature of its own: not a copy of another, and not something else it makes one. That it is still a land is said in as many ways as there are years of them, and by some not at all.
  creatureland: {
    says: /(?:this land|~|\bit) becomes? an? (?!copy\b)[^|]*\bcreature\b/u
  },
  scryland: {
    says: said(
      String.raw`this land enters tapped\.\|when this land enters, scry 1\.\|${EITHER}`
    )
  },
  gainland: {
    says: said(
      String.raw`this land enters tapped\.\|when this land enters, you gain 1 life\.\|${EITHER}`
    )
  },
  canopyland: {
    says: said(
      String.raw`\{t\}, pay 1 life: add ${MADE} or ${MADE}\.\|\{1\}, \{t\}, sacrifice this land: draw a card\.`
    )
  },
  shadowland: {
    says: said(
      String.raw`as this land enters, you may reveal an? ${BASIC} or ${BASIC} card from your hand\. if you don't, this land enters tapped\.\|${EITHER}`
    )
  },
  tangoland: {
    basics: 2,
    says: said(
      String.raw`\|this land enters tapped unless you control two or more basic lands\.`
    )
  },
  bikeland: {
    basics: 2,
    says: said(String.raw`\|this land enters tapped\.\|cycling \{2\}`)
  },
  tricycleland: {
    basics: 3,
    says: said(String.raw`\|this land enters tapped\.\|cycling \{3\}`)
  },
  triland: {
    says: said(
      String.raw`this land enters tapped\.\|\{t\}: add ${MADE}, ${MADE}, or ${MADE}\.`
    )
  },
  surveilland: {
    basics: 2,
    says: said(
      String.raw`\|this land enters tapped\.\|when this land enters, surveil 1\.`
    )
  },
  bondland: {
    says: said(
      String.raw`this land enters tapped unless you have two or more opponents\.\|${EITHER}`
    )
  },
  storageland: { says: /storage counter/u }
};

/** The keyword abilities by which a card says it may be one of two commanders. */
const PAIRED: readonly string[] = [
  "partner",
  "partner with",
  "friends forever",
  "choose a background",
  "doctor's companion"
];

/** A card with modes says how many are chosen and then lists them, or has a keyword that lists them: `choose two —`, `an opponent chooses one —`, `choose up to five {p} worth of modes`, spree and tiered. A card that chooses between two names as it comes into play (`choose khans or dragons`) has no modes: it is one thing or the other from then on. */
const MODAL =
  /\bchooses? (?:one|two|three|four|five|x|both|any number|up to \w+)\b[^|]*\|(?:•|\{p\})|(?:^|\|)(?:spree|tiered)\|/u;

/** Whether all a card says is keyword abilities, from what it says as it is searched and the keywords it has. A paragraph is a keyword with its cost in words (`ward—pay 2 life.`, `escape—{3}{r}{g}, exile three other cards from your graveyard.`), or keywords and what each takes, which no sentence ends (`flying, protection from black`, `cycling {2}`, `prototype {2}{r} — 3/2`). An ability word (`landfall — whenever a land you control enters, …`) is among a card's keywords too, and begins a sentence. */
const onlyKeywords = (
  written: string,
  keywords: readonly string[]
): boolean => {
  const paragraphs = written.split("|").filter((one) => one !== "");
  const begins = (piece: string): boolean =>
    keywords.some((one) => piece === one || piece.startsWith(`${one} `));
  return (
    paragraphs.length > 0 &&
    paragraphs.every(
      (paragraph) =>
        keywords.some((one) => paragraph.startsWith(`${one}—`)) ||
        (!paragraph.includes(".") && paragraph.split(/[,;] /u).every(begins))
    )
  );
};

/** The first of a card's sizes as the `more` part writes them, a face each: its front's, where its front has one. */
const ofFront = (sizes: string | undefined): string =>
  sizes?.split("|")[0] ?? "";

/** What `is:` asks that only the rules text answers, and that only the `more` part does. */
const readsText = (what: Is): boolean =>
  what === "commander" ||
  what === "vanilla" ||
  what === "frenchvanilla" ||
  what === "modal" ||
  lands[what] !== undefined;
const readsMore = (what: Is): boolean =>
  layouts[what] !== undefined ||
  what === "reserved" ||
  what === "gamechanger" ||
  what === "companion" ||
  what === "bear" ||
  what === "frenchvanilla" ||
  what === "partner";

/** Where a card of these colours comes when cards are sorted by colour: the five in Magic's order, then cards of several, then of none. */
const shade = (bits: number): number => {
  if (bits === 0) {
    return COLOURS.length + 1;
  }
  return (bits & (bits - 1)) === 0 ? Math.log2(bits) : COLOURS.length;
};

// The card types of what is played beside a deck and not from it: a plane or a phenomenon of a planar deck, a scheme, a vanguard, a hero, a dungeon, and the card that stands in for another. Scryfall calls these extras and leaves them out of a search that does not ask for them, and so does this one.
const APART =
  /(?:^|\s)(?:Plane|Phenomenon|Scheme|Vanguard|Hero|Dungeon|Card)(?:\s|$)/u;

/** Whether a type line is of a card no deck holds: by its types, which are before the dash, of any of its faces. */
const isApart = (type: string): boolean =>
  type.split(" // ").some((face) => APART.test(face.split(" — ")[0] ?? ""));

/** Each of `all` once, the one there is most of first, and those there are as many of by their letters. */
const byCount = (all: readonly string[]): string[] => {
  const counts = new Map<string, number>();
  for (const one of all) {
    counts.set(one, (counts.get(one) ?? 0) + 1);
  }
  return [...counts]
    .toSorted(
      ([one, some], [other, others]) =>
        others - some || one.localeCompare(other)
    )
    .map(([one]) => one);
};

/** Whether a type line has `text` as whole words of it: `plane` is in `plane — dominaria` and not in `legendary planeswalker — jace`, and `a` is in neither. */
const hasWhole = (line: string, text: string): boolean => {
  for (
    let at = line.indexOf(text);
    at !== -1;
    at = line.indexOf(text, at + 1)
  ) {
    const before = line[at - 1] ?? " ";
    const after = line[at + text.length] ?? " ";
    if (before === " " && after === " ") {
      return true;
    }
  }
  return false;
};

/** The types a search asks for outright, which is every `t:` not turned round by a `-`: a search for planes means the planes. */
const typesAsked = (query: Query): string[] =>
  query.kind === "type"
    ? [query.text]
    : query.kind === "and" || query.kind === "or"
      ? query.of.flatMap(typesAsked)
      : [];

/**
 * A reader of a search file. `cards` is needed; a search that sorts by rank reads `rank`, a result's `id` reads `ids` and its `oracle` reads `oracles`, a search of what cards say reads `text`, and one of their power, keywords or printings reads `more`, and answers that it `needs` the part when it has not been given.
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
  const apart = new Uint8Array(count);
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
    apart[row] = isApart(type) ? 1 : 0;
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
  const oracles =
    parts.oracles instanceof Uint8Array
      ? sized("oracles", parts.oracles, 16)
      : undefined;
  // The `more` part by its columns, each a row's own text: whichever of them its first line names, in whatever order.
  const more =
    typeof parts.more === "string"
      ? ((): Record<(typeof MORE)[number], string[]> => {
          const [first = "{}", ...rest] = lines(parts.more);
          const { columns = [] }: { columns?: string[] } = JSON.parse(first);
          const split = sized("more", rest, 1).map((line) => line.split("\t"));
          const column = (name: string): string[] => {
            const at = columns.indexOf(name);
            return split.map((fields) => fields[at] ?? "");
          };
          return {
            power: column("power"),
            toughness: column("toughness"),
            loyalty: column("loyalty"),
            keywords: column("keywords"),
            produces: column("produces"),
            games: column("games"),
            sets: column("sets"),
            year: column("year"),
            layout: column("layout"),
            flags: column("flags")
          };
        })()
      : undefined;
  // Every set's code and every keyword ability the file has, made for the first search that names one, to say of one it has not that it is not one.
  let known: { sets: Set<string>; keywords: Set<string> } | undefined;
  const everything = (): { sets: Set<string>; keywords: Set<string> } => {
    known ??= {
      sets: new Set(more?.sets.flatMap((sets) => sets.split(","))),
      keywords: new Set(more?.keywords.flatMap((words) => words.split(",")))
    };
    return known;
  };
  // Each card's cost as it is compared, made for the first search that asks about costs.
  let priced: Cost[] | undefined;
  const prices = (): Cost[] => {
    priced ??= costs.map(costOf);
    return priced;
  };
  /** The type of a card's front, which is what the card is while it is cast. */
  const front = (row: number): string => typed[row]?.split(" // ")[0] ?? "";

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

  // The name of each card's front face as a search compares it, and nothing for a card of one name: what a list names a card of two faces by as often as by both.
  let fronts: string[] | undefined;
  const frontNames = (): string[] => {
    fronts ??= names.map((name) => {
      const end = name.indexOf(" // ");
      return end === -1 ? "" : normalizeName(name.slice(0, end));
    });
    return fronts;
  };

  // The name of every face of each card of more than one, as a search compares it, and nothing for a card of one name: a name asked for exactly is any one of them, since a card of two faces is called by its front far more often than by both.
  let faced: Array<string[] | undefined> | undefined;
  const faceNames = (): Array<string[] | undefined> => {
    faced ??= names.map((name) =>
      name.includes(" // ") ? name.split(" // ").map(normalizeName) : undefined
    );
    return faced;
  };

  // The rows of each name, as the cards have them.
  let rowsByName: Map<string, number[]> | undefined;
  const rowsOfNames = (): Map<string, number[]> => {
    if (rowsByName === undefined) {
      rowsByName = new Map();
      for (const [row, name] of names.entries()) {
        rowsByName.set(name, [...(rowsByName.get(name) ?? []), row]);
      }
    }
    return rowsByName;
  };

  // Each word of the names of the cards a deck holds, with the place of the most played card that has it: what a word of a search that finds nothing may have been meant as. Made for the first search that needs spelling again.
  let inNames: Map<string, number> | undefined;
  const wordsOfNames = (): Map<string, number> => {
    if (inNames === undefined) {
      inNames = new Map();
      const compared = plainNames();
      for (let at = 0; at < count; at++) {
        const row = ranked?.[at] ?? at;
        if (apart[row] === 0) {
          const name = compared[row] ?? "";
          for (const word of name.split(" ")) {
            // A word that is all of a card's name comes before every other: a basic land is in every deck and in no count of what is played, and the one word typed is likelier the card called that than a part of another's name.
            if (word === name) {
              inNames.set(word, -1);
            } else if (word !== "" && !inNames.has(word)) {
              inNames.set(word, at);
            }
          }
        }
      }
    }
    return inNames;
  };
  /** The words of cards' names that `word` is a slip or two from, the nearest first and then the one the most played card has: a whole word, or, less near, as many letters of a longer one as were typed. */
  const near = (
    word: string
  ): Array<{ to: string; away: number; place: number }> => {
    const most = slipsAllowed(word.length);
    if (most === 0) {
      return [];
    }
    const strips = [0, 1, 2].map(() => new Int32Array(word.length + most + 2));
    const all: Array<{ to: string; away: number; place: number }> = [];
    for (const [to, place] of wordsOfNames()) {
      const longer = to.length - word.length;
      if (to !== word && Math.abs(longer) <= most) {
        const away = slips(word, to, most, strips);
        if (away <= most) {
          all.push({ to, away, place });
        }
      } else if (longer > most && word.length >= BEGUN) {
        const away = slips(word, to.slice(0, word.length), most, strips);
        if (away > 0 && away <= most) {
          all.push({ to, away: away + 0.5, place });
        }
      }
    }
    return all
      .toSorted((a, b) => a.away - b.away || a.place - b.place)
      .slice(0, NEAR);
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
      if (query.exact) {
        const faces = faceNames();
        return (row) =>
          compared[row] === query.text ||
          (faces[row]?.includes(query.text) ?? false);
      }
      return (row) => compared[row]?.includes(query.text) ?? false;
    }
    if (query.kind === "type") {
      return query.whole
        ? (row): boolean => hasWhole(typed[row] ?? "", query.text)
        : (row): boolean => typed[row]?.includes(query.text) ?? false;
    }
    if (query.kind === "text") {
      return (row) => text?.[row]?.includes(query.text) ?? false;
    }
    if (query.kind === "colors" || query.kind === "identity") {
      const held = query.kind === "colors" ? colors : identities;
      const fits =
        setComparisons[setOperator(query.kind, query.operator, query.bits)];
      return (row) => fits(held[row] ?? 0, query.bits);
    }
    if (query.kind === "produces") {
      const fits =
        setComparisons[setOperator(query.kind, query.operator, query.bits)];
      return (row) => {
        let bits = 0;
        for (const letter of more?.produces[row] ?? "") {
          bits |= 1 << MANA.indexOf(letter);
        }
        return fits(bits, query.bits);
      };
    }
    if (query.kind === "stat") {
      const fits = comparisons[query.operator];
      const { of, value } = query;
      // One of its faces is enough, and a card with no such number is never found by it: a sorcery's power is not less than 3. Two numbers of one card are compared face by face.
      return (row) => {
        const held = numbers(more?.[of][row] ?? "");
        if (typeof value === "number") {
          return held.some((one) => fits(one, value));
        }
        const other = numbers(more?.[value][row] ?? "");
        return held.some(
          (one, face) => face < other.length && fits(one, other[face] ?? 0)
        );
      };
    }
    if (query.kind === "keyword") {
      return (row) =>
        more?.keywords[row]?.split(",").includes(query.text) ?? false;
    }
    if (query.kind === "game") {
      const letter = GAMES[query.game]?.charAt(0) ?? " ";
      return (row) => more?.games[row]?.includes(letter) ?? false;
    }
    if (query.kind === "set") {
      return (row) => more?.sets[row]?.split(",").includes(query.code) ?? false;
    }
    if (query.kind === "year") {
      const fits = comparisons[query.operator];
      // A card whose first printing has no date is of no year.
      return (row) => {
        const year = more?.year[row] ?? "";
        return year !== "" && fits(Number(year), query.value);
      };
    }
    if (query.kind === "cost") {
      const fits = costComparisons[query.operator];
      const held = prices();
      return (row) => {
        const cost = held[row];
        return cost !== undefined && fits(cost, query.cost);
      };
    }
    if (query.kind === "is") {
      const { what } = query;
      const laidOut = layouts[what];
      if (laidOut !== undefined) {
        return (row) => laidOut.includes(more?.layout[row] ?? "");
      }
      if (what === "reserved" || what === "gamechanger") {
        const flag = what === "reserved" ? "r" : "g";
        return (row) => more?.flags[row]?.includes(flag) ?? false;
      }
      if (what === "companion") {
        return (row) =>
          more?.keywords[row]?.split(",").includes("companion") ?? false;
      }
      if (what === "party") {
        // A party is a cleric, a rogue, a warrior and a wizard, each as it comes into play: what a card turns into is not what joins.
        return (row) =>
          /\bcreature\b.*\b(?:cleric|rogue|warrior|wizard)\b/u.test(front(row));
      }
      if (what === "bear") {
        // As it is cast: where the face it comes into play as is a creature, the first size written is that face's.
        return (row) =>
          /\bcreature\b/u.test(front(row)) &&
          mvs[row] === 2 &&
          ofFront(more?.power[row]) === "2" &&
          ofFront(more?.toughness[row]) === "2";
      }
      if (what === "frenchvanilla") {
        return (row) =>
          /\bcreature\b/u.test(front(row)) &&
          onlyKeywords(
            text?.[row] ?? "",
            more?.keywords[row]?.split(",") ?? []
          );
      }
      if (what === "modal") {
        return (row) => MODAL.test(text?.[row] ?? "");
      }
      if (what === "partner") {
        // A legend that says it may have another beside it, and the Background or the Doctor that another says it may have.
        return (row) => {
          const type = front(row);
          return (
            /\blegendary\b/u.test(type) &&
            (/\bbackground\b|\btime lord doctor\b/u.test(type) ||
              (more?.keywords[row]
                ?.split(",")
                .some((one) => PAIRED.includes(one)) ??
                false))
          );
        };
      }
      if (what === "permanent") {
        return (row) => !/\b(?:instant|sorcery)\b/u.test(front(row));
      }
      if (what === "spell") {
        return (row) => !/\bland\b/u.test(front(row));
      }
      if (what === "historic") {
        return (row) => /\b(?:legendary|artifact|saga)\b/u.test(front(row));
      }
      if (what === "commander") {
        // A legendary creature, or what flies or drives as one, or a card that says it may be.
        return (row) =>
          /\blegendary\b.*\b(?:creature|vehicle|spacecraft)\b/u.test(
            front(row)
          ) ||
          (text?.[row]?.includes("can be your commander") ?? false);
      }
      if (what === "vanilla") {
        return (row) => /\bcreature\b/u.test(front(row)) && text?.[row] === "";
      }
      const cycle = lands[what];
      if (cycle !== undefined) {
        const basic = new RegExp(String.raw`\b${BASIC}\b`, "gu");
        return (row) => {
          const type = front(row);
          return (
            /\bland\b/u.test(type) &&
            (cycle.basics === undefined ||
              (type.match(basic)?.length ?? 0) === cycle.basics) &&
            cycle.says.test(text?.[row] ?? "")
          );
        };
      }
      // A symbol that is two: of two colours, or of a colour and two generic mana; and one that life may pay.
      const paid =
        what === "hybrid"
          ? (symbol: string): boolean => symbol.replace("/P", "").includes("/")
          : (symbol: string): boolean => symbol.endsWith("/P");
      const held = prices();
      return (row) => held[row]?.symbols.some(paid) ?? false;
    }
    if (query.kind === "many") {
      const held = query.of === "colors" ? colors : identities;
      return (row) => {
        const bits = held[row] ?? 0;
        return (bits & (bits - 1)) !== 0;
      };
    }
    if (query.kind === "count") {
      const held = query.of === "colors" ? colors : identities;
      const fits = comparisons[query.operator];
      return (row) => {
        let many = 0;
        for (let bits = held[row] ?? 0; bits !== 0; bits &= bits - 1) {
          many += 1;
        }
        return fits(many, query.value);
      };
    }
    if (query.kind === "mv") {
      const fits = comparisons[query.operator];
      return (row) => fits(mvs[row] ?? 0, query.value);
    }
    if (query.kind === "parity") {
      // A half, which a card of an Un-set may have, is neither.
      const left = query.odd ? 1 : 0;
      return (row) => (mvs[row] ?? 0) % 2 === left;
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

  /** Which parts a search reads beyond the cards, the names it spells out where it must find them all, joined as one, and what it names that the file has none of. */
  const asks = (
    query: Query
  ): { text: boolean; more: boolean; named: string[]; unknown: string[] } => {
    const nothing = { text: false, more: false, named: [], unknown: [] };
    if (query.kind === "text") {
      return { ...nothing, text: true };
    }
    if (query.kind === "name") {
      return { ...nothing, named: [query.text] };
    }
    if (query.kind === "not") {
      return { ...asks(query.of), named: [] };
    }
    if (query.kind === "and" || query.kind === "or") {
      const of = query.of.map(asks);
      return {
        text: of.some((one) => one.text),
        more: of.some((one) => one.more),
        // Names it may find either of say nothing of which card is meant.
        named: query.kind === "and" ? of.flatMap((one) => one.named) : [],
        unknown: of.flatMap((one) => one.unknown)
      };
    }
    if (query.kind === "is") {
      return {
        ...nothing,
        text: readsText(query.what),
        more: readsMore(query.what)
      };
    }
    if (query.kind === "set" && more !== undefined) {
      return {
        ...nothing,
        more: true,
        unknown: everything().sets.has(query.code)
          ? []
          : [
              `No card here was printed in a set whose code is \`${query.code}\`.`
            ]
      };
    }
    if (query.kind === "keyword" && more !== undefined) {
      return {
        ...nothing,
        more: true,
        unknown: everything().keywords.has(query.text)
          ? []
          : [
              `\`${query.text}\` is not a keyword ability any card here has: write it whole, as in \`kw:flying\` or \`kw:"first strike"\`.`
            ]
      };
    }
    return {
      ...nothing,
      more:
        query.kind === "stat" ||
        query.kind === "keyword" ||
        query.kind === "produces" ||
        query.kind === "game" ||
        query.kind === "set" ||
        query.kind === "year"
    };
  };

  // Counted the first time they are asked for: a search does not need them, and what completes one does.
  let words: string[] | undefined;
  let abilities: string[] | undefined;
  const typeWords = (): string[] =>
    byCount(
      typed.flatMap((line) =>
        [...new Set(line.split(/[\s—/]+/u))].filter((word) => word !== "")
      )
    );

  const reads: CardSearch = {
    cards: count,
    formats,
    get types() {
      words ??= typeWords();
      return words;
    },
    get keywords() {
      abilities ??= byCount(
        (more?.keywords ?? []).flatMap((line) =>
          line === "" ? [] : line.split(",")
        )
      );
      return abilities;
    },
    search: (written, options = {}) => {
      const parsed = parseQuery(written, formats, normalizeName);
      const also = parseQuery(options.within ?? "", formats, normalizeName);
      // One run of terms, what was typed before what it is searched within: each is already "all of these" unless it is an `or`, and said back in words the search then reads as one sentence, in the order a person thinks of it.
      const both = [parsed.query, also.query].flatMap((one) =>
        one.kind === "all" ? [] : one.kind === "and" ? one.of : [one]
      );
      const [only = parsed.query] = both;
      const query: Query = both.length > 1 ? { kind: "and", of: both } : only;
      const sort = parsed.sort ?? options.sort ?? "rank";
      // What each card is ordered by, for the orders the `more` part holds: nothing for a card with no year, or no such number.
      const measured =
        sort === "released"
          ? (row: number): number | undefined => {
              const year = more?.year[row] ?? "";
              return year === "" ? undefined : Number(year);
            }
          : sort === "power" || sort === "toughness"
            ? (row: number): number | undefined => {
                const held = numbers(more?.[sort][row] ?? "");
                return held.length === 0 ? undefined : Math.max(...held);
              }
            : undefined;
      const descending =
        parsed.descending ?? options.descending ?? FALLING.includes(sort);
      const asked = asks(query);
      // The name the card is meant by is the one typed, whatever the filters name.
      const { named } = asks(parsed.query);
      const problems = [...parsed.problems, ...also.problems, ...asked.unknown];
      if (asked.text && text === undefined) {
        return { query, rows: [], problems, apart: 0, needs: "text" };
      }
      if ((asked.more || measured !== undefined) && more === undefined) {
        return { query, rows: [], problems, apart: 0, needs: "more" };
      }
      const answers = test(query);
      let found = answers;
      if (options.among !== undefined) {
        // A name a card has to the letter is that card; any other is the cards it is the name of once case, accents and punctuation are left out of it, which two cards' names may be.
        const exact = rowsOfNames();
        const listed = new Set<number>();
        const loose = new Set<string>();
        for (const name of options.among) {
          const its = exact.get(name);
          if (its === undefined) {
            // A name with no letters to compare, as one in another alphabet has none, is no card's: not the one whose name is a blank to fill in.
            const plainly = normalizeName(name);
            if (plainly !== "") {
              loose.add(plainly);
            }
          } else {
            for (const row of its) {
              listed.add(row);
            }
          }
        }
        const compared = plainNames();
        const faces = frontNames();
        found = (row): boolean =>
          (listed.has(row) ||
            (loose.size > 0 &&
              (loose.has(compared[row] ?? "") ||
                (faces[row] !== "" && loose.has(faces[row] ?? ""))))) &&
          answers(row);
      }
      const order =
        sort === "rank" || measured !== undefined ? ranked : undefined;
      // A card no deck holds is found only by a search that says so (`include:extras`) or asks for its type (`t:plane`) by a whole word of it: otherwise every search by colour or mana value would be led by schemes and planes, and so would a type half typed (`t:a`, on the way to `t:artifact`).
      const extras = parsed.extras === true || also.extras === true;
      const wanted = typesAsked(query);
      const hits: number[] = [];
      let left = 0;
      for (let at = 0; at < count; at++) {
        const row = order?.[at] ?? at;
        if (found(row)) {
          if (
            apart[row] === 0 ||
            extras ||
            wanted.some((type) => hasWhole(typed[row] ?? "", type))
          ) {
            hits.push(row);
          } else {
            left += 1;
          }
        }
      }
      if (sort === "mv") {
        hits.sort((a, b) => (mvs[a] ?? 0) - (mvs[b] ?? 0) || a - b);
      } else if (sort === "color") {
        hits.sort(
          (a, b) => shade(colors[a] ?? 0) - shade(colors[b] ?? 0) || a - b
        );
      } else if (sort === "rank" && named.length > 0) {
        // The card the words spell, before the rest: `opt` is Opt before it is Optimistic Scavenger, and `fire` is Fire // Ice before it is Mossfire Valley, since a card of two faces is called by one of them as often as by both. No further than that: of the cards whose names start with `bolt`, none is the Lightning Bolt most decks mean.
        const spelt = named.join(" ");
        const compared = plainNames();
        const halves = faceNames();
        const spells = (row: number): boolean =>
          compared[row] === spelt || (halves[row]?.includes(spelt) ?? false);
        // A sort keeps the order of those it finds alike, which is the order of their ranks.
        hits.sort((a, b) => Number(spells(b)) - Number(spells(a)));
      }
      if (measured !== undefined) {
        // In the direction asked for and not turned round after: a sort keeps the order of those it finds alike, which is the order of their ranks, and what has nothing to be ordered by is last either way.
        const way = descending ? -1 : 1;
        const at = new Map(hits.map((row) => [row, measured(row)]));
        hits.sort((a, b) => {
          const [one, other] = [at.get(a), at.get(b)];
          return one === undefined || other === undefined
            ? Number(one === undefined) - Number(other === undefined)
            : way * (one - other);
        });
      } else if (descending) {
        hits.reverse();
      }
      return { query, rows: hits, problems, apart: left };
    },
    respell: (sent, given = {}) => {
      // The list's names are read once here, for however many spellings are tried: one given as something read once would be empty for the second.
      const options =
        given.among === undefined
          ? given
          : { ...given, among: [...given.among] };
      const asked = reads.search(sent, options);
      if (asked.rows.length > 0 || asked.needs !== undefined) {
        return undefined;
      }
      // What its terms ask for first, where one is a slip from a type, a keyword ability or another value of a list (`t:gobiln`): those are few and sure, and with them put right the search may find its cards as it is. Where it does not, its names are spelt again with them put right.
      const written = mendQuery(sent, reads);
      if (written !== sent && reads.search(written, options).rows.length > 0) {
        return written;
      }
      const named = [
        ...new Set(nameWords(parseQuery(written, formats, normalizeName).query))
      ];
      if (named.length === 0) {
        return undefined;
      }
      const compared = plainNames();
      // A word no card's name has is a slip for certain, and is spelt again whatever else is; where every word is in some name and no name has them all, any one of them may be the slip. More than two words no name has is not a name typed in a hurry.
      const unknown = named.filter(
        (word) => !compared.some((name) => name.includes(word))
      );
      if (unknown.length > 2) {
        return undefined;
      }
      // Words some card's name has together are spelt as a card spells them: the search found nothing for what else it asks, or among the cards it was kept to, and another card's name is not what was meant.
      if (
        unknown.length === 0 &&
        compared.some((name) => named.every((word) => name.includes(word)))
      ) {
        return undefined;
      }
      const [first, second] = unknown.map((word) =>
        near(word).map((one) => ({ ...one, of: word }))
      );
      const ways =
        first === undefined
          ? named.flatMap((word) =>
              near(word).map((one) => [{ ...one, of: word }])
            )
          : second === undefined
            ? first.map((one) => [one])
            : first.flatMap((one) => second.map((other) => [one, other]));
      for (const way of ways
        .toSorted(
          (a, b) =>
            slipsOf(a, "away") - slipsOf(b, "away") ||
            slipsOf(a, "place") - slipsOf(b, "place")
        )
        .slice(0, TRIES)) {
        const swaps = new Map(way.map(({ of, to }) => [of, to]));
        const again = written
          .split(/(?<gap>\s+)/u)
          .map((piece) =>
            BARE.test(piece)
              ? (swaps.get(normalizeName(piece)) ?? piece)
              : piece
          )
          .join("");
        // A word written where it is not spelt again (in quotation marks, after a keyword) leaves the search as it was, which found nothing.
        if (again !== written && reads.search(again, options).rows.length > 0) {
          return again;
        }
      }
      return undefined;
    },
    card: (row) => {
      if (!Number.isInteger(row) || row < 0 || row >= count) {
        throw new RangeError(`The search file has no row ${row}`);
      }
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
        ...(ids === undefined ? {} : { id: idAt(ids, row) }),
        ...(oracles === undefined ? {} : { oracle: idAt(oracles, row) })
      };
    },
    standing: (row, format) =>
      formats.includes(format)
        ? (legal[row]?.charAt(formats.indexOf(format)) ?? "n")
        : "n"
  };
  return reads;
};
