// MTG Arena's deck export, as text: reading it into blocks of lines, saying what is wrong with one that is not a deck, and writing a line back. Nothing here knows about cards or records; deck.ts joins the two.
// Arena publishes no grammar for this text (README.md has what is known, and from where). This is the one its exports follow: an optional `About` block with a `Name` line, then `Commander`, `Companion`, `Deck` and `Sideboard` blocks, a blank line between blocks, and card lines of the form `4 Cast Down (DAR) 81`. An export without headers (the older format) is the deck, then, after a blank line, the sideboard.
import * as v from "valibot";

export const headers = ["Commander", "Companion", "Deck", "Sideboard"] as const;
export type Header = (typeof headers)[number];

/** A card line's fields. The reader takes a line apart; this says whether the parts are a card. */
export const line = v.object({
  quantity: v.pipe(
    v.number(),
    v.integer(),
    v.minValue(1, "A card line needs at least one copy.")
  ),
  /** The card's name as the client wrote it: in the client's language, and a card's front face only for some layouts. */
  name: v.pipe(v.string(), v.nonEmpty("A card line needs the card's name.")),
  /** Arena's set code, as written (`DAR`), when the line has one. */
  set: v.optional(
    v.pipe(
      v.string(),
      v.regex(
        /^[A-Za-z0-9]{2,8}$/u,
        "A set code is letters and digits, such as GRN or Y25."
      )
    )
  ),
  collectorNumber: v.optional(
    v.pipe(
      v.string(),
      v.regex(/^\S+$/u, "A collector number has no spaces in it.")
    )
  ),
  /** The line as written (less an `x` after its quantity), for a slot whose fields cannot reproduce it. */
  raw: v.string()
});

export const block = v.object({
  header: v.picklist(headers),
  lines: v.array(line)
});

/** A deck as Arena's text holds it: its name, when the text gives one, and its blocks in the order they were written. */
export const deck = v.object({
  name: v.optional(v.string()),
  blocks: v.array(block)
});

export type ArenaLine = v.InferOutput<typeof line>;
export type ArenaBlock = v.InferOutput<typeof block>;
export type ArenaDeck = v.InferOutput<typeof deck>;

/** Something about a decklist's text that a person would want to know before saving it. An error is a line that cannot be read as part of a deck; a warning is one that can, but probably does not say what was meant. */
export interface Problem {
  /** The line it is about, counting from 1. */
  line: number;
  severity: "error" | "warning";
  /** Which kind of problem, for whoever filters or translates them. */
  code:
    | "not-a-card"
    | "invalid-card"
    | "set-without-number"
    | "quantity-x"
    | "section-without-blank-line"
    | "section-case"
    | "repeated-section"
    | "name-outside-about"
    | "repeated-card";
  /** What is wrong, as a sentence that names its line: it has to make sense where no line number is shown beside it (a form's error, a thrown error). */
  message: string;
}

const cardLine =
  /^(?<quantity>\d+)x? (?<name>.+?)(?: \((?<set>[^()\s]+)\) (?<number>\S+))?$/u;
// A name that ends in what looks like a set code, with no collector number after it.
const danglingSet = / \([A-Za-z0-9]{2,8}\)$/u;

const headerOf = (text: string): Header | undefined =>
  headers.find((header) => header.toLowerCase() === text.toLowerCase());

const fields = (raw: string): Omit<ArenaLine, "raw"> | undefined => {
  const groups = cardLine.exec(raw)?.groups;
  const name = groups?.["name"];
  if (!groups || name === undefined) {
    return undefined;
  }
  const set = groups["set"];
  const collectorNumber = groups["number"];
  return {
    quantity: Number(groups["quantity"]),
    name,
    ...(set === undefined || collectorNumber === undefined
      ? {}
      : { set, collectorNumber })
  };
};

/** One card line, read. Nothing comes back for a line that is not one. */
export const parseLine = (raw: string): ArenaLine | undefined => {
  const parsed = v.safeParse(line, { ...fields(raw), raw });
  return parsed.success ? parsed.output : undefined;
};

