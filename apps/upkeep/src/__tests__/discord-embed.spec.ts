import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { importArena } from "@mtgkit/arena/deck";
import { viewDeck, type Catalogue } from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import emoji from "../../../../.github/assets/discord-emoji/emoji.json" with { type: "json" };
import { costText, discordEmbed } from "../discord-embed.ts";
import {
  catalogue as commanderCards,
  commanderDeck
} from "./commander-deck.ts";

// Discord's limits, as its Component Embeds page gives them: the bytes of the script's text, escapes counted at their full length, and the components, the Container among them.
const MOST_BYTES = 3000;
const MOST_COMPONENTS = 40;

// The 60-card deck and its card data are the Arena package's fixtures, real cards as Scryfall gives them.
const fixtures = join(
  dirname(createRequire(import.meta.url).resolve("@mtgkit/arena/package.json")),
  "src/__fixtures__"
);
const catalogue: Catalogue = JSON.parse(
  readFileSync(join(fixtures, "catalogue.json"), "utf8")
);
const phoenix = importArena(
  readFileSync(join(fixtures, "izzet-phoenix.txt"), "utf8"),
  catalogue,
  "2026-12-10T22:00:00.000Z"
);

const url = "https://upkeep.test/at/did:plc:alice/3lbq5m2hxfk2o";

// A symbol's emoji as Discord's markdown writes it, from the ids the owner recorded.
const mapped: Record<string, { name: string; id: string } | undefined> = emoji;
const e = (symbol: string): string => {
  const found = mapped[symbol];
  if (found === undefined) {
    throw new Error(`No emoji for ${symbol}`);
  }
  return `<:${found.name}:${found.id}>`;
};

// What Discord reads: one Container, as the only thing in the payload, and the components in it.
const payload = v.strictObject({
  component: v.object({
    type: v.literal(17),
    components: v.array(
      v.object({
        type: v.number(),
        content: v.optional(v.string()),
        components: v.optional(v.array(v.record(v.string(), v.unknown())))
      })
    )
  })
});
type Container = v.InferOutput<typeof payload>["component"];
const parse = (text: string | undefined): Container =>
  v.parse(payload, JSON.parse(text ?? "")).component;

// Every component has a type, and nothing else in a payload does: a `"type":` in user text is escaped.
const count = (text: string | undefined): number =>
  (text?.match(/"type":/gu) ?? []).length;

const bytes = (text: string | undefined): number =>
  Buffer.byteLength(text ?? "");

// The text of each Text Display.
const texts = (top: Container): string[] =>
  top.components.flatMap(({ type, content }) =>
    type === 10 && content !== undefined ? [content] : []
  );

const lines = (text: string | undefined): string[] =>
  texts(parse(text)).flatMap((content) => content.split("\n"));

const slot = (
  name: string,
  section: string,
  quantity = 1
): Deck["slots"][number] => ({
  card: { $type: "dev.mtgkit.test.defs#cardRef", name },
  quantity,
  section
});

const embedOf = (
  deck: Deck,
  cards: Catalogue,
  handle: string | undefined = "alice.test"
): string | undefined =>
  discordEmbed({
    view: viewDeck(deck, cards),
    format: deck.format,
    handle,
    url
  });

describe("a card's cost in Discord", () => {
  // A cost read as symbols is what a player scans a list for; each symbol is the MTGKit application's emoji, which the owner's test saw drawn inline on desktop and iOS.
  it("draws each symbol as its emoji, hybrid, Phyrexian, X and {2/W} among them", () => {
    expect(costText([["{X}", "{W/U}", "{B/P}", "{G/W/P}", "{2/W}"]])).toBe(
      `${e("{X}")}${e("{W/U}")}${e("{B/P}")}${e("{G/W/P}")}${e("{2/W}")}`
    );
  });

  // Drawn at the size of a line of text, these two are pills nobody can read: Gleemax's cost is a million, and written so.
  it("writes {100} and {1000000} as text, as Scryfall writes them", () => {
    expect(costText([["{1000000}"]])).toBe("{1000000}");
    expect(costText([["{100}"], ["{R}"]])).toBe(`{100} // ${e("{R}")}`);
  });

  // A symbol the application has no emoji for is still the card's cost, and Scryfall's notation is how players read one.
  it("writes a symbol it has no emoji for as text", () => {
    expect(costText([["{1}", "{C/P}"]])).toBe(`${e("{1}")}{C/P}`);
  });

  // A card of two sides is cast by its front; its back has no cost to pay. A split card is cast by either half, so both are its cost.
  it("gives a card of two sides its front's cost, a split card both halves', and a land none", () => {
    const shown = lines(embedOf(phoenix, catalogue));
    expect(shown).toContain(`2× Thing in the Ice ${e("{1}")}${e("{U}")}`);
    expect(shown).toContain(
      `2× Brazen Borrower ${e("{1}")}${e("{U}")}${e("{U}")}`
    );
    expect(shown).toContain(
      `2× Expansion // Explosion ${e("{U/R}")}${e("{U/R}")} // ${e("{X}")}${e("{U}")}${e("{U}")}${e("{R}")}${e("{R}")}`
    );
    expect(shown).toContain("4× Riverglide Pathway");
    expect(shown).toContain("4× Steam Vents");
  });

  // Without Scryfall's data a deck is still its names: the list says what it can, and no cost is made up.
  it("lists a card with no card data by its name alone", () => {
    expect(lines(embedOf(phoenix, { sets: [], cards: [] }))).toContain(
      "4× Arclight Phoenix"
    );
  });
});

