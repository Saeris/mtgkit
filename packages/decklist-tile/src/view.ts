// What a view of a deck shows, worked out from the record and the card data: its boards, each card's group, cost, text and pictures, the mana curve, the deck's colours and how its costs are spread over them. Nothing here draws anything or reads a file, so it runs in a Worker and a browser: the tile writes it out as HTML (tile.ts), and the decks app as React. A view need not show all of it: the tile has no pictures.
import { findCard, isPrinting } from "@mtgkit/arena/deck";
import type { Deck, Slot } from "@mtgkit/lexicons";
import type { Card, Catalogue } from "./catalogue.ts";

// The order card types are listed in, and the first of them a type line names is the card's group: an artifact creature is a creature. A land is the one exception, and is a land whatever else its type line names.
const types = [
  ["Creature", "Creatures"],
  ["Planeswalker", "Planeswalkers"],
  ["Battle", "Battles"],
  ["Instant", "Instants"],
  ["Sorcery", "Sorceries"],
  ["Artifact", "Artifacts"],
  ["Enchantment", "Enchantments"],
  ["Land", "Lands"]
] as const;

const sections = [
  ["commander", "Commander"],
  ["companion", "Companion"],
  ["mainboard", "Deck"],
  ["sideboard", "Sideboard"],
  ["maybeboard", "Maybeboard"]
] as const;

// Mana's own colours for the five colours of Magic, and for colourless.
const identity: Record<string, string> = {
  C: "#beb9b2",
  W: "#f0f2c0",
  U: "#b5cde3",
  B: "#aca29a",
  R: "#db8664",
  G: "#93b483"
};

/** One face of a card, as the card prints it. A part the face does not have is empty. */
export interface Face {
  name: string;
  /** The cost's symbols, as Scryfall writes them: `{1}`, `{U}`. */
  cost: string[];
  type: string;
  text: string;
  /** What the face has where a creature has its power and toughness. */
  stats: string;
  /** The picture of the face, a WebP 488 × 680, at the address {@link viewDeck}'s `picture` gives it. Faces that share one side of a card share its picture, which the first of them has. */
  image?: string;
}

/** A card's art alone, a WebP 626 × 457 at the address {@link viewDeck}'s `picture` gives it, and who made it: Scryfall asks that the two are shown together. */
export interface Art {
  url: string;
  artist: string;
  /** Set where the picture has the card's frame down its sides, as Scryfall's crop of a planeswalker has: the box a planeswalker's art is printed in is narrower at its top, and the crop is a rectangle around it, so the black of the frame is a sliver down each side from the upper corners. Whatever shows such art draws it {@link FRAMED} times the size about the middle of its width and leaves out what is then past the edge, so that the slivers are not seen. Nothing need be cut from its top, where the frame is only at the corners. */
  framed?: true;
}

/** How much larger framed art ({@link Art}) is drawn than art that is not: what is then left out of each side is 4.5% of its width, where the frame reaches 3.6% in at its widest, measured on Scryfall's crop. */
export const FRAMED = 1.1;

export interface Row {
  quantity: number;
  name: string;
  group: string;
  manaValue: number;
  /** The cost's symbols, face by face: a split card has two costs. */
  costs: string[][];
  /** Scryfall's code for the printing's set, where the record names a printing: it is the record's own, so it is known without the catalogue. */
  set?: string;
  /** Whether the card is legendary, as its front's type line says, when the catalogue knows it. */
  legendary?: boolean;
  /** How rare the printing is, as Scryfall says: `common`, `uncommon`, `rare`, `mythic`, `special` or `bonus`. */
  rarity?: string;
  /** Where the card stands among those Commander decks on EDHREC play most, 1 the most played. */
  edhrecRank?: number;
  /** The mana the card can make, by its letters (`W`, `U`, `B`, `R`, `G`, `C`), where it makes any and the catalogue says so. */
  makes?: string[];
  /** What the card says, when the catalogue knows it, its printing's page on Scryfall, its art where Scryfall has it, and its Oracle id, which is the card's own whichever printing this is: what a page of the card is named by. */
  card?: { faces: Face[]; url: string; art?: Art; oracle?: string };
}

