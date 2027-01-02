// What a link to a deck unfurls as in Discord: a component embed, which Discord reads from a script in the page's head (`discord:component-embed`) and draws in place of the Open Graph card, as a heading that links to the deck, whose deck it is, and its list, each card's cost drawn as the MTGKit Discord application's mana emoji. Discord shows the Open Graph card when the embed cannot be shown, so those tags stay as they are (pages/at/). Built from the view the deck's page already has, so it reads nothing and asks nothing of anyone, and is string work alone: a quarter of a millisecond for a 100-card Commander deck (1.3 ms the first time), measured with Node on a Windows desktop, well inside the 10 ms of CPU a request may spend.
import {
  byImpact,
  byType,
  ledByCommander,
  tint,
  type DeckView
} from "@mtgkit/decklist-tile/view";
import { formats } from "@mtgkit/formats";
// The emoji's ids, as the owner recorded them on uploading them (`vp run discord-emoji` writes the file and keeps the ids). Read where they are kept, so that there is one copy to keep up to date.
import emoji from "../../../.github/assets/discord-emoji/emoji.json" with { type: "json" };

/** The most a payload may be, in bytes of the script's text as the page has it, escapes at their full length (Discord's Component Embeds page). */
export const MOST_BYTES = 3000;
/** The longest a link button's address may be. */
export const LONGEST_URL = 512;

const emojiOf: Record<string, { name: string; id: string } | undefined> = emoji;

// At the size Discord draws an emoji in a line of text, these two are pills too wide to read (.github/assets/discord-emoji/README.md, "Legibility").
const asText = new Set(["{100}", "{1000000}"]);

// Arena's sections, as it names them, in its order. A maybeboard is the deck's owner's own notes, and not a part of the deck that Arena exports.
const sections = new Set(["commander", "companion", "mainboard", "sideboard"]);

/**
 * User text made inert in Discord's markdown: a line of its own words, and nothing else. A deck's name, its owner's handle and a card known only by the name its record gives it are anyone's to write, and the embed is seen by a whole server under the app's name. Every character that marks something up is escaped with a backslash, which Discord shows as the character: bold and the rest (`*_~|`), headings and quotes (`#>`), links (`[]()`, and `:` so that `https://` is not a link either), code (`` ` ``), mentions (`@everyone`, `@here`, and `<@…>`, `<#…>` and custom emoji `<:…:…>`, by `@`, `<` and `:`), and the backslash itself. Line breaks become spaces, so that no line starts with user text.
 */
