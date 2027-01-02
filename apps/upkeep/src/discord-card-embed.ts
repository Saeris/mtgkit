// What a link to a card unfurls as in Discord: a component embed, as a deck's page has (src/discord-embed.ts), which Discord draws in place of the Open Graph card. The card's name as a heading that links to its page, with its cost; what each face says, its type, its stats and its text, every symbol that has one drawn as the MTGKit Discord application's mana emoji; the card's picture beside it, each side of a card that has two beside what that side says; where it may be played; and buttons to its page and to Scryfall's. Built from what the card's page already has (src/card.ts), so it reads nothing, and the picture is asked of Scryfall's image host by Discord, as the Open Graph card's is.
import type { Face } from "@mtgkit/decklist-tile/view";
import type { CardPage } from "./card.ts";
import {
  bytes,
  costText,
  inert,
  LONGEST_URL,
  MOST_BYTES,
  serialise
} from "./discord-embed.ts";

/** "Pioneer", "Pioneer and Modern", "Pioneer, Modern and Legacy". */
const listed = (names: readonly string[]): string =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
    : (names[0] ?? "");

/** Words of a card as Discord draws them: each symbol as its emoji, or as Scryfall writes it where it has none (`{T}`), and the rest inert, since a card's text has what Discord's markdown reads as markup (`*` for a power set by an ability, `:` after every cost). */
const drawn = (text: string): string =>
  text
    .split(/(?<symbol>\{[^}]+\})/u)
    .map((part) => (part.startsWith("{") ? costText([[part]]) : inert(part)))
    .join("");

/** A paragraph of a card's text, its reminder text in italics, as the card prints it and its page shows it. One that begins as an item of a list does (`1. Name a mood.`, on a card of Unfinity's) is kept from being drawn as one, which would number it again. */
const paragraph = (text: string): string =>
  text
    .split(/(?<reminder>\([^)]*\))/u)
    .map((part) => (part.startsWith("(") ? `*${drawn(part)}*` : drawn(part)))
    .join("")
    .replace(/^(?<number>\d*)(?=[-.] )/u, "$<number>\\");

/** Where the card may be played, in a sentence for each way it stands: legal, restricted, banned. A card legal nowhere a deck is built for, a token or a card of an Un-set, says that. */
const standing = (standings: CardPage["standings"]): string => {
  const said = ["Legal", "Restricted", "Banned"].flatMap((word) => {
    const names = standings
      .filter((found) => found.standing === word)
      .map(({ name }) => name);
    return names.length === 0 ? [] : [`${word} in ${listed(names)}.`];
  });
  return said.length === 0 ? "Not legal in any format." : said.join(" ");
};

export interface CardEmbed {
  page: Pick<
    CardPage,
    "name" | "faces" | "standings" | "picture" | "scryfall" | "tint"
  >;
  /** The card's page, absolute. */
  url: string;
}

/**
 * The card's component embed: the text of the page's `discord:component-embed` script. A side of the card is a Section, what its faces say beside its picture, or that text alone for a card with no picture; a card of one side has one, a card that turns over two, and both halves of a split card are on the one side they are printed on. As much of the card's text as fits in Discord's 3,000 bytes is shown, cut at a whole paragraph and ended `…`, a face's name, cost and type before any of its text. Nothing, when not even that fits or an address is longer than a button can take: Discord then shows the Open Graph card.
 */
export const cardEmbed = ({ page, url }: CardEmbed): string | undefined => {
  const { name, faces, standings, picture, scryfall, tint } = page;
  if (url.length > LONGEST_URL || scryfall.length > LONGEST_URL) {
    return undefined;
  }
  // The faces that share a picture are one side, as the card's page shows them (`sidesOf` in pages/decks/_view.tsx).
  const sides: Face[][] = [];
  for (const face of faces) {
    const side = face.image === undefined ? sides.at(-1) : undefined;
    if (side === undefined) {
      sides.push([face]);
    } else {
      side.push(face);
    }
  }
  const [only] = faces.length === 1 ? faces : [];
  // A card of one face is named once, by the heading, and its cost is beside that name.
  const cost = only === undefined ? "" : costText([only.cost]);
  const heading = `## [${inert(name)}](${url})${cost === "" ? "" : ` ${cost}`}`;
  const paragraphs = faces.map(({ text }) =>
    text === "" ? [] : text.split("\n")
  );
  const every = paragraphs.reduce((total, { length }) => total + length, 0);
  // The payload with the first `shown` paragraphs of the card's text, counted across its faces in the order they are printed.
  const payload = (shown: number): string => {
    let left = shown;
    const said = (face: Face): string => {
      const all = paragraphs[faces.indexOf(face)] ?? [];
      const kept = all.slice(0, left);
      left -= kept.length;
      const faceCost = costText([face.cost]);
      const kind = [face.type, face.stats].filter(Boolean).join(" · ");
      return [
        ...(only === undefined
          ? [`### ${inert(face.name)}${faceCost === "" ? "" : ` ${faceCost}`}`]
          : []),
        ...(kind === "" ? [] : [`**${inert(kind)}**`]),
        ...kept.map(paragraph),
        ...(kept.length < all.length ? ["…"] : [])
      ].join("\n");
    };
    return serialise({
      component: {
        type: 17,
        ...(tint === undefined
          ? {}
          : { accent_color: Number.parseInt(tint.slice(1), 16) }),
        // Eleven components at most for a card of two sides, the Container, each side's Section, Text Display and Thumbnail, the line of where it is played, the row and its two buttons, of the 40 a payload may have.
        components: [
          ...sides.map((side, at) => {
            const [first] = side;
            const text = {
              type: 10,
              content: [...(at === 0 ? [heading] : []), ...side.map(said)].join(
                "\n"
              )
            };
            // A Section is text beside something, so a side with no picture is its text alone.
            return first?.image === undefined
              ? text
              : {
                  type: 9,
                  components: [text],
                  accessory: {
                    type: 11,
                    media: {
                      // The JPEG of the side, by the printing the page shows: the front's is the page's own picture, and a back's is at the same address under `back`.
                      url: first.image.includes("/back/")
                        ? picture.replace("/front/", "/back/")
                        : picture
                    },
                    description: `${side.map((face) => face.name).join(" // ")}, the card`
                  }
                };
          }),
          { type: 10, content: standing(standings) },
          {
            type: 1,
            components: [
              { type: 2, style: 5, label: "Open the card", url },
              { type: 2, style: 5, label: "View on Scryfall", url: scryfall }
            ]
          }
        ]
      }
    });
  };
  // A card's text is a dozen paragraphs at most, so each count is tried, the whole first, and that is the only one written for all but a few cards.
  for (let shown = every; shown >= 0; shown -= 1) {
    const written = payload(shown);
    if (bytes(written) <= MOST_BYTES) {
      return written;
    }
  }
  return undefined;
};
