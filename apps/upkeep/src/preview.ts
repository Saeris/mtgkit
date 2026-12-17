// What a link to a deck unfurls as, where it is pasted (Discord, Bluesky, Slack, Mastodon, Messages): the deck in a line of words, and the picture of it that the link's card shows (src/preview-picture.tsx). Whatever unfurls the link reads the page's head and runs none of its script, so both are made on the server, from what the deck's page already has.
import {
  byImpact,
  byType,
  colourName,
  inColumns,
  keyCards,
  ledByCommander,
  sum,
  type Art,
  type DeckView,
  type Row
} from "@mtgkit/decklist-tile/view";
import type { Legality } from "./legality.ts";

/** The picture's size: what Open Graph, X's large card, Discord and Bluesky all show a link's picture at, about 1.91 to 1. */
export const WIDTH = 1200;
export const HEIGHT = 630;

/** A card as the picture lists it: how many of it, its name and its cost, and its group, whose colour marks it. */
export interface Listed {
  quantity: number;
  name: string;
  costs: string[][];
  group: string;
}

/** A line of the list in columns: the name of a group and how many cards it has, or a card under it. */
export type Line =
  | { heading: string; count: number; group: string }
  | { card: Listed };

/** A group of the list in short: the cards of it likely to matter most to the deck, and how many more it has. */
export interface Summed {
  title: string;
  count: number;
  cards: Listed[];
  more: number;
}

/** What a deck's preview says of it: all of it from the view of the deck its page shows, and no more than the picture has room for. */
export interface Preview {
  name: string;
  /** Whose deck it is, as `@handle`. */
  by?: string;
  /** The number of cards in the deck, and in its sideboard. */
  summary: string;
  /** The deck's colours in the order Magic lists them, what players call them, and how much of each its costs ask for, each colour's weight in the band along the picture's foot. None when no card data could be had, as nothing then says what colours the deck is. */
  colours?: { codes: string[]; name: string; weights: number[] };
  /** How many of the deck's spells of each type have each mana value, from 0 to 7 and more. Not without card data, which is where mana values come from. */
  curve?: Array<{ type: string; counts: number[] }>;
  /** The deck's commanders, which the picture shows on a line of their own and not in its list. */
  commanders: Listed[];
  /** The main deck by type, each type's cards likely to matter most to the deck first: the whole of it in columns where it fits, and otherwise each type in short. */
  list: { columns: Line[][] } | { summed: Summed[] };
  /** The formats the deck is legal in, in the order @mtgkit/formats lists them, the narrower first. */
  legal: string[];
  /** The cards the deck is about, with their costs, for the words of the preview. */
  cards: Array<{ quantity: number; name: string; costs: string[][] }>;
  /** The card that stands for the deck, its art and who made it. */
  cover?: Art & { name: string };
}

// As many cards as the words of the preview name.
const CARDS = 4;
// The picture's list: as many columns and lines of a column as it has room for, a line fewer under a line of commanders; in short, as many types and cards of each.
export const COLUMNS = 3;
export const LINES = 10;
export const SUMMED = { types: 8, cards: 3 };
// Discord cuts a description at 350 bytes, and Bluesky's card shows about three lines of one. What is past this is left out a card at a time, not cut mid-word.
const LONGEST = 300;

/** A row of the deck's view as the picture lists it. */
const entry = ({ quantity, name, costs, group }: Row): Listed => ({
  quantity,
  name,
  costs,
  group
});

