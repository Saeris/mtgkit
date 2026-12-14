// The lines of an import that name a card Scryfall's data does not have, and why, for the person to fix before anything is saved. Such a line used to be saved as a card known only by what the line said (`slotOf`, in @mtgkit/arena), which no app can show: a typing slip, a set code that is no set's, a printing that does not exist. A line is one of these exactly when the import would have saved it that way, since both ask `findCard` of the same catalogue. A name written otherwise than Scryfall writes it (in another case, without its accents, a slip away) is matched by the page against every card's (src/names.ts) as it is typed, and the card the page read it as is sent with the text (`resolutions`), for the import to take for the line while the line still says what was read (`resolved`). Without them, the import reads a name only in another case, against the cards it found.
import { parseLine, type ArenaLine } from "@mtgkit/arena";
import {
  findCard,
  scryfallSet,
  type Catalogue,
  type Printing,
  type SetCode
} from "@mtgkit/arena/deck";
import type { NameMatch, NameMatcher } from "@mtgkit/scrykit/dataset";

const codes = ["unknown-card", "unknown-set", "unknown-printing"] as const;

/** A line an import is refused for, in the shape of the problems `lint` finds as the text is typed (`Problem`, from @mtgkit/arena), so that the form lists and marks both alike. Each is an error: nothing is saved while one is left. */
export interface Unknown {
  /** The line of the person's text, counting from 1. */
  line: number;
  severity: "error";
  /** Which kind: a name no card has; a set code that is no set's; a set and collector number that are no printing. */
  code: (typeof codes)[number];
  /** What is wrong, as a sentence that names its line, as `lint`'s do. */
  message: string;
}

/** A card line of the text, and where it is. */
export interface Unfound {
  at: number;
  card: ArenaLine;
}

/** The card lines of the text that the catalogue has no card for, counted as `lint` counts lines. The text is one `parseArena` read without an error, so every line `parseLine` reads as a card is one of the deck's. */
export const unfound = (text: string, catalogue: Catalogue): Unfound[] =>
  text.split("\n").flatMap((written, index) => {
    const card = parseLine(written.trim());
    return card === undefined || findCard(catalogue, card) !== undefined
      ? []
      : [{ at: index + 1, card }];
  });

const isSet = (sets: readonly SetCode[], arena: string): boolean => {
  const code = scryfallSet(sets, arena);
  return sets.some((set) => set.code === code);
};

/** The names of the lines that name a printing of a set Scryfall has, and that it does not have: the card may still be one it has under another number, which only asking for it by name can say. */
export const printingNames = (
  lines: readonly Unfound[],
  { sets }: Pick<Catalogue, "sets">
): string[] => [
  ...new Set(
    lines.flatMap(({ card: { name, set } }) =>
      set !== undefined && isSet(sets, set) ? [name] : []
    )
  )
];

/** What is said of a line that names no card: by the import that refuses it, and by the page that matches its name as it is typed. */
const noCard = (at: number, raw: string): string =>
  `Line ${at} names a card Scryfall does not have: "${raw}". Check the name, which is the card's English one.`;

// The name a card of the catalogue has that is this one, whatever its case: as Scryfall writes it, the whole name or a face's. Scryfall and the card index find a name in any case, where `findCard` takes it only as Scryfall writes it.
const named = (
  cards: readonly Printing[],
  name: string
): string | undefined => {
  const key = name.toLowerCase();
  return cards
    .flatMap((card) => [
      card.name,
      ...(card.card_faces ?? []).map((face) => face.name)
    ])
    .find((written) => written.toLowerCase() === key);
};

