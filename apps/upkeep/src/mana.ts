// Whether a deck's mana can cast its spells: how many lands it has against how many its costs ask for, and how many sources of each colour it has against how many its most demanding spell of that colour asks for. Both are Frank Karsten's figures, from two articles of 2022, read from the articles themselves on 26 December 2026:
//
// - "How Many Lands Do You Need in Your Deck? An Updated Analysis" (LANDS_ARTICLE): a regression over 95,143 winning tournament decks, which gives the lands a deck has from the average mana value of its spells and the number of its cheap ways to draw cards or make mana.
// - "How Many Sources Do You Need to Consistently Cast Your Spells? A 2022 Update" (SOURCES_ARTICLE): a simulation, which gives the sources of a colour that cast a spell on the turn it can first be cast, on the play, 90 times in 100 for a spell of one mana and one more in 100 for each mana more, in the games that have the lands for it.
//
// They are rules of thumb and say so themselves: each check is said with what it was worked out from, so that whoever reads it can judge whether their deck is the exception. It is worked out from a deck's view (the rows a page already has), so the deck's page and its editor say the same of the same deck with nothing asked of a server.
import type { Board, Row } from "@mtgkit/decklist-tile/decks";

export const LANDS_ARTICLE =
  "https://www.tcgplayer.com/content/article/How-Many-Lands-Do-You-Need-in-Your-Deck-An-Updated-Analysis/cd1c1a24-d439-4a8e-b369-b936edb0b38a/";
export const SOURCES_ARTICLE =
  "https://www.tcgplayer.com/content/article/How-Many-Sources-Do-You-Need-to-Consistently-Cast-Your-Spells-A-2022-Update/dc23a7d2-0a16-4c0b-ad36-586fcca03ad8/";

/** How a check came out: as asked, a little off, or far enough off to be worth a look. */
export type Verdict = "fine" | "close" | "off";

/** The fewest cards a main deck has before anything is said of its mana: of a deck barely begun, every figure would be wrong. */
export const ENOUGH = 40;

// The deck sizes the sources article has a column for, in the order of its table's columns, and the lands it assumes a deck of each has.
const SIZES = [60, 80, 99, 40] as const;
type Size = (typeof SIZES)[number];
const ASSUMED: Record<Size, number> = { 40: 17, 60: 25, 80: 35, 99: 41 };

// The article's table, row for row as it is printed: a cost, where C is one mana of the colour, and the sources of that colour a deck of 60, 80, 99 and 40 cards wants for it.
const TABLE: ReadonlyArray<readonly [string, number, number, number, number]> =
  [
    ["5C", 9, 12, 14, 6],
    ["4C", 9, 14, 15, 6],
    ["3C", 10, 15, 16, 7],
    ["2C", 12, 16, 18, 8],
    ["5CC", 12, 17, 20, 8],
    ["1C", 13, 18, 19, 9],
    ["4CC", 13, 19, 22, 9],
    ["C", 14, 19, 19, 9],
    ["3CC", 15, 20, 23, 10],
    ["4CCC", 16, 22, 26, 10],
    ["2CC", 16, 23, 26, 11],
    ["3CCC", 17, 24, 28, 11],
    ["1CC", 18, 25, 28, 12],
    ["2CCC", 19, 26, 30, 13],
    ["CC", 21, 28, 30, 14],
    ["1CCC", 21, 29, 33, 14],
    ["1CCCC", 22, 31, 36, 15],
    ["CCC", 23, 32, 36, 16],
    ["CCCC", 24, 34, 39, 17]
  ];
// The most other mana the table has a row for, by how many of the colour a cost has. A cost with more of either is read as the nearest row there is, which asks for a little more than the cost would.
const MOST_OTHER = [5, 5, 4, 1];

/** The sources of a colour the table asks for a cost with `pips` of it and `other` mana besides, in a deck of the column's size. */
export const tableOf = (pips: number, other: number, size: Size): number => {
  const most = Math.min(pips, MOST_OTHER.length);
  const rest = Math.min(other, MOST_OTHER[most - 1] ?? 0);
  const row = TABLE.find(
    ([cost]) => cost === `${rest === 0 ? "" : rest}${"C".repeat(most)}`
  );
  const [, ...wants] = row ?? [""];
  return wants[SIZES.indexOf(size)] ?? 0;
};