/** The deck's preview, from its view and its legality, as its page has them. */
export const previewOf = (
  view: DeckView,
  formats: readonly Legality[],
  handle?: string
): Preview => {
  const known = view.boards.some(({ rows }) =>
    rows.some(({ card }) => card !== undefined)
  );
  const board = (key: string): Row[] =>
    view.boards.find((found) => found.key === key)?.rows ?? [];
  const commanders = board("commander").map(entry);
  const groups = byType(board("mainboard")).map(({ title, rows }) => ({
    title,
    count: sum(rows),
    rows: byImpact(rows, { commander: ledByCommander(view) }).map(entry)
  }));
  const lines = groups.flatMap(({ title, count, rows }): Line[] => [
    { heading: title, count, group: title },
    ...rows.map((card) => ({ card }))
  ]);
  const room = LINES - (commanders.length > 0 ? 1 : 0);
  // As few columns as hold the list, so that a short one is not spread thin with a line or two left over in the last; none hold it when even the most do not.
  const columns = Array.from({ length: COLUMNS }, (_, at) =>
    inColumns(lines, at + 1, (line) => "heading" in line)
  ).find(
    (found) =>
      found.length <= COLUMNS && found.every(({ length }) => length <= room)
  );
  // How much of each of its colours the deck's costs ask for. A colour its costs never ask for, there for a land or its commander's identity, is given as much as the least of the others, so that the band still shows it.
  const asked = view.colours.map(
    (colour) =>
      view.symbols.find((found) => found.colour === colour)?.count ?? 0
  );
  const least = Math.min(...asked.filter((count) => count > 0), Infinity);
  const weights = asked.map((count) =>
    count > 0 ? count : Number.isFinite(least) ? least : 1
  );
  return {
    name: view.name,
    ...(handle === undefined ? {} : { by: `@${handle}` }),
    summary: view.summary,
    ...(known
      ? {
          colours: {
            codes: view.colours,
            name: colourName(view.colours),
            weights
          },
          curve: view.curveByType.map(({ type, counts }) => ({
            type,
            counts
          }))
        }
      : {}),
    commanders,
    list:
      columns === undefined
        ? {
            summed: groups
              .slice(0, SUMMED.types)
              .map(({ title, count, rows }) => ({
                title,
                count,
                cards: rows.slice(0, SUMMED.cards),
                more: Math.max(0, rows.length - SUMMED.cards)
              }))
          }
        : { columns },
    legal: formats.filter(({ legal }) => legal).map(({ name }) => name),
    cards: keyCards(view, CARDS).map(({ quantity, name, costs }) => ({
      quantity,
      name,
      costs
    })),
    ...(view.cover === undefined ? {} : { cover: view.cover })
  };
};

/** "Pioneer", "Pioneer and Historic", "Pioneer, Historic and Timeless". */
const listed = (names: readonly string[]): string =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : (names[0] ?? "");

const bytes = (text: string): number => new TextEncoder().encode(text).length;

/** The deck in a few sentences, for a link's preview and for search results: what kind of deck it is, where it can be played, what it plays and whose it is. Nothing is said that the card data could not tell. */
export const describe = (preview: Preview): string => {
  const sentences = (cards: number): string[] => [
    `${[preview.colours?.name, preview.summary].filter(Boolean).join(" · ")}.`,
    // The first three, in the order formats are listed in, the narrower first: a deck legal in many says little more for naming them all, and the picture has room for three.
    ...(preview.legal.length > 0
      ? [`Legal in ${listed(preview.legal.slice(0, 3))}.`]
      : []),
    ...(cards > 0
      ? [
          `Plays ${listed(
            preview.cards
              .slice(0, cards)
              .map(({ quantity, name }) => `${quantity} ${name}`)
          )}.`
        ]
      : []),
    `A Magic: The Gathering deck${preview.by === undefined ? "" : ` by ${preview.by}`}.`
  ];
  let cards = preview.cards.length;
  while (cards > 0 && bytes(sentences(cards).join(" ")) > LONGEST) {
    cards -= 1;
  }
  return sentences(cards).join(" ");
};

/** What the picture shows, in words, for whoever cannot see it. */
export const pictureAlt = (preview: Preview): string =>
  [
    `${preview.name}${preview.by === undefined ? "" : `, a deck by ${preview.by}`}: ${preview.summary}`,
    preview.colours ? `, ${preview.colours.name}` : "",
    preview.legal.length > 0
      ? `, legal in ${listed(preview.legal.slice(0, 3))}`
      : "",
    preview.curve ? ", with its mana curve" : "",
    preview.cards.length > 0
      ? `${preview.curve ? " and" : ", with"} its key cards: ${listed(preview.cards.map(({ name }) => name))}`
      : "",
    preview.cover
      ? `. The art is ${preview.cover.name}'s, by ${preview.cover.artist}.`
      : "."
  ].join("");

/** A short name for this version of the preview, which the picture's address carries: a deck renamed or changed has a new picture at a new address, where a platform that keeps pictures by their address (Discord, Facebook) would otherwise show the old one. */
export const versionOf = async (preview: Preview): Promise<string> =>
  new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(preview))
    )
  )
    .slice(0, 8)
    .toHex();