export interface Board {
  key: string;
  title: string;
  rows: Row[];
}

export interface Group {
  title: string;
  rows: Row[];
}

export interface DeckView {
  name: string;
  /** The number of cards in the deck, and in its sideboard, said in a line. */
  summary: string;
  /** The deck's colours, in the order Magic lists them. */
  colours: string[];
  /** How many of the deck's spells have each mana value, from 0 to 7, where 7 stands for 7 or more. */
  curve: number[];
  /** The same spells by card type: for each type the deck's spells have, in the order types are listed in, how many it has at each mana value. At each mana value they add up to the curve. */
  curveByType: Array<{ type: string; counts: number[] }>;
  /** How many symbols of each colour the costs of the deck's spells have, every copy counted: the colours in the order Magic lists them, then colourless, and only those the costs have. A symbol of two colours counts for both, since either pays for it. */
  symbols: Array<{ colour: string; count: number }>;
  /** How many of the deck's cards make mana of each of those colours, every copy counted: its lands, which are there whenever they are drawn, and its other permanents, which have to be cast and to stay. A spell that makes mana once is neither. Empty where no card of the deck is known to make mana, which card data from before that was kept does not say. */
  sources: Array<{ colour: string; lands: number; others: number }>;
  /** The boards that have cards, in the order a deck is read. */
  boards: Board[];
  /** The card that stands for the deck, and its art: its commander, or else the spell likely to matter most to it ({@link byImpact}). */
  cover?: Art & { name: string };
}

const symbolsOf = (cost: string): string[] => cost.match(/\{[^}]+\}/g) ?? [];

type Printed = NonNullable<Card["card_faces"]>[number];

const stats = ({ power, toughness, loyalty, defense }: Printed): string => {
  if (power !== undefined && toughness !== undefined) {
    return `${power}/${toughness}`;
  }
  if (loyalty !== undefined) {
    return `Loyalty ${loyalty}`;
  }
  return defense === undefined ? "" : `Defense ${defense}`;
};

/** A printing's page on Scryfall. */
export const scryfallPage = ({
  set,
  collector_number: number
}: Pick<Card, "set" | "collector_number">): string =>
  `https://scryfall.com/card/${encodeURIComponent(set)}/${encodeURIComponent(number)}`;

/** A card's faces, as the card prints them: one for most cards, and each of a card that has more. `picture` is where a picture is loaded from, given Scryfall's address for it. */
export const facesOf = (card: Card, picture: (url: string) => string): Face[] =>
  (card.card_faces ?? [card]).map((face, at) => {
    const image =
      face.image_uris?.grid ?? (at === 0 ? card.image_uris?.grid : undefined);
    return {
      name: face.name,
      cost: symbolsOf(face.mana_cost ?? ""),
      type: face.type_line ?? "",
      text: face.oracle_text ?? "",
      stats: stats(face),
      ...(image === undefined ? {} : { image: picture(image) })
    };
  });

const rowOf = (
  slot: Slot,
  card: Card | undefined,
  picture: (url: string) => string
): Row => {
  const name = String(slot.card["name"]);
  const printing = isPrinting(slot.card) ? { set: slot.card.set } : {};
  if (!card) {
    return {
      quantity: slot.quantity,
      name,
      group: "Other",
      manaValue: 0,
      costs: [],
      ...printing
    };
  }
  const split = card.layout === "split";
  const [front = ""] = card.type_line.split(" // ");
  const costs = (card.mana_cost ?? card.card_faces?.[0]?.mana_cost ?? "")
    .split(" // ")
    .slice(0, split ? undefined : 1)
    .map((cost) => symbolsOf(cost));
  const crop = card.image_uris?.art ?? card.card_faces?.[0]?.image_uris?.art;
  const artist = card.artist ?? card.card_faces?.[0]?.artist;
  return {
    quantity: slot.quantity,
    // Both halves of a split card are the card; any other second face is not what the card is called in play.
    name: split ? card.name : (card.name.split(" // ")[0] ?? card.name),
    // A land first, whatever else it is: an artifact land, Urza's Saga and Dryad Arbor are played as lands and cost nothing, and listed by their other type they would be free spells in the curve and no lands in a hand.
    group:
      (front.includes("Land")
        ? "Lands"
        : types.find(([type]) => front.includes(type))?.[1]) ?? "Other",
    manaValue: card.cmc,
    costs: costs.filter((cost) => cost.length > 0),
    ...printing,
    legendary: front.includes("Legendary"),
    ...(card.rarity === undefined ? {} : { rarity: card.rarity }),
    ...(card.edhrec_rank === undefined ? {} : { edhrecRank: card.edhrec_rank }),
    ...(card.produced_mana === undefined ? {} : { makes: card.produced_mana }),
    card: {
      faces: facesOf(card, picture),
      url: scryfallPage(card),
      ...(card.oracle_id === undefined ? {} : { oracle: card.oracle_id }),
      ...(crop === undefined || artist === undefined
        ? {}
        : {
            art: {
              url: picture(crop),
              artist,
              ...(front.includes("Planeswalker") ? { framed: true } : {})
            }
          })
    }
  };
};

