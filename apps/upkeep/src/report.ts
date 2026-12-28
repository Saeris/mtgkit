// A deck's report, in the manner of Lighthouse's for a web page: parts that each ask one question of the deck, each a list of checks, each check a score from nothing to one with what was found and, where it is short, what would put it right. A part's score is its checks' by their weights, and the deck's is the mean of its parts'. A check is only ever held against something that can be named (a study's figures, a format's rules, plain counting), and says what: a score with nothing behind it would tell a deck's builder to change a deck that is right.
//
// It is worked out from what a page already has, the rows of the deck's view and what each format says of it, so the deck's page and its editor say the same of the same deck with nothing asked of a server.
import type { Board, Row } from "@mtgkit/decklist-tile/decks";
import { formats as known } from "@mtgkit/formats";
import type { Legality } from "./legality.ts";
import { between, ENOUGH, manaOf } from "./mana.ts";

export type Part = "mana" | "format";

/** How a score reads, as Lighthouse's do: 90 and over, 50 and over, and under that. */
export type Band = "good" | "fair" | "poor";

/** How a check came out: by its score as a band is, or a note, which is said and scores nothing. */
export type Status = "pass" | "warning" | "error" | "note";

export interface Check {
  id: string;
  title: string;
  status: Status;
  /** From 0 to 1, and nothing for a note. */
  score?: number;
  /** How much it counts in its part. */
  weight: number;
  /** What was found, in words. */
  finding: string;
  /** The symbols of a cost the finding names, to be drawn after it. */
  cost?: string[];
  /** What would put it right, where it is short. */
  fix?: string;
}

export interface Scored {
  part: Part;
  title: string;
  /** The question the part asks of the deck. */
  question: string;
  /** From 0 to 100. */
  score: number;
  band: Band;
  checks: Check[];
}

export interface Report {
  score: number;
  band: Band;
  parts: Scored[];
}

export const bandOf = (score: number): Band => {
  if (score >= 90) {
    return "good";
  }
  return score >= 50 ? "fair" : "poor";
};

const statusOf = (score: number): Status => {
  const band = bandOf(score * 100);
  if (band === "good") {
    return "pass";
  }
  return band === "fair" ? "warning" : "error";
};

const scored = (
  check: Omit<Check, "status" | "score" | "fix">,
  score: number,
  fix: string
): Check => {
  const status = statusOf(score);
  return { ...check, score, status, ...(status === "pass" ? {} : { fix }) };
};

const colours: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colourless"
};

const count = (rows: readonly Row[]): number =>
  rows.reduce((total, { quantity }) => total + quantity, 0);

const plural = (many: number, one: string): string =>
  `${many} ${one}${many === 1 ? "" : "s"}`;

/** Whether the deck's mana can cast its spells, by Frank Karsten's figures (src/mana.ts). Nothing of a deck with a card that is not known. */
const manaChecks = (boards: readonly Board[]): Check[] => {
  const mana = manaOf(boards);
  if (mana === undefined) {
    return [];
  }
  const { lands, sources, draws } = mana;
  const apart = Math.max(1, Math.round(Math.abs(lands.have - lands.want)));
  return [
    scored(
      {
        id: "lands",
        title: "Lands",
        weight: 3,
        finding: `${lands.have} lands, where about ${lands.want} suit spells that average ${lands.average} mana${
          lands.cheap > 0
            ? ` with ${lands.cheap} cheap ${lands.cheap === 1 ? "way" : "ways"} to draw or ramp`
            : ""
        }.`
      },
      lands.score,
      lands.have < lands.want
        ? `Add about ${plural(apart, "land")}, or swap costly spells for cheaper ones.`
        : `Cut about ${plural(apart, "land")} for spells, or play spells that have a use for the mana.`
    ),
    ...sources.map(({ colour, score, have, want, spell, cost }) =>
      scored(
        {
          id: `sources-${colour}`,
          title: `${colours[colour]?.replace(/^./u, (first) => first.toUpperCase())} sources`,
          weight: 2,
          finding: `${have} of ${want} for ${spell}`,
          cost
        },
        score,
        `Have ${plural(Math.ceil(want - have), "more land")} make ${colours[colour]} mana, as a land of two colours does for both, or play fewer spells that ask as much of it as ${spell} does.`
      )
    ),
    {
      id: "draws",
      title: "First turns",
      status: "note",
      weight: 0,
      finding: `A first seven has two to four lands ${draws.keep} times in 100. Going first, the third land is on time ${draws.third} times in 100, and the fourth ${draws.fourth}.`
    }
  ];
};

// What keeps a deck out of a format, in a line or two: its shape as the format says it, and its cards by the first of them.
const kinds: Partial<Record<Legality["faults"][number]["code"], string>> = {
  "unexpected-commander": "named as a commander",
  "not-a-commander": "cannot be a commander",
  "colour-identity": "outside the commander's colours",
  "unknown-card": "not known to Scryfall",
  "not-legal": "not in the format",
  banned: "banned",
  restricted: "restricted to one",
  "too-many-copies": "too many copies"
};
const toPutRight = ({ shape, faults }: Legality): string =>
  [
    ...shape,
    ...faults.map(
      ({ code, cards, more }) =>
        `${[...cards, ...(more > 0 ? [`${more} more`] : [])].join(", ")}: ${kinds[code] ?? code}.`
    )
  ].join(" ");