/** Reads Arena's text without refusing any of it: the deck as far as it can be read, and what is wrong with the rest. A line with an error is left out of the deck. */
export const readArena = (
  text: string
): { deck: ArenaDeck; problems: Problem[] } => {
  const read: ArenaDeck = { blocks: [] };
  const problems: Problem[] = [];
  let about = false;
  let current: ArenaBlock | undefined;
  let headed = false;
  let afterCard = false;
  for (const [index, written] of text
    .replaceAll("\r\n", "\n")
    .split("\n")
    .entries()) {
    const at = index + 1;
    const trimmed = written.trim();
    const header = headerOf(trimmed);
    const crowded = afterCard;
    afterCard = false;
    if (trimmed === "") {
      about = false;
      // Without headers, the first blank line after the deck starts the sideboard.
      if (!headed && current?.header === "Deck" && current.lines.length > 0) {
        current = { header: "Sideboard", lines: [] };
        read.blocks.push(current);
      }
    } else if (trimmed.toLowerCase() === "about") {
      about = true;
    } else if (/^name /iu.test(trimmed)) {
      if (about) {
        read.name = trimmed.slice("Name ".length).trim();
      } else {
        problems.push({
          line: at,
          severity: "error",
          code: "name-outside-about",
          message: `Line ${at} names the deck, but a deck's name goes under "About", at the top: "${trimmed}"`
        });
      }
    } else if (header) {
      if (trimmed !== header) {
        problems.push({
          line: at,
          severity: "warning",
          code: "section-case",
          message: `Line ${at} is read as the ${header} section, which Arena writes as "${header}", not "${trimmed}".`
        });
      }
      // Arena's importer takes sections only when an empty line separates them (README.md).
      if (crowded) {
        problems.push({
          line: at,
          severity: "warning",
          code: "section-without-blank-line",
          message: `Line ${at} starts the ${header} section with no empty line before it, which Arena needs between sections.`
        });
      }
      if (read.blocks.some((existing) => existing.header === header)) {
        problems.push({
          line: at,
          severity: "warning",
          code: "repeated-section",
          message: `Line ${at} starts a second ${header} section: the cards under both are counted together.`
        });
      }
      headed = true;
      about = false;
      current = { header, lines: [] };
      read.blocks.push(current);
    } else {
      const taken = fields(trimmed);
      if (!taken) {
        problems.push({
          line: at,
          severity: "error",
          code: "not-a-card",
          message: `Line ${at} is not a card or a section of an Arena deck: "${trimmed}". A card is written as "4 Opt" or "4 Opt (XLN) 65".`
        });
        continue;
      }
      // The x is not kept: a deck saved with it would be exported with it, to an Arena that refuses it.
      const card = v.safeParse(line, {
        ...taken,
        raw: trimmed.replace(/^(?<quantity>\d+)x /u, "$<quantity> ")
      });
      if (!card.success) {
        problems.push({
          line: at,
          severity: "error",
          code: "invalid-card",
          message: `Line ${at}, "${trimmed}": ${card.issues[0].message}`
        });
        continue;
      }
      if (card.output.set === undefined && danglingSet.test(card.output.name)) {
        problems.push({
          line: at,
          severity: "warning",
          code: "set-without-number",
          message: `Line ${at} has a set code with no collector number after it, so the code is read as part of the card's name: "${trimmed}". Arena writes both, as in "(XLN) 65".`
        });
      }
      // Other tools write "4x Opt". It reads the same here, and Arena's importer refuses it (README.md).
      if (/^\d+x /u.test(trimmed)) {
        problems.push({
          line: at,
          severity: "warning",
          code: "quantity-x",
          message: `Line ${at} writes its quantity with an "x", which Arena does not accept: "${trimmed}"`
        });
      }
      afterCard = true;
      if (!current) {
        current = { header: "Deck", lines: [] };
        read.blocks.push(current);
      }
      // Arena never writes a card twice in one section, and the companion is the only card it writes in two.
      if (current.lines.some((existing) => existing.raw === trimmed)) {
        problems.push({
          line: at,
          severity: "warning",
          code: "repeated-card",
          message: `Line ${at} is in the ${current.header} section a second time: "${trimmed}"`
        });
      }
      current.lines.push(card.output);
    }
  }
  read.blocks = read.blocks.filter(({ lines }) => lines.length > 0);
  return { deck: read, problems };
};

/** What is wrong with a decklist's text, line by line, in the order of the lines: errors, which keep it from being read as a deck, and warnings, which do not. Nothing, for a deck as Arena writes one. */
export const lint = (text: string): Problem[] => readArena(text).problems;

/** Reads an Arena export. Throws on a line that is not part of a deck, naming it: a line skipped in silence would be a card missing from the deck. */
export const parseArena = (text: string): ArenaDeck => {
  const { deck: read, problems } = readArena(text);
  const refused = problems.find(({ severity }) => severity === "error");
  if (refused) {
    throw new Error(refused.message);
  }
  return read;
};

/**
 * Arena's text as a schema: a string goes in and the deck comes out, so it goes wherever a Valibot schema does (a form's validator, a pipe before a record's). Every line that cannot be read is an issue, with the line's index as its path.
 */
export const decklist = v.pipe(
  v.string(),
  v.rawTransform(({ dataset, addIssue, NEVER }) => {
    const { deck: read, problems } = readArena(dataset.value);
    const errors = problems.filter(({ severity }) => severity === "error");
    const lines = dataset.value.replaceAll("\r\n", "\n").split("\n");
    for (const { line: at, message } of errors) {
      addIssue({
        message,
        path: [
          {
            type: "array",
            origin: "value",
            input: lines,
            key: at - 1,
            value: lines[at - 1]
          }
        ]
      });
    }
    return errors.length > 0 ? NEVER : read;
  })
);

/** A card line as Arena writes it. */
export const formatLine = ({
  quantity,
  name,
  set,
  collectorNumber
}: Omit<ArenaLine, "raw">): string =>
  set === undefined || collectorNumber === undefined
    ? `${quantity} ${name}`
    : `${quantity} ${name} (${set}) ${collectorNumber}`;