/** The card a slot of a deck names, as the catalogue has it. */
export const cardOf = (slot: Slot, catalogue: Catalogue): Card | undefined => {
  const { card } = slot;
  return isPrinting(card)
    ? catalogue.cards.find(({ id }) => id === card.scryfallId)
    : findCard(catalogue, { name: String(card["name"]) });
};

/** How many cards the rows are, counting every copy. */
export const sum = (rows: readonly Row[]): number =>
  rows.reduce((total, { quantity }) => total + quantity, 0);

/** A board's rows by card type, in the order types are listed in. */
export const byType = (rows: readonly Row[]): Group[] =>
  [...types.map(([, plural]) => plural), "Other"].flatMap((title) => {
    const members = rows.filter((row) => row.group === title);
    return members.length > 0 ? [{ title, rows: members }] : [];
  });

/** A board's rows by mana value, lowest first. Lands have no cost to sort by, so they stay a group of their own, last. */
export const byManaValue = (rows: readonly Row[]): Group[] => {
  const spells = rows.filter(({ group }) => group !== "Lands");
  const lands = rows.filter(({ group }) => group === "Lands");
  return [
    ...[...new Set(spells.map(({ manaValue }) => manaValue))]
      .toSorted((a, b) => a - b)
      .map((value) => ({
        title: `Mana value ${value}`,
        rows: spells.filter(({ manaValue }) => manaValue === value)
      })),
    ...(lands.length > 0 ? [{ title: "Lands", rows: lands }] : [])
  ];
};

/** The lines of a list in at most `count` columns, in order, for where the list is drawn and not laid out by a browser. No column ends in a heading: a heading goes to the top of the next column, with the lines it is over. The columns are as short as that allows, so the last may be shorter than the others. */
export const inColumns = <Line>(
  lines: readonly Line[],
  count: number,
  heading: (line: Line) => boolean
): Line[][] => {
  // The fewest lines a column can have is an even share of them; a heading moved on can ask for more.
  for (
    let height = Math.ceil(lines.length / count);
    height < lines.length;
    height += 1
  ) {
    const columns: Line[][] = [];
    let from = 0;
    while (from < lines.length) {
      let to = Math.min(from + height, lines.length);
      // A heading with nothing under it in this column is left for the next.
      while (to < lines.length && to > from && heading(lines[to - 1]!)) {
        to -= 1;
      }
      // Nothing but headings fitted: the columns are too short.
      if (to === from) {
        break;
      }
      columns.push(lines.slice(from, to));
      from = to;
    }
    if (from === lines.length && columns.length <= count) {
      return columns;
    }
  }
  return lines.length > 0 ? [[...lines]] : [];
};

// What players call a deck of two or three colours, by the guild or the clan of Magic's settings that has them, keyed by the colours in the order Magic lists them.
const named: Record<string, string> = {
  WU: "Azorius",
  UB: "Dimir",
  BR: "Rakdos",
  RG: "Gruul",
  WG: "Selesnya",
  WB: "Orzhov",
  UR: "Izzet",
  BG: "Golgari",
  WR: "Boros",
  UG: "Simic",
  WUB: "Esper",
  UBR: "Grixis",
  BRG: "Jund",
  WRG: "Naya",
  WUG: "Bant",
  WBG: "Abzan",
  WUR: "Jeskai",
  UBG: "Sultai",
  WBR: "Mardu",
  URG: "Temur"
};