describe("user text in Discord's markdown", () => {
  const hostile = "**@everyone** [x](https://evil)";
  const deck: Deck = {
    ...phoenix,
    name: hostile,
    format: "<@123> # big\n> quote",
    slots: [
      {
        card: {
          $type: "dev.mtgkit.test.defs#cardRef",
          name: "<:pwned:1> <#42> @here `code` ~~gone~~ ||spoiler|| _x_ \\"
        },
        quantity: 1,
        section: "mainboard"
      }
    ]
  };
  const [heading = "", list = ""] = texts(parse(embedOf(deck, catalogue)));

  // A deck's name is anyone's to write, and the embed is shown to a whole server under the app's name: it must read as the words it is, ping nobody, and link nowhere but to the deck.
  it("keeps a deck's name as its words, in a heading that links only to the deck", () => {
    expect(heading.split("\n")[0]).toBe(
      String.raw`## [\*\*\@everyone\*\* \[x\]\(https\://evil\)](${url})`
    );
  });

  // Mentions, custom emoji, channels, code, strikes and spoilers are each one character away: every one of them is escaped, and a line break in a name cannot start a heading or a quote of its own.
  it("leaves no mention, emoji, link or markup in a card's name or the deck's format", () => {
    expect(heading.split("\n")[2]).toBe(
      String.raw`1 cards · \<\@123\> \# big \> quote`
    );
    expect(list).toBe(
      [
        "**Deck**",
        String.raw`1× \<\:pwned\:1\> \<\#42\> \@here \`code\` \~\~gone\~\~ \|\|spoiler\|\| \_x\_ \\`
      ].join("\n")
    );
  });

  it("says whose deck it is without a mention", () => {
    expect(
      texts(parse(embedOf(phoenix, catalogue, "everyone.example")))[0]?.split(
        "\n"
      )[1]
    ).toBe(String.raw`A deck by \@everyone.example`);
  });

  // `<` is written `\u003c` in the page, so that no text in the payload can close its script.
  it("writes no < into the page", () => {
    expect(embedOf(deck, catalogue)).not.toContain("<");
  });
});

