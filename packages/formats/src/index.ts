// Which formats a decklist is legal in, and why not. Two things decide it. Whether each card is legal in a format changes with every set and every ban, and Scryfall says it on each card object (`legalities`). How a deck of the format is built (its size, its sideboard, how many copies of a card) changes rarely, and is written out here. So this package holds no card data, as browserslist holds no browser data: give it the deck's cards as Scryfall describes them today, and it answers for today.

/** The part of a Scryfall card object the rules read. A whole card object is one. */
export interface Card {
  name: string;
  type_line: string;
  color_identity: readonly string[];
  /** Each format by Scryfall's key, and `legal`, `not_legal`, `restricted` or `banned`. */
  legalities?: Readonly<Record<string, string>> | undefined;
  oracle_text?: string | undefined;
  card_faces?: ReadonlyArray<{ oracle_text?: string | undefined }> | undefined;
}

export interface Entry {
  quantity: number;
  /** The card's name, for saying what is wrong with it. */
  name: string;
  /** The card as Scryfall has it. Without it nothing can be said for the card, so no format takes the deck. */
  card?: Card | undefined;
}

/** A deck by its parts. A companion is listed once, under `companion`, and not in the sideboard as well. */
export interface Decklist {
  mainboard: readonly Entry[];
  sideboard?: readonly Entry[];
  commander?: readonly Entry[];
  companion?: readonly Entry[];
}

interface Rules {
  /** Scryfall's key for the format, which is also the lexicon's (`dev.mtgkit.test.defs#format`). */
  key: string;
  name: string;
  /** The fewest cards a deck has. Where the format has a commander, the exact number, the commander among them. */
  size: number;
  /** The most cards a sideboard has. A format with a commander has no sideboard, and what a list calls one is not part of the deck. */
  sideboard?: number;
  /** How many copies of one card a deck can have, between the deck and its sideboard. */
  copies: number;
  commander: boolean;
}

const sixty = { size: 60, sideboard: 15, copies: 4, commander: false };

/** The formats this package knows the deck-building rules of, the narrowest card pools first: Wizards' own, on paper and on Arena. */
export const formats = [
  { key: "standard", name: "Standard", ...sixty },
  { key: "alchemy", name: "Alchemy", ...sixty },
  { key: "pioneer", name: "Pioneer", ...sixty },
  { key: "historic", name: "Historic", ...sixty },
  { key: "modern", name: "Modern", ...sixty },
  { key: "timeless", name: "Timeless", ...sixty },
  { key: "legacy", name: "Legacy", ...sixty },
  { key: "vintage", name: "Vintage", ...sixty },
  { key: "pauper", name: "Pauper", ...sixty },
  {
    key: "standardbrawl",
    name: "Standard Brawl",
    size: 60,
    copies: 1,
    commander: true
  },
  { key: "brawl", name: "Brawl", size: 100, copies: 1, commander: true },
  { key: "commander", name: "Commander", size: 100, copies: 1, commander: true }
] as const satisfies readonly Rules[];

export type FormatKey = (typeof formats)[number]["key"];

export interface Problem {
  code:
    | "deck-size"
    | "sideboard-size"
    | "no-commander"
    | "too-many-commanders"
    | "not-a-commander"
    | "unexpected-commander"
    | "colour-identity"
    | "unknown-card"
    | "not-legal"
    | "banned"
    | "restricted"
    | "too-many-copies";
  /** The card it is about, where it is about one. */
  card?: string;
  /** What is wrong, as a sentence. */
  message: string;
}

export interface Verdict {
  format: FormatKey;
  /** The format's name, as Wizards writes it. */
  name: string;
  legal: boolean;
  /** Why not: the deck's shape first, then its cards in the order of the list. Empty when the deck is legal. */
  problems: Problem[];
}

const total = (entries: readonly Entry[]): number =>
  entries.reduce((count, { quantity }) => count + quantity, 0);

const cards = (count: number): string =>
  `${count} ${count === 1 ? "card" : "cards"}`;

/** Everything the card says, on every face. */
const textOf = ({ oracle_text: text, card_faces: faces }: Card): string =>
  [text, ...(faces ?? []).map((face) => face.oracle_text)]
    .filter((said) => said !== undefined)
    .join("\n");

// The numbers a card has so far said a deck can have "up to" of it: Seven Dwarves, Nazgûl.
const counts: Record<string, number> = { seven: 7, nine: 9 };

/** How many copies of the card a deck can have, where the format allows `usual` of any other. Basic lands and the cards that say so have no limit, or one of their own. */
const limitOf = (card: Card, usual: number): number => {
  if (/\bBasic\b/u.test(card.type_line) && /\bLand\b/u.test(card.type_line)) {
    return Infinity;
  }
  const text = textOf(card);
  if (/A deck can have any number of cards named/iu.test(text)) {
    return Infinity;
  }
  const said = /A deck can have up to (?<count>\w+) cards named/iu.exec(text)
    ?.groups?.["count"];
  return counts[said?.toLowerCase() ?? ""] ?? usual;
};

/** The entries as one to a card, the copies of each added up. A card is known by its own name and not by the entry's: some cards are printed under a second name that is interchangeable with the first, which a list may use, and a deck's limits take the two for one (rule 201.3b). It keeps the name the list gives it first. */
const byName = (entries: readonly Entry[]): Entry[] => {
  // What one line knows of a card, another of the same name may not.
  const known = new Map(
    entries.filter(({ card }) => card).map(({ name, card }) => [name, card])
  );
  const seen = new Map<string, Entry>();
  for (const entry of entries) {
    const card = entry.card ?? known.get(entry.name);
    const name = card?.name ?? entry.name;
    const before = seen.get(name);
    seen.set(name, {
      name: before?.name ?? entry.name,
      card,
      quantity: entry.quantity + (before?.quantity ?? 0)
    });
  }
  return [...seen.values()];
};