const words: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green"
};

/** A deck's colours as players say them: "Mono-red", "Izzet", "Esper", "Four-colour". `colours` are in the order Magic lists them, as a view has them. */
export const colourName = (colours: readonly string[]): string => {
  if (colours.length === 1) {
    return `Mono-${words[colours[0] ?? ""] ?? colours[0]}`;
  }
  return (
    named[colours.join("")] ??
    ["Colourless", "", "", "", "Four-colour", "Five-colour"][colours.length] ??
    ""
  );
};

// Rarities, the rarer the higher. `special` (a card reprinted out of its time) and `bonus` (a sheet of reprints in a booster) are as rare as `rare` is.
const rarities: Record<string, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  special: 3,
  bonus: 3,
  mythic: 4
};

/** The rows with those likely to matter most to the deck first, for where only the first few of a list are shown: in a deck no commander leads, the most copies, then a legendary card, then the rarer printing; in a deck a commander leads, where every card but a basic land is one copy and copies would only put the basic lands first, a legendary card, then the card Commander decks play most (EDHREC's rank); then the higher mana value. Among rows alike in all of these the order of the list is kept. A row without a rank or a rarity comes after those with one. */
export const byImpact = (
  rows: readonly Row[],
  { commander }: { commander: boolean }
): Row[] =>
  rows.toSorted(
    (a, b) =>
      (commander ? 0 : b.quantity - a.quantity) ||
      Number(b.legendary === true) - Number(a.legendary === true) ||
      (commander
        ? (a.edhrecRank ?? Number.MAX_SAFE_INTEGER) -
          (b.edhrecRank ?? Number.MAX_SAFE_INTEGER)
        : (rarities[b.rarity ?? ""] ?? 0) - (rarities[a.rarity ?? ""] ?? 0)) ||
      b.manaValue - a.manaValue
  );

/** Whether a commander leads the deck: what decides how {@link byImpact} weighs its cards. */
export const ledByCommander = ({ boards }: DeckView): boolean =>
  boards.some(({ key }) => key === "commander");

/** The cards a deck is about, for where there is room to name only a few: its commanders, then the spells of its main deck likely to matter most to it ({@link byImpact}). A card the catalogue does not have is not one of them, as nothing says whether it is a land. */
export const keyCards = (view: DeckView, count: number): Row[] => {
  const board = (key: string): Row[] =>
    view.boards.find((found) => found.key === key)?.rows ?? [];
  return [
    ...board("commander"),
    ...byImpact(
      board("mainboard").filter(
        ({ card, group }) => card !== undefined && group !== "Lands"
      ),
      { commander: ledByCommander(view) }
    )
  ].slice(0, count);
};

/** Mana's own colour for one of Magic's colours (`W`, `U`, `B`, `R`, `G`) or for colourless (`C`), for CSS. */
export const tint = (colour: string): string | undefined => identity[colour];

/** How many of the rows' cards have each mana value, from 0 to 7, where 7 stands for 7 or more. */
const curveOf = (rows: readonly Row[]): number[] =>
  Array.from({ length: 8 }, (_, value) =>
    sum(
      rows.filter(({ manaValue }) =>
        value === 7 ? manaValue >= 7 : manaValue === value
      )
    )
  );

/** The deck's colours as a band of them, for CSS. Nothing, for a colourless deck. */
export const band = (colours: readonly string[]): string | undefined => {
  const stops = colours.map((colour) => identity[colour] ?? "");
  return stops.length > 0
    ? // Between two colours the band goes round the colour wheel, as OKLCH does, and not straight through the grey that lies between them in sRGB.
      `linear-gradient(90deg in oklch, ${[stops[0], ...stops].join(", ")})`
    : undefined;
};