const describeOne = (
  { at, card: { raw, name, set, collectorNumber } }: Unfound,
  { sets, cards }: Catalogue
): Pick<Unknown, "code" | "message"> => {
  if (set === undefined || collectorNumber === undefined) {
    return { code: "unknown-card", message: noCard(at, raw) };
  }
  const known = named(cards, name);
  if (!isSet(sets, set)) {
    return {
      code: "unknown-set",
      message: `Line ${at} names a set Scryfall does not have, ${set}: "${raw}". Check the set code, which Arena writes in the brackets.`
    };
  }
  return {
    code: "unknown-printing",
    message:
      known === undefined
        ? `Line ${at} names a printing Scryfall does not have, number ${collectorNumber} of ${set}: "${raw}". Check the card's name and its number.`
        : `Line ${at} names ${known}, which Scryfall has, but not as number ${collectorNumber} of ${set}: "${raw}". Check the number.`
  };
};

/** What is wrong with each line, for the person. `catalogue` holds the cards the import found, with the cards it found by the names of the printings it did not (`printingNames`), so that a printing of a card Scryfall has is told from a card it does not have. */
export const describe = (
  lines: readonly Unfound[],
  catalogue: Catalogue
): Unknown[] =>
  lines.map((line) => ({
    line: line.at,
    severity: "error",
    ...describeOne(line, catalogue)
  }));

/** The errors an import is refused with, which Void's form gives the page as its field errors: one for the field, which says why nothing was saved, and one for each line, under `arena.<line>.<code>`. */
export const asErrors = (
  unknown: readonly Unknown[]
): Record<string, string> => {
  const one = unknown.length === 1;
  return {
    arena: `${one ? "One line names a card" : `${unknown.length} lines name cards`} that Scryfall does not have as ${one ? "it is" : "they are"} written, so nothing was saved. Fix ${one ? "it" : "them"} and save again.`,
    ...Object.fromEntries(
      unknown.map(({ line, code, message }) => [
        `arena.${line}.${code}`,
        message
      ])
    )
  };
};

const key = /^arena\.(?<line>[1-9]\d*)\.(?<code>[a-z-]+)$/u;
const isCode = (code: string | undefined): code is Unknown["code"] =>
  codes.some((known) => known === code);

/** The lines in the errors an import was refused with (`asErrors`). */
export const unknownIn = (
  errors: Readonly<Record<string, string>>
): Unknown[] =>
  Object.entries(errors).flatMap(([field, message]) => {
    const { line, code } = key.exec(field)?.groups ?? {};
    return isCode(code)
      ? [{ line: Number(line), severity: "error" as const, code, message }]
      : [];
  });

/** Where the name is in a card line as it was written, which the line's count, and its set and number if it has them, are around. */
export const nameIn = (
  written: string
): { start: number; end: number; name: string } | undefined => {
  const card = parseLine(written.trim());
  if (card === undefined) {
    return undefined;
  }
  // After the count, which is digits: a name may start with digits too, so it is looked for past them.
  const count = /^\s*\d+x?\s+/u.exec(written)?.[0].length ?? 0;
  const start = written.indexOf(card.name, count);
  return start === -1
    ? undefined
    : { start, end: start + card.name.length, name: card.name };
};

/** The text with the names of some of its lines replaced, by line, and everything else as it was. */
export const renamed = (
  text: string,
  names: ReadonlyMap<number, string>
): string =>
  text
    .split("\n")
    .map((written, index) => {
      const name = names.get(index + 1);
      const at = name === undefined ? undefined : nameIn(written);
      return name === undefined || at === undefined
        ? written
        : `${written.slice(0, at.start)}${name}${written.slice(at.end)}`;
    })
    .join("\n");

/**
/** The name each of the lines names as Scryfall writes it, by line, for the lines whose name a matcher reads as one card's (`clear`). A line whose name is near several, or no card's, is left out. */
export const renames = (
  lines: readonly Unfound[],
  matcher: NameMatcher
): Map<number, string> =>
  new Map(
    lines.flatMap(({ at, card: { name } }): Array<[number, string]> => {
      const found = matcher.match(name);
      return found.kind === "clear" ? [[at, found.name]] : [];
    })
  );

/** The card the page read a line's name as, sent with the text: the line, what it said when it was read, and the card's name as Scryfall writes it. */
export interface Resolution {
  line: number;
  written: string;
  name: string;
}