/** Whether the card is legendary where a deck is built: a double-faced card has only its front face there (rule 712.6a), which its type line has before the slashes. */
const isLegendary = ({ type_line: types }: Card): boolean =>
  /^[^/]*\bLegendary\b/u.test(types);

/** What is wrong with the deck's shape: its size, its sideboard, its commander. */
const shape = (
  { name, size, commander: led, ...rules }: Rules,
  { mainboard, sideboard, commander, companion }: Required<Decklist>
): Problem[] => {
  const problems: Problem[] = [];
  const leaders = total(commander);
  const deck = total(mainboard) + (led ? leaders : 0);
  if (led ? deck !== size : deck < size) {
    problems.push({
      code: "deck-size",
      message: `A ${name} deck has ${led ? "exactly" : "at least"} ${cards(size)}${led ? ", its commander among them" : ""}. This one has ${deck}.`
    });
  }
  // A companion is one of the sideboard's cards.
  const side = total(sideboard) + total(companion);
  if (rules.sideboard !== undefined && side > rules.sideboard) {
    problems.push({
      code: "sideboard-size",
      message: `A ${name} sideboard has at most ${cards(rules.sideboard)}. This one has ${side}.`
    });
  }
  if (!led) {
    return [
      ...problems,
      ...commander.map((entry): Problem => ({
        code: "unexpected-commander",
        card: entry.name,
        message: `A ${name} deck has no commander, and this one names ${entry.name} as one.`
      }))
    ];
  }
  if (leaders === 0) {
    problems.push({
      code: "no-commander",
      message: `A ${name} deck has a commander, and this one names none.`
    });
  }
  if (leaders > 2) {
    problems.push({
      code: "too-many-commanders",
      message: `A ${name} deck has one commander, or two that go together. This one names ${leaders}.`
    });
  }
  const colours = new Set(
    commander.flatMap((entry) => entry.card?.color_identity ?? [])
  );
  return [
    ...problems,
    ...commander.flatMap((entry): Problem[] =>
      entry.card &&
      !isLegendary(entry.card) &&
      !/can be your commander/iu.test(textOf(entry.card))
        ? [
            {
              code: "not-a-commander",
              card: entry.name,
              message: `${entry.name} cannot be a commander: it is not legendary, and does not say it can be one.`
            }
          ]
        : []
    ),
    ...byName([...mainboard, ...companion]).flatMap((entry): Problem[] =>
      // With no commander there are no colours to be outside of, and that is said once, above.
      leaders > 0 &&
      entry.card?.color_identity.some((colour) => !colours.has(colour))
        ? [
            {
              code: "colour-identity",
              card: entry.name,
              message: `${entry.name} is outside the colours of the deck's commander.`
            }
          ]
        : []
    )
  ];
};

/** What is wrong with one card of the deck, all its copies counted. */
const judge = (
  { key, name, copies }: Rules,
  { name: card, quantity, card: facts }: Entry
): Problem[] => {
  const status = facts?.legalities?.[key];
  if (!facts || status === undefined) {
    return [
      {
        code: "unknown-card",
        card,
        message: facts
          ? `Scryfall does not say whether ${card} is legal in ${name}.`
          : `${card} is not a card Scryfall knows, so nothing can be said for it.`
      }
    ];
  }
  if (status === "banned") {
    return [{ code: "banned", card, message: `${card} is banned in ${name}.` }];
  }
  if (status === "restricted") {
    return quantity > 1
      ? [
          {
            code: "restricted",
            card,
            message: `${card} is restricted in ${name}: a deck can have one, and this one has ${quantity}.`
          }
        ]
      : [];
  }
  if (status !== "legal") {
    return [
      { code: "not-legal", card, message: `${card} is not legal in ${name}.` }
    ];
  }
  const limit = limitOf(facts, copies);
  return quantity > limit
    ? [
        {
          code: "too-many-copies",
          card,
          message: `A ${name} deck can have ${limit} of ${card}, and this one has ${quantity}.`
        }
      ]
    : [];
};

const rulesOf = (key: FormatKey): Rules => {
  const found = formats.find((format) => format.key === key);
  if (!found) {
    throw new Error(`${key} is not a format this package knows`);
  }
  return found;
};

/** Whether `deck` is legal in the format, and everything that keeps it from being. */
export const check = (deck: Decklist, format: FormatKey): Verdict => {
  const rules = rulesOf(format);
  const whole = { sideboard: [], commander: [], companion: [], ...deck };
  const problems = [
    ...shape(rules, whole),
    ...byName([
      ...whole.commander,
      ...whole.mainboard,
      ...whole.companion,
      // Where the format has no sideboard, what the list calls one is not played.
      ...(rules.sideboard === undefined ? [] : whole.sideboard)
    ]).flatMap((entry) => judge(rules, entry))
  ];
  return {
    format,
    name: rules.name,
    legal: problems.length === 0,
    problems
  };
};

/** The deck against every format this package knows, in the order of {@link formats}. */
export const checkAll = (deck: Decklist): Verdict[] =>
  formats.map(({ key }) => check(deck, key));

/** The formats the deck is legal in, the narrowest card pools first. */
export const legalIn = (deck: Decklist): FormatKey[] =>
  checkAll(deck).flatMap(({ format, legal }) => (legal ? [format] : []));