/** What a view of `deck` shows. A card the catalogue does not have is still listed, by the name the record gives it, with no cost or text. `picture` is where a picture is loaded from, given Scryfall's address for it: Scryfall's own, unless the site the view is shown on keeps a copy of its own. */
export const viewDeck = (
  deck: Deck,
  catalogue: Catalogue,
  picture: (url: string) => string = (url) => url
): DeckView => {
  const boards = sections.flatMap(([key, title]) => {
    const rows = deck.slots
      .filter(({ section }) => section === key)
      .map((slot) => rowOf(slot, cardOf(slot, catalogue), picture));
    return rows.length > 0 ? [{ key, title, rows }] : [];
  });
  const main = boards.find(({ key }) => key === "mainboard")?.rows ?? [];
  // A companion counts towards the sideboard (SPEC.md §4.1).
  const side = sum(
    boards
      .filter(({ key }) => key === "sideboard" || key === "companion")
      .flatMap(({ rows }) => rows)
  );
  const spells = main.filter(({ group }) => group !== "Lands");
  const symbols = ["W", "U", "B", "R", "G", "C"].flatMap((colour) => {
    const count = spells.reduce(
      (total, { quantity, costs }) =>
        total +
        quantity *
          costs
            .flat()
            // `{U}`, and the halves of `{U/R}`, `{2/U}` and `{U/P}`.
            .filter((symbol) => symbol.slice(1, -1).split("/").includes(colour))
            .length,
      0
    );
    return count > 0 ? [{ colour, count }] : [];
  });
  const makers = main.filter(({ makes = [] }) => makes.length > 0);
  const making = (colour: string, rows: readonly Row[]): number =>
    sum(rows.filter(({ makes = [] }) => makes.includes(colour)));
  const commanders = boards.find(({ key }) => key === "commander")?.rows ?? [];
  const cover = [
    ...commanders,
    ...byImpact(spells, { commander: commanders.length > 0 }),
    ...main
  ].find(({ card }) => card?.art !== undefined);
  return {
    name: deck.name ?? "Untitled deck",
    summary: `${sum(main)} cards${side > 0 ? ` · ${side} sideboard` : ""}`,
    colours: ["W", "U", "B", "R", "G"].filter((colour) =>
      deck.slots.some((slot) =>
        cardOf(slot, catalogue)?.color_identity.includes(colour)
      )
    ),
    curve: curveOf(spells),
    curveByType: byType(spells).map(({ title, rows }) => ({
      type: title,
      counts: curveOf(rows)
    })),
    symbols,
    sources:
      makers.length === 0
        ? []
        : symbols.map(({ colour }) => ({
            colour,
            lands: making(
              colour,
              makers.filter(({ group }) => group === "Lands")
            ),
            others: making(
              colour,
              makers.filter(
                ({ group }) =>
                  group !== "Lands" &&
                  group !== "Instants" &&
                  group !== "Sorceries"
              )
            )
          })),
    boards,
    ...(cover?.card?.art === undefined
      ? {}
      : { cover: { name: cover.name, ...cover.card.art } })
  };
};

/** The deck as plain lines, a quantity and a name to each, under the name of each board: the form of Arena's text that has no set codes, which Arena and most deck builders take. */
export const asText = ({ boards }: DeckView): string =>
  boards
    .map(({ title, rows }) =>
      [title, ...rows.map(({ quantity, name }) => `${quantity} ${name}`)].join(
        "\n"
      )
    )
    .join("\n\n");

/** The deck as Markdown, for where it is written about: a post, a README, a chat that draws Markdown. Its cards are listed by type, as a view of the deck lists them. `link` is where the deck can be seen. */
export const asMarkdown = (
  { name, summary, boards }: DeckView,
  link?: string
): string =>
  [
    `## ${link === undefined ? name : `[${name}](${link})`}`,
    summary,
    ...boards.flatMap(({ title, rows }) => [
      `**${title} (${sum(rows)})**`,
      ...byType(rows).map((group) =>
        [
          `*${group.title} (${sum(group.rows)})*`,
          ...group.rows.map(
            ({ quantity, name: card }) => `- ${quantity} ${card}`
          )
        ].join("\n")
      )
    ])
  ].join("\n\n");