/** The column of the table a deck is read in: Commander's where it has a commander, since that column has the format's free mulligan and first draw in it, and otherwise the size nearest the deck's. */
export const sizeOf = (cards: number, commander: boolean): Size => {
  if (commander || cards >= 90) {
    return 99;
  }
  if (cards <= 50) {
    return 40;
  }
  return cards <= 70 ? 60 : 80;
};

const COLOURS = ["W", "U", "B", "R", "G", "C"];
// The basic land types a land that searches for one names, and the colour each makes.
const BASICS: ReadonlyArray<readonly [string, string]> = [
  ["plains", "W"],
  ["island", "U"],
  ["swamp", "B"],
  ["mountain", "R"],
  ["forest", "G"]
];

const isLand = ({ group }: Row): boolean => group === "Lands";
const textOf = ({ card }: Row): string =>
  (card?.faces ?? [])
    .map(({ text }) => text)
    .join("\n")
    .toLowerCase();

/** Whether a row is a spell with a land on its back that is played as either (Kazandu Mammoth, Emeria's Call): not a card that turns into a land, which says so on its front. */
const isEither = (row: Row): boolean => {
  const [front, back] = row.card?.faces ?? [];
  return (
    !isLand(row) &&
    front !== undefined &&
    back !== undefined &&
    back.type.includes("Land") &&
    !front.text.toLowerCase().includes("transform")
  );
};

// How much of a land such a card is when the lands are counted, as the lands article's regression found, and how much of a source of its colour, as the sources article reckons: it is played as a land in just the games that are short of that colour.
const AS_LAND = { mythic: 0.74, other: 0.38 };
const AS_SOURCE = { mythic: 1, other: 0.8 };
const either = ({ rarity }: Row): "mythic" | "other" =>
  rarity === "mythic" ? "mythic" : "other";

const count = (
  rows: readonly Row[],
  each: (row: Row) => number = () => 1
): number => rows.reduce((total, row) => total + row.quantity * each(row), 0);

/**
 * Whether a card is one of the lands article's cheap ways to draw a card or make mana, each of which a deck plays a little over a quarter of a land fewer for. The definition is the article's own, words and all, since the figure was fitted to decks counted by it: a card that looks like one and is not counted here was not counted there.
 */
