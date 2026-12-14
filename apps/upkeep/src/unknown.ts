// The lines of an import that name a card Scryfall's data does not have, and why, for the person to fix before anything is saved. Such a line used to be saved as a card known only by what the line said (`slotOf`, in @mtgkit/arena), which no app can show: a typing slip, a set code that is no set's, a printing that does not exist. A line is one of these exactly when the import would have saved it that way, since both ask `findCard` of the same catalogue.
import { parseLine, type ArenaLine } from "@mtgkit/arena";
import {
  findCard,
  scryfallSet,
  type Catalogue,
  type Printing,
  type SetCode
} from "@mtgkit/arena/deck";

const codes = [
  "unknown-card",
  "card-name-case",
  "unknown-set",
  "unknown-printing"
] as const;

/** A line an import is refused for, in the shape of the problems `lint` finds as the text is typed (`Problem`, from @mtgkit/arena), so that the form lists and marks both alike. Each is an error: nothing is saved while one is left. */
export interface Unknown {
  /** The line of the person's text, counting from 1. */
  line: number;
  severity: "error";
  /** Which kind: a name no card has; a name written otherwise than Scryfall writes it; a set code that is no set's; a set and collector number that are no printing. */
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
  const known = named(cards, name);
  if (set === undefined || collectorNumber === undefined) {
    return known === undefined
      ? {
          code: "unknown-card",
          message: `Line ${at} names a card Scryfall does not have: "${raw}". Check the name, which is the card's English one.`
        }
      : {
          code: "card-name-case",
          message: `Line ${at} names ${name}, which Scryfall writes as ${known}: "${raw}". Write it as Scryfall does.`
        };
  }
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