/** What the page sends with the text: for each line that names a card by its name alone, and by a name the matcher reads otherwise than it is written, the card it read it as: the one card it is, the card the person chose, or the nearest of the cards it could be, which the page warned it would be saved as. Nothing for part of a name, which only the person can make whole, or for a name not yet matched. `match` is the page's, as for `doubts`. */
export const resolutions = (
  text: string,
  match: (name: string) => NameMatch | undefined
): Resolution[] =>
  text.split("\n").flatMap((written, index): Resolution[] => {
    const card = parseLine(written.trim());
    if (card === undefined || card.set !== undefined) {
      return [];
    }
    const found = match(card.name);
    const name =
      found === undefined
        ? undefined
        : found.kind === "clear"
          ? found.name
          : found.kind === "ambiguous"
            ? found.candidates[0]
            : undefined;
    return name === undefined || name === card.name
      ? []
      : [{ line: index + 1, written, name }];
  });

/**
 * The cards the page read the lines as, by line, for the import to look up as it looks up any name: which card a slip meant is the person's to say, as the text is, and the import only finds that the card is one Scryfall has. Each is taken only for one of the lines, which are the ones the import could not find, and only while the line still says what the page read, so that what was read of one line is never written into another, or into the line as it was changed since; and only when the card's name, written in, is read back from the line as it, so that no name can write a set, a number or another line into the text, and a line named by its set and number stays found by those.
 */
export const resolved = (
  text: string,
  lines: readonly Unfound[],
  sent: readonly Resolution[]
): Map<number, string> => {
  const written = text.split("\n");
  return new Map(
    lines.flatMap(({ at }): Array<[number, string]> => {
      const one = sent.find(({ line }) => line === at);
      const now = written[at - 1] ?? "";
      if (one === undefined || one.written.trim() !== now.trim()) {
        return [];
      }
      const read = parseLine(renamed(now, new Map([[1, one.name]])).trim());
      return read?.name === one.name && read.set === undefined
        ? [[at, one.name]]
        : [];
    })
  );
};

/** What the page says of a line whose name it matched against every card's as it was typed: a warning, with the cards it could name, nearest first, for a name near one or more but no card's; an error, with the cards it could be part of, for part of a name, which the import refuses as no card's; an error for a name like no card's, as the import refuses it. */
export interface Doubt {
  line: number;
  severity: "warning" | "error";
  code: "near-card-name" | "partial-card-name" | "unknown-card";
  message: string;
  /** The cards the line could name, for the person to choose one of; none for a name like no card's. */
  candidates: string[];
  /** How many other cards it could name, not offered. */
  more: number;
}

/** The doubts of the text's lines that name a card by its name alone: a line that names a set and number is found by those, whatever its name says. `match` gives the matcher's answers, which the page keeps, by name, so that a line is matched once however often the text changes around it; nothing is said of a name it has no answer for yet. */
export const doubts = (
  text: string,
  match: (name: string) => NameMatch | undefined
): Doubt[] =>
  text.split("\n").flatMap((written, index): Doubt[] => {
    const at = index + 1;
    const card = parseLine(written.trim());
    if (card === undefined || card.set !== undefined) {
      return [];
    }
    const found = match(card.name);
    if (found?.kind === "partial") {
      return [
        {
          line: at,
          severity: "error",
          code: "partial-card-name",
          message: `Line ${at} names only part of a card's name: "${card.raw}". Write the card's whole name, or choose it.`,
          candidates: found.candidates,
          more: found.more
        }
      ];
    }
    if (found?.kind === "ambiguous") {
      const [best = ""] = found.candidates;
      return [
        {
          line: at,
          severity: "warning",
          code: "near-card-name",
          message: `Line ${at} names no card as it is written: "${card.raw}". Choose the card it means; left as it is, it is saved as ${best}.`,
          candidates: found.candidates,
          more: 0
        }
      ];
    }
    return found?.kind === "none"
      ? [
          {
            line: at,
            severity: "error",
            code: "unknown-card",
            message: noCard(at, card.raw),
            candidates: [],
            more: 0
          }
        ]
      : [];
  });