export const isCheap = (row: Row): boolean => {
  // Not a spell with a land on its back, which the article counts as part of a land and names among the cards it leaves out (Tangled Florahedron).
  if (isLand(row) || isEither(row) || row.card === undefined) {
    return false;
  }
  const text = textOf(row);
  const has = (...words: string[]): boolean =>
    words.every((word) => text.includes(word));
  const any = (...words: string[]): boolean =>
    words.some((word) => text.includes(word));
  // A spell that cycles for one mana, whatever it costs to cast.
  if (
    /(?:^|[^a-z])cycling \{(?:1|[wubrgc](?:\/[wubrgp])?)\}(?!\{)/u.test(text)
  ) {
    return true;
  }
  if (row.manaValue > 2) {
    return false;
  }
  const creature = (row.card.faces[0]?.type ?? "").includes("Creature");
  const draws =
    any(
      "draw a card",
      "draw two cards",
      "draw three cards",
      "draws cards",
      "draws two cards",
      "draws three cards"
    ) &&
    !any("{4}", "blood token", "investigate") &&
    (!creature || has("when", "enters"));
  const digs =
    !creature &&
    has("look", "library", "put", "your hand") &&
    !any("pay ", "pays");
  const adds =
    has("add ") &&
    !any("add its ability", "add a lore counter") &&
    !(creature && has("dies"));
  const finds =
    has("search", "your library") && any("land", "basic") && !has("sacrifice");
  return (
    draws ||
    digs ||
    adds ||
    finds ||
    has("enchanted land is tapped", "adds an additional") ||
    has("put a creature card with", "from your hand onto the battlefield")
  );
};

/** What is said of a deck's lands. */
export interface Lands {
  verdict: Verdict;
  /** How near what is asked, from 0 to 1, for a report that scores it (src/report.ts): 1 where the verdict is fine, down to a half where it is close, and under that where it is off. */
  score: number;
  /** The lands the deck has, a spell with a land on its back counted as part of one. */
  have: number;
  /** The lands the formula gives a deck of its size, its costs and its cheap spells. */
  want: number;
  /** The average mana value of the deck's spells. */
  average: number;
  /** How many cheap ways to draw a card or make mana the deck has. */
  cheap: number;
}

/** What is said of a colour's sources. */
export interface Sources {
  /** The colour's letter, `C` for colourless mana that a cost asks for by name. */
  colour: string;
  verdict: Verdict;
  /** As a deck's lands are scored. */
  score: number;
  /** The sources of the colour the deck has for the spell named, a part of one for what is less sure than a land. */
  have: number;
  /** The sources the table asks for that spell. */
  want: number;
  /** The spell that asks for the most against what the deck has for it, and its cost's symbols. */
  spell: string;
  cost: string[];
}

/** How a first hand of seven and the turns after it go, by the lands alone, with no mulligan taken. */
export interface Draws {
  /** The chance, in a hundred, that seven cards have two, three or four lands. */
  keep: number;
  /** The chance, in a hundred, of a third land by the third turn and a fourth by the fourth, for whoever plays first. */
  third: number;
  fourth: number;
}

export interface Mana {
  /** The deck size the figures are read for. */
  size: Size;
  lands: Lands;
  sources: Sources[];
  draws: Draws;
}

// The chance of `wanted` or more of the `good` cards among `drawn` from `cards`: each way of drawing so many, over every way of drawing.
const choose = (n: number, k: number): number => {
  if (k < 0 || k > n) {
    return 0;
  }
  let ways = 1;
  for (let at = 1; at <= k; at += 1) {
    ways = (ways * (n - k + at)) / at;
  }
  return ways;
};
const exactly = (
  cards: number,
  good: number,
  drawn: number,
  k: number
): number =>
  (choose(good, k) * choose(cards - good, drawn - k)) / choose(cards, drawn);
/** The chance, in a hundred, of `from` to `to` of the `good` cards among `drawn` from `cards`. */
export const between = (
  cards: number,
  good: number,
  drawn: number,
  from: number,
  to: number
): number => {
  let chance = 0;
  for (let k = from; k <= Math.min(to, drawn); k += 1) {
    chance += exactly(cards, good, drawn, k);
  }
  return Math.round(chance * 100);
};

const verdictOf = (short: number, near: number): Verdict => {
  if (short <= 0) {
    return "fine";
  }
  return short <= near ? "close" : "off";
};

// The same in a number: whole while nothing is short, a half at the far end of close, and nothing at twice that.
const scoreOf = (short: number, near: number): number =>
  Math.max(0, Math.min(1, 1 - short / (2 * near)));

// What one cost asks of each colour: how many of its symbols are that colour's alone, and what the whole of it comes to. A symbol that can be paid two ways (`{U/R}`, `{2/U}`, `{U/P}`) asks for no one colour, and is counted as mana of any; an X is counted as one, since a spell cast for nothing is not what its colours are wanted for.
const asked = (
  cost: readonly string[]
): { value: number; pips: Map<string, number> } => {
  const pips = new Map<string, number>();
  let value = 0;
  for (const symbol of cost) {
    const [first = "", second] = symbol.slice(1, -1).split("/");
    const generic = Number(first);
    if (second === undefined && COLOURS.includes(first)) {
      pips.set(first, (pips.get(first) ?? 0) + 1);
    }
    value += Number.isNaN(generic) ? 1 : generic;
  }
  return { value, pips };
};

/**
 * What a deck's mana is against what its spells ask of it, from the boards of its view. Nothing is said of a deck with fewer than {@link ENOUGH} cards in its main deck, or of one whose cards are not known.
 */
export const manaOf = (boards: readonly Board[]): Mana | undefined => {
  const board = (key: string): Row[] =>
    boards.find((one) => one.key === key)?.rows ?? [];
  const main = board("mainboard");
  const commanders = board("commander");
  const cards = count(main);
  if (cards < ENOUGH || main.some(({ card }) => card === undefined)) {
    return undefined;
  }
  const size = sizeOf(cards, commanders.length > 0);
  const pure = main.filter(isLand);
  const eithers = main.filter(isEither);
  const spells = main.filter((row) => !isLand(row));

  // The lands.
  const have = count(pure) + count(eithers, (row) => AS_LAND[either(row)]);
  const average =
    spells.length === 0
      ? 0
      : count(spells, (row) => row.manaValue) / count(spells);
  const cheap = count(main.filter(isCheap));
  // The article's formula for sixty cards, and its own for Commander, which takes off what the format's free mulligan and first draw are worth. Each is for a deck of its size, and is scaled to this one's as the article scales sixty cards to eighty: all of it but the cheap spells, each of which is worth the same part of a land in any deck.
  const want =
    commanders.length > 0
      ? (cards / 99) * (31.42 + 3.13 * average) - 0.28 * cheap
      : (cards / 60) *
          (19.59 + 1.9 * average + (board("companion").length > 0 ? 0.27 : 0)) -
        0.28 * cheap;
  // The formula is right to within about three lands for most of the decks it was fitted to (a root mean square error of 2.75, in sixty cards), so a deck is not said to be off for less than that.
  const near = (2 * cards) / 60;
  const lands: Lands = {
    verdict: verdictOf(Math.abs(have - want) - near, near),
    score: scoreOf(Math.abs(have - want) - near, near),
    have: Math.round(have * 10) / 10,
    want: Math.round(want),
    average: Math.round(average * 100) / 100,
    cheap
  };

  // The sources. A land is one of every colour it makes, and of every colour of the lands it can search for: a basic land type it names, or any basic land of the deck's where it says a basic land. What is not a land is part of a source, and only for a spell that costs more than it does, since it has to be cast first: a creature half, as it may not live, and an artifact three quarters.
  const basics = new Set(
    pure
      .filter(({ card }) => (card?.faces[0]?.type ?? "").includes("Basic"))
      .flatMap(({ makes = [] }) => makes)
  );
  const finds = (row: Row): string[] => {
    const text = textOf(row);
    if (!text.includes("search your library for")) {
      return [];
    }
    return [
      ...BASICS.filter(([type]) => text.includes(type)).map(([, c]) => c),
      ...(text.includes("basic land card") ? basics : [])
    ];
  };
  const makes = (row: Row, colour: string): boolean =>
    (row.makes ?? []).includes(colour) ||
    (isLand(row) && finds(row).includes(colour));
  const sourcesFor = (colour: string, value: number): number =>
    count(main, (row) => {
      if (!makes(row, colour)) {
        return 0;
      }
      if (isLand(row)) {
        return 1;
      }
      if (isEither(row)) {
        return AS_SOURCE[either(row)];
      }
      if (row.manaValue >= value) {
        return 0;
      }
      if (row.group === "Creatures") {
        return 0.5;
      }
      return row.group === "Artifacts" ? 0.75 : 0;
    });
  // The table is for a deck with about the lands it assumes. Of one with far fewer or far more, the article says it is nearer the truth that the same share of its lands should make the colour.
  const share = have / ASSUMED[size];
  const scaled = (table: number): number =>
    share < 22 / 25 || share > 28 / 25 ? Math.round(table * share) : table;
  const sources = COLOURS.flatMap((colour): Sources[] => {
    let most: (Sources & { short: number }) | undefined;
    for (const row of [...commanders, ...spells]) {
      for (const cost of row.costs) {
        const { value, pips } = asked(cost);
        const mine = pips.get(colour) ?? 0;
        if (mine > 0) {
          // A spell of two colours needs both at once, which is less likely than either: the article asks one more source of each for it.
          const wanted =
            scaled(tableOf(mine, value - mine, size)) + (pips.size > 1 ? 1 : 0);
          const had = sourcesFor(colour, value);
          const short = wanted - had;
          if (
            most === undefined ||
            short > most.short ||
            (short === most.short && wanted > most.want)
          ) {
            most = {
              colour,
              verdict: verdictOf(short, 2),
              score: scoreOf(short, 2),
              have: Math.round(had * 10) / 10,
              want: wanted,
              spell: row.name,
              cost: [...cost],
              short
            };
          }
        }
      }
    }
    if (most === undefined) {
      return [];
    }
    const { short: _, ...said } = most;
    return [said];
  });

  // The draws, by the lands alone, each land a whole one. A Commander game's first player draws on the first turn, as nobody else's does.
  const whole = Math.round(have);
  const seen = commanders.length > 0 ? 8 : 7;
  return {
    size,
    lands,
    sources,
    draws: {
      keep: between(cards, whole, 7, 2, 4),
      third: between(cards, whole, seen + 2, 3, seen + 2),
      fourth: between(cards, whole, seen + 3, 4, seen + 3)
    }
  };
};