describe("discord's limits", () => {
  // Past 3,000 bytes, or 40 components, Discord drops the payload, and can show no preview at all.
  it("fits a 60-card deck and its sideboard whole", () => {
    const text = embedOf(phoenix, catalogue);
    expect(bytes(text)).toBeLessThanOrEqual(MOST_BYTES);
    expect(count(text)).toBeLessThanOrEqual(MOST_COMPONENTS);
    const list = texts(parse(text))[1] ?? "";
    expect(list).toMatch(/^\*\*Deck\*\*\n4× Arclight Phoenix /u);
    expect(list).toMatch(/\n\n\*\*Sideboard\*\*\n/u);
    expect(list).not.toMatch(/more cards?$/u);
  });

  it("cuts a 100-card Commander deck at a whole line, under the limits, and says how many cards are left out", () => {
    const text = embedOf(commanderDeck, commanderCards);
    expect(bytes(text)).toBeLessThanOrEqual(MOST_BYTES);
    expect(count(text)).toBeLessThanOrEqual(MOST_COMPONENTS);
    const list = (texts(parse(text))[1] ?? "").split("\n");
    const shown = list
      .map((line) => /^(?<copies>\d+)× /u.exec(line)?.groups?.["copies"])
      .reduce((total, copies) => total + Number(copies ?? 0), 0);
    const left = /^…and (?<left>\d+) more cards$/u.exec(list.at(-1) ?? "")
      ?.groups?.["left"];
    // Every card is either shown or counted: 100 in all.
    expect(shown + Number(left)).toBe(100);
    expect(Number(left)).toBeGreaterThan(0);
    // Every line shown is whole: the emoji of its cost are all there.
    for (const line of list.slice(0, -1).filter((at) => at.includes("×"))) {
      expect(line).toMatch(
        /^\d+× [^<]+(?: (?:<:mana_\w+:\d+>|\{\w+\}| \/\/ )+)?$/u
      );
    }
  });

  // The payload is as full as it can be: what is left of the 3,000 bytes is less than a line of a card with a cost.
  it("shows as many lines as fit", () => {
    const text = embedOf(commanderDeck, commanderCards) ?? "";
    expect(MOST_BYTES - bytes(text)).toBeLessThan(150);
  });

  // A whole button needs its address; one Discord refuses takes the preview with it, so the page offers none and the Open Graph card is shown.
  it("offers no embed for an address longer than a button takes", () => {
    expect(
      discordEmbed({
        view: viewDeck(phoenix, catalogue),
        url: `https://upkeep.test/at/${"x".repeat(500)}`
      })
    ).toBeUndefined();
  });

  it("ends with a link button to the deck, the only kind an embed may have", () => {
    const [button] =
      parse(embedOf(phoenix, catalogue)).components.at(-1)?.components ?? [];
    expect(button).toEqual({
      type: 2,
      style: 5,
      label: "Open the deck",
      url
    });
  });
});

describe("the order of the list", () => {
  // A record in any order: Arena's sections are its own, whatever order a tool wrote the slots in.
  const deck: Deck = {
    ...phoenix,
    slots: [
      slot("Abrade", "sideboard", 2),
      slot("Island", "mainboard", 5),
      slot("Opt", "mainboard", 4),
      slot("Arclight Phoenix", "mainboard", 4),
      slot("Narset, Parter of Veils", "maybeboard"),
      slot("Gyruda, Doom of Depths", "companion"),
      slot("Thing in the Ice", "commander")
    ]
  };

  // A deck is read in Arena's order: who leads it, its companion, the deck, then what it brings in. The maybeboard is the owner's notes, which Arena does not export.
  it("lists Arena's sections in Arena's order, and no maybeboard", () => {
    expect(
      (texts(parse(embedOf(deck, catalogue)))[1] ?? "")
        .split("\n")
        .filter((line) => line.startsWith("**"))
    ).toEqual(["**Commander**", "**Companion**", "**Deck**", "**Sideboard**"]);
  });

  // By type as the deck's page lists it: spells before lands, so that a deck cut short loses its lands, which say least, before any spell.
  it("lists each section by card type, lands last", () => {
    const list = texts(parse(embedOf(deck, catalogue)))[1] ?? "";
    expect(list.indexOf("4× Arclight Phoenix")).toBeLessThan(
      list.indexOf("4× Opt")
    );
    expect(list.indexOf("4× Opt")).toBeLessThan(list.indexOf("5× Island"));
  });

  // A list cut to fit loses its last lines, so within a type the cards that say most about the deck go first: legendary cards, then, where a commander leads, the cards Commander decks play most before a costlier one they play less.
  it("lists first, within each type, the cards likely to matter most to the deck", () => {
    const ranked: Catalogue = {
      ...commanderCards,
      cards: commanderCards.cards.map((card) =>
        card.name === "Wood Elves" ? { ...card, edhrec_rank: 1 } : card
      )
    };
    const list = texts(parse(embedOf(commanderDeck, ranked)))[1] ?? "";
    const order = [
      "Vorinclex, Monstrous Raider",
      "Tekuthal, Inquiry Dominus",
      "Wood Elves",
      "Deepglow Skate"
    ].map((name) => list.indexOf(`1× ${name}`));

    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });

  // Cut short, the commander is what the deck is: it is never what is left out.
  it("keeps the commander and the main deck before the sideboard when the deck is cut", () => {
    const cut: Deck = {
      ...commanderDeck,
      slots: [
        ...commanderDeck.slots.filter(({ section }) => section !== "commander"),
        slot("Swords to Plowshares", "sideboard"),
        ...commanderDeck.slots.filter(({ section }) => section === "commander")
      ]
    };
    const list = texts(parse(embedOf(cut, commanderCards)))[1] ?? "";
    expect(list).toMatch(/^\*\*Commander\*\*\n1× Atraxa, Praetors' Voice /u);
    expect(list).not.toContain("Sideboard");
  });
});
