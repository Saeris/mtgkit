// What a link to a deck unfurls as, where it is pasted (Discord, Bluesky, Slack, Mastodon, Messages): the deck in a line of words, and the picture of it that the link's card shows (src/preview-picture.tsx). Whatever unfurls the link reads the page's head and runs none of its script, so both are made on the server, from what the deck's page already has.
import {
  colourName,
  keyCards,
  type Art,
  type DeckView
} from "@mtgkit/decklist-tile/view";
import type { Legality } from "./legality.ts";

/** The picture's size: what Open Graph, X's large card, Discord and Bluesky all show a link's picture at, about 1.91 to 1. */
export const WIDTH = 1200;
export const HEIGHT = 630;

/** What a deck's preview says of it: all of it from the view of the deck its page shows, and no more than the picture has room for. */
export interface Preview {
  name: string;
  /** Whose deck it is, as `@handle`. */
  by?: string;
  /** The number of cards in the deck, and in its sideboard. */
  summary: string;
  /** The deck's colours in the order Magic lists them, and what players call them. Neither when no card data could be had, as nothing then says what colours the deck is. */
  colours?: { codes: string[]; name: string };
  /** How many of the deck's spells have each mana value, from 0 to 7 and more. Not without card data, which is where mana values come from. */
  curve?: number[];
  /** The formats the deck is legal in, in the order @mtgkit/formats lists them, the narrower first. */
  legal: string[];
  /** The cards the deck is about, with their costs. */
  cards: Array<{ quantity: number; name: string; costs: string[][] }>;
  /** The card that stands for the deck, its art and who made it. */
  cover?: Art & { name: string };
}

// As many cards as the picture has room to name.
const CARDS = 4;
// Discord cuts a description at 350 bytes, and Bluesky's card shows about three lines of one. What is past this is left out a card at a time, not cut mid-word.
const LONGEST = 300;

/** The deck's preview, from its view and its legality, as its page has them. */
export const previewOf = (
  view: DeckView,
  formats: readonly Legality[],
  handle?: string
): Preview => {
  const known = view.boards.some(({ rows }) =>
    rows.some(({ card }) => card !== undefined)
  );
  return {
    name: view.name,
    ...(handle === undefined ? {} : { by: `@${handle}` }),
    summary: view.summary,
    ...(known
      ? {
          colours: {
            codes: view.colours,
            name: colourName(view.colours)
          },
          curve: view.curve
        }
      : {}),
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
      ? `${preview.curve ? " and" : ", with"} the cards it plays most: ${listed(preview.cards.map(({ name }) => name))}`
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