// The chance, in a hundred, that a card a deck of so many cards has four of is in its first seven.
const fourOf = (cards: number): number => between(cards, 4, 7, 1, 4);

const listed = (names: readonly string[]): string =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Whether the deck can be played, and is built to a format's shape (src/legality.ts, by @mtgkit/formats). */
const formatChecks = (
  boards: readonly Board[],
  formats: readonly Legality[],
  built: string | undefined
): Check[] => {
  const board = (key: string): Row[] =>
    boards.find((one) => one.key === key)?.rows ?? [];
  const cards = count(board("mainboard"));
  const checks: Check[] = [];
  const legal = formats.filter((format) => format.legal);
  // The format the deck is read as a deck of: the one it is being built for where that is known, and otherwise the one the fewest things keep it out of, which is the first it is legal in where it is legal in any.
  const read =
    formats.find(({ format }) => format === built) ??
    formats.toSorted((a, b) => a.count - b.count)[0];
  if (read !== undefined) {
    const named = built !== undefined && read.format === built;
    checks.push(
      scored(
        {
          id: "legal",
          title: "Legal to play",
          weight: 3,
          finding: read.legal
            ? `Legal in ${named ? read.name : listed(legal.map(({ name }) => name))}.`
            : `Not legal in ${named ? read.name : "any format"}${
                named ? "" : `. ${read.name} is the nearest`
              }: ${read.count} to put right.`
        },
        read.legal ? 1 : 0,
        toPutRight(read)
      )
    );
  }
  const rules = known.find(({ key }) => key === read?.format);
  // A deck with a commander is of one size exactly, which its format says of it; a deck with none can be any size from its format's least.
  if (rules !== undefined && !rules.commander && cards >= rules.size) {
    const over = cards - rules.size;
    checks.push(
      scored(
        {
          id: "size",
          title: "Deck size",
          weight: 1,
          finding:
            over === 0
              ? `${cards} cards, the fewest it can have.`
              : `${cards} cards, ${over} more than it has to have.`
        },
        Math.max(0, 1 - 0.15 * over),
        `Cut ${plural(over, "card")}: each one over ${rules.size} makes every other card a little rarer. A card the deck has four of is in a first seven ${fourOf(rules.size)} times in 100 at ${rules.size} cards, and ${fourOf(cards)} at ${cards}.`
      )
    );
    const side = count(board("sideboard")) + count(board("companion"));
    if (side === 0) {
      checks.push({
        id: "sideboard",
        title: "Sideboard",
        status: "note",
        weight: 0,
        finding: `None. A match of three games is played with up to ${rules.sideboard}.`
      });
    } else if (side <= rules.sideboard) {
      const room = rules.sideboard - side;
      checks.push(
        scored(
          {
            id: "sideboard",
            title: "Sideboard",
            weight: 1,
            finding:
              room === 0
                ? `${side} cards, all it can have.`
                : `${side} of the ${rules.sideboard} cards it can have.`
          },
          room === 0 ? 1 : 0.7,
          `Add ${plural(room, "more card")}: every one is an answer you could bring in after the first game.`
        )
      );
    }
  }
  return checks;
};

const parts: ReadonlyArray<Pick<Scored, "part" | "title" | "question">> = [
  { part: "mana", title: "Mana", question: "Can its mana cast its spells?" },
  {
    part: "format",
    title: "Format",
    question: "Can it be played, and is it built to its format's shape?"
  }
];

/**
 * What is said of a deck, part by part, and its score. Nothing of a deck with fewer than {@link ENOUGH} cards in its main deck: of a deck barely begun every figure would be wrong.
 *
 * `formats` is what each format says of the deck, and `built` the format it is being built for, where a page knows one.
 */
export const reportOf = (
  boards: readonly Board[],
  formats: readonly Legality[],
  built?: string
): Report | undefined => {
  const main = boards.find(({ key }) => key === "mainboard")?.rows ?? [];
  if (count(main) < ENOUGH) {
    return undefined;
  }
  const checks: Record<Part, Check[]> = {
    mana: manaChecks(boards),
    format: formatChecks(boards, formats, built)
  };
  const marked = parts.flatMap((part): Scored[] => {
    const all = checks[part.part];
    const weight = all.reduce((sum, check) => sum + check.weight, 0);
    if (weight === 0) {
      return [];
    }
    const score = Math.round(
      (100 *
        all.reduce(
          (sum, check) => sum + (check.score ?? 0) * check.weight,
          0
        )) /
        weight
    );
    return [{ ...part, score, band: bandOf(score), checks: all }];
  });
  if (marked.length === 0) {
    return undefined;
  }
  const score = Math.round(
    marked.reduce((sum, part) => sum + part.score, 0) / marked.length
  );
  return { score, band: bandOf(score), parts: marked };
};