export const inert = (text: string): string =>
  text
    .replaceAll(/[\r\n\u0085\u2028\u2029]+/gu, " ")
    .replaceAll(/[\\*_~|>#[\]()`<@:]/gu, "\\$&");

/** A card's cost as Discord draws it: each symbol as its mana emoji, and one without an emoji (or too wide to read as one) in Scryfall's notation. The costs are face by face, as a view of the deck has them: one for a card of two sides, which is its front's, and two for a split card. */
export const costText = (costs: ReadonlyArray<readonly string[]>): string =>
  costs
    .map((cost) =>
      cost
        .map((symbol) => {
          const found = asText.has(symbol) ? undefined : emojiOf[symbol];
          return found === undefined || found.id === ""
            ? inert(symbol)
            : `<:${found.name}:${found.id}>`;
        })
        .join("")
    )
    .join(" // ");

interface Line {
  /** The section's heading, on the section's first line. */
  heading?: string;
  text: string;
  quantity: number;
}

/** The deck's lines, in the order they are shown and are kept when the payload is cut: its commander, its companion, its main deck and its sideboard, each by card type as its page lists them, so that its lands, which cost nothing to read, come last and are the first left out. Within a type the cards likely to matter most to the deck come first ({@link byImpact}), so that what a cut leaves out is what says least about it. */
const linesOf = (view: DeckView): Line[] =>
  view.boards
    .filter(({ key }) => sections.has(key))
    .flatMap(({ title, rows }) =>
      byType(rows)
        .flatMap(({ rows: grouped }) =>
          byImpact(grouped, { commander: ledByCommander(view) })
        )
        .map(({ quantity, name, costs }, at) => {
          // A land has no cost, nor a card the catalogue does not have.
          const cost = costText(costs);
          return {
            ...(at === 0 ? { heading: `**${title}**` } : {}),
            text: `${quantity}× ${inert(name)}${cost === "" ? "" : ` ${cost}`}`,
            quantity
          };
        })
    );

/** How many cards the lines are, counting every copy. */
const copies = (lines: readonly Line[]): number =>
  lines.reduce((total, { quantity }) => total + quantity, 0);

/** "…and 23 more cards", for what is not shown. */
const more = (count: number): string =>
  `…and ${count} more card${count === 1 ? "" : "s"}`;

/** The payload's text, as it goes in the script: JSON whose every `<` is written `\u003c`, so that nothing in it can close the script or open a comment. */
export const serialise = (payload: unknown): string =>
  JSON.stringify(payload).replaceAll("<", String.raw`\u003c`);

export const bytes = (text: string): number =>
  new TextEncoder().encode(text).length;

export interface Embed {
  view: DeckView;
  /** The format the record says the deck is for, by its key. */
  format?: string | undefined;
  /** Its owner's handle, without the `@`. */
  handle?: string | undefined;
  /** The deck's page, absolute. */
  url: string;
}

/**
 * The deck's component embed: the text of the page's `discord:component-embed` script. Its heading is the deck's name, linking to its page, then whose deck it is and its size and format; then its list, section by section, as Arena names them, each line its count, its name and its cost; and a button to its page. As many lines as fit in Discord's 3,000 bytes are shown, in the order {@link linesOf} gives, cut at a whole line and ended by how many cards are left out. Nothing, when not even the heading fits, or the page's address is longer than a button can take: Discord then shows the Open Graph card.
 */
export const discordEmbed = ({
  view,
  format,
  handle,
  url
}: Embed): string | undefined => {
  if (url.length > LONGEST_URL) {
    return undefined;
  }
  const named = formats.find(({ key }) => key === format)?.name ?? format;
  const heading = [
    `## [${inert(view.name)}](${url})`,
    ...(handle === undefined ? [] : [`A deck by ${inert(`@${handle}`)}`]),
    // The count first, so that the format, which a record may give in any words, does not start a line.
    [view.summary, ...(named === undefined ? [] : [inert(named)])].join(" · ")
  ].join("\n");
  const colour = tint(view.colours[0] ?? "");
  const lines = linesOf(view);
  // The payload with the first `shown` lines, and what is left out said in one more.
  const payload = (shown: number): string => {
    const kept = lines.slice(0, shown);
    const list = [
      // A blank line before each section but the first.
      ...kept.flatMap(({ heading: title, text }, at) =>
        title === undefined ? [text] : [...(at === 0 ? [] : [""]), title, text]
      ),
      ...(shown < lines.length ? [more(copies(lines) - copies(kept))] : [])
    ].join("\n");
    return serialise({
      component: {
        type: 17,
        ...(colour === undefined
          ? {}
          : { accent_color: Number.parseInt(colour.slice(1), 16) }),
        // Five components at most, the Container, its two Text Displays, the row and its button, of the 40 a payload may have.
        components: [
          { type: 10, content: heading },
          ...(list === "" ? [] : [{ type: 10, content: list }]),
          {
            type: 1,
            components: [{ type: 2, style: 5, label: "Open the deck", url }]
          }
        ]
      }
    });
  };
  const whole = payload(lines.length);
  if (bytes(whole) <= MOST_BYTES) {
    return whole;
  }
  // The most lines that fit, found by halving: each line adds more than what the count of cards left out can save, so the payload grows with every line until the last, which drops that count. That is nine payloads written for the 85 lines of a Commander deck, the whole and the last among them, in place of one for each line.
  let fits = -1;
  for (let low = 0, high = lines.length - 1; low <= high;) {
    const middle = Math.floor((low + high) / 2);
    if (bytes(payload(middle)) <= MOST_BYTES) {
      fits = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return fits < 0 ? undefined : payload(fits);
};
