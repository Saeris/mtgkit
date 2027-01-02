import { createCardIndex, type CardIndex } from "@mtgkit/scrykit/dataset";
import * as v from "valibot";
import { beforeAll, describe, expect, it } from "vitest";
import emoji from "../../../../.github/assets/discord-emoji/emoji.json" with { type: "json" };
import { pageOf, type CardPage } from "../card.ts";
import { cardEmbed } from "../discord-card-embed.ts";
import { buildIndex, objectsOf } from "./card-index.ts";

// Discord's limits, as its Component Embeds page gives them: the bytes of the script's text, escapes counted at their full length, and the components, the Container among them.
const MOST_BYTES = 3000;
const MOST_COMPONENTS = 40;

// Real cards, as the card index keeps them, by their Oracle ids.
const URO = "ee302659-59ed-4eef-babe-451b9ccf7f14";
const ELVES = "68954295-54e3-4303-a6bc-fc4547a4e3a3";
const DELVER = "edd531b9-f615-4399-8c8c-1c5e18c4acbf";
const FIRE_ICE = "ae92942b-919c-4ea9-b693-85fcef765d5a";
// A Giant token, which no deck is built with.
const GIANT = "22be49fa-33a6-47fa-9bfc-f06e044d3cdc";
const EVERY = [URO, ELVES, DELVER, FIRE_ICE, GIANT];

// A symbol's emoji as Discord's markdown writes it, from the ids the owner recorded.
const mapped: Record<string, { name: string; id: string } | undefined> = emoji;
const e = (symbol: string): string => {
  const found = mapped[symbol];
  if (found === undefined) {
    throw new Error(`No emoji for ${symbol}`);
  }
  return `<:${found.name}:${found.id}>`;
};

// What Discord reads: one Container, as the only thing in the payload. A side of the card with its picture is a Section, a Text Display beside a Thumbnail; the rest are Text Displays and the row of buttons.
const text = v.strictObject({ type: v.literal(10), content: v.string() });
const payload = v.strictObject({
  component: v.strictObject({
    type: v.literal(17),
    accent_color: v.optional(v.number()),
    components: v.array(
      v.union([
        text,
        v.strictObject({
          type: v.literal(9),
          components: v.tuple([text]),
          accessory: v.strictObject({
            type: v.literal(11),
            media: v.strictObject({ url: v.string() }),
            description: v.string()
          })
        }),
        v.strictObject({
          type: v.literal(1),
          // A link button with any other key is a payload Discord refuses whole.
          components: v.array(
            v.strictObject({
              type: v.literal(2),
              style: v.literal(5),
              label: v.string(),
              url: v.string()
            })
          )
        })
      ])
    )
  })
});
type Part = v.InferOutput<typeof payload>["component"]["components"][number];
const parse = (written: string | undefined): Part[] =>
  v.parse(payload, JSON.parse(written ?? "")).component.components;

/** What each side of the card says, and the picture beside it. */
const sides = (
  written: string | undefined
): { lines: string[]; picture?: string; alt?: string }[] =>
  parse(written)
    .slice(0, -2)
    .map((part) =>
      part.type === 9
        ? {
            lines: part.components[0].content.split("\n"),
            picture: part.accessory.media.url,
            alt: part.accessory.description
          }
        : { lines: part.type === 10 ? part.content.split("\n") : [] }
    );

const bytes = (written: string | undefined): number =>
  Buffer.byteLength(written ?? "");

const url = (oracle: string): string => `https://upkeep.test/cards/${oracle}`;

describe("a card's Discord embed", () => {
  let index: CardIndex;
  beforeAll(async () => {
    const objects = await objectsOf(await buildIndex());
    index = createCardIndex({
      // oxlint-disable-next-line typescript/require-await -- a store answers with a promise.
      get: async (key) => objects.get(key) ?? null
    });
  });

  const pageBy = async (oracle: string): Promise<CardPage> => {
    const {
      found: [card]
    } = await index.lookup([{ oracle_id: oracle }]);
    if (card === undefined) {
      throw new Error(`The index has no card ${oracle}`);
    }
    return pageOf({ card });
  };
  const embedBy = async (oracle: string): Promise<string | undefined> =>
    cardEmbed({ page: await pageBy(oracle), url: url(oracle) });

  // The name is the way to the card's page, and a cost read as symbols is what a player knows a card by: a card of one face has both on the one line.
  it("heads a card with its name, linking to its page, and its cost in mana emoji", async () => {
    const [front] = sides(await embedBy(URO));
    expect(front?.lines[0]).toBe(
      `## [Uro, Titan of Nature's Wrath](${url(URO)}) ${e("{1}")}${e("{G}")}${e("{U}")}`
    );
    expect(front?.lines[1]).toBe("**Legendary Creature — Elder Giant · 6/6**");
  });

  // A card's text is full of costs, and Discord's markdown would read their punctuation as its own: the colon after a cost is only a colon, a symbol with no emoji is written as Scryfall writes it, and reminder text is in italics as the card prints it.
  it("writes what the card says with its symbols drawn, its reminder text in italics, and nothing read as markup", async () => {
    const [elves] = sides(await embedBy(ELVES));
    expect(elves?.lines.at(-1)).toBe(String.raw`{T}\: Add ${e("{G}")}.`);
    const [uro] = sides(await embedBy(URO));
    expect(uro?.lines.at(-1)).toBe(
      String.raw`Escape—${e("{G}")}${e("{G}")}${e("{U}")}${e("{U}")}, Exile five other cards from your graveyard. *\(You may cast this card from your graveyard for its escape cost.\)*`
    );
  });

  // A card that turns over is two cards to look at: each side is said beside its own picture, the back's at the address Scryfall keeps a back at, a JPEG of the printing the page shows.
  it("shows each side of a card that turns over beside that side's picture", async () => {
    const { picture } = await pageBy(DELVER);
    const [front, back, ...more] = sides(await embedBy(DELVER));
    expect(more).toHaveLength(0);
    expect(front?.lines.slice(0, 3)).toStrictEqual([
      `## [Delver of Secrets // Insectile Aberration](${url(DELVER)})`,
      `### Delver of Secrets ${e("{U}")}`,
      "**Creature — Human Wizard · 1/1**"
    ]);
    expect(front?.picture).toBe(picture);
    expect(picture).toMatch(/\/normal\/front\/.+\.jpg$/u);
    expect(front?.alt).toBe("Delver of Secrets, the card");
    expect(back?.lines).toStrictEqual([
      "### Insectile Aberration",
      "**Creature — Human Insect · 3/2**",
      "Flying"
    ]);
    expect(back?.picture).toBe(picture.replace("/front/", "/back/"));
    expect(back?.alt).toBe("Insectile Aberration, the card");
  });

  // Both halves of a split card are printed on one side, and either may be cast: one picture, and each half by its own name and cost.
  it("shows both halves of a split card beside its one picture, each with its cost", async () => {
    const [only, ...more] = sides(await embedBy(FIRE_ICE));
    expect(more).toHaveLength(0);
    expect(only?.lines).toStrictEqual([
      `## [Fire // Ice](${url(FIRE_ICE)})`,
      `### Fire ${e("{1}")}${e("{R}")}`,
      "**Instant**",
      "Fire deals 2 damage divided as you choose among one or two targets.",
      `### Ice ${e("{1}")}${e("{U}")}`,
      "**Instant**",
      "Tap target permanent.",
      "Draw a card."
    ]);
    expect(only?.alt).toBe("Fire // Ice, the card");
  });

  // Where a card may be played is what is asked of one most, and a banned card that did not say so would be put in a deck: each way it stands is said, and a card no deck is built with says that.
  it("says where the card is legal, restricted and banned", async () => {
    const standing = async (oracle: string): Promise<string | undefined> => {
      const part = parse(await embedBy(oracle)).at(-2);
      return part?.type === 10 ? part.content : undefined;
    };
    await expect(standing(URO)).resolves.toBe(
      "Legal in Timeless, Legacy, Vintage, Brawl and Commander. Banned in Pioneer, Historic and Modern."
    );
    await expect(standing(GIANT)).resolves.toBe("Not legal in any format.");
    const page = await pageBy(ELVES);
    const restricted = parse(
      cardEmbed({
        page: {
          ...page,
          standings: [
            { key: "vintage", name: "Vintage", standing: "Restricted" },
            { key: "legacy", name: "Legacy", standing: "Not legal" }
          ]
        },
        url: url(ELVES)
      })
    ).at(-2);
    expect(restricted).toStrictEqual({
      type: 10,
      content: "Restricted in Vintage."
    });
  });

  // The embed stands in for the page where it is posted, so it ends in the ways on: the card's page by its one address, and the printing's on Scryfall.
  it("ends with a button to the card's page and one to Scryfall's", async () => {
    const { scryfall } = await pageBy(URO);
    expect(parse(await embedBy(URO)).at(-1)).toStrictEqual({
      type: 1,
      components: [
        { type: 2, style: 5, label: "Open the card", url: url(URO) },
        { type: 2, style: 5, label: "View on Scryfall", url: scryfall }
      ]
    });
  });

  // Discord drops a payload past its limits, and can then show no preview at all, and a `<` in the script's text could close the script: every card's embed is inside both, in the card's colour at its edge.
  it.each(EVERY)(
    "keeps the card %s inside Discord's limits, with nothing that could close its script",
    async (oracle) => {
      const written = await embedBy(oracle);
      expect(bytes(written)).toBeGreaterThan(0);
      expect(bytes(written)).toBeLessThanOrEqual(MOST_BYTES);
      expect((written?.match(/"type":/gu) ?? []).length).toBeLessThanOrEqual(
        MOST_COMPONENTS
      );
      expect(written).not.toContain("<");
    }
  );

  // The edge of the embed is the card's first colour, as the edge of its Open Graph card is: Uro is green first, of green and blue, and the green is #93b483.
  it("has the card's first colour at its edge", async () => {
    expect(JSON.parse((await embedBy(URO)) ?? "")).toMatchObject({
      component: { accent_color: 0x93_b4_83 }
    });
  });

  // A few cards say more than 3,000 bytes, the rules of a game printed on one among them: as much as fits is shown, whole paragraphs of it, and the cut is said, with each face still named.
  it("cuts a card that says too much at a whole paragraph, and says it was cut", async () => {
    const page = await pageBy(DELVER);
    const long = Array.from(
      { length: 40 },
      (_, at) => `${at + 1}. ${"Name a mood. ".repeat(6).trim()}`
    );
    const written = cardEmbed({
      page: {
        ...page,
        faces: page.faces.map((face) => ({ ...face, text: long.join("\n") }))
      },
      url: url(DELVER)
    });
    expect(bytes(written)).toBeLessThanOrEqual(MOST_BYTES);
    const [front, back] = sides(written);
    const kept = front?.lines.slice(3) ?? [];
    expect(kept.length).toBeGreaterThan(10);
    expect(kept.at(-1)).toBe("…");
    // A paragraph that begins as a list's item does is not drawn as one, which would number it again.
    expect(kept[0]).toBe(String.raw`1\. ${"Name a mood. ".repeat(6).trim()}`);
    expect(kept.at(-2)).toBe(
      String.raw`${kept.length - 1}\. ${"Name a mood. ".repeat(6).trim()}`
    );
    expect(back?.lines).toStrictEqual([
      "### Insectile Aberration",
      "**Creature — Human Insect · 3/2**",
      "…"
    ]);
  });

  // A Section is text beside something, and one with nothing beside it is a payload Discord refuses: a card with no picture is its text alone.
  it("shows a card with no picture as its text alone", async () => {
    const page = await pageBy(ELVES);
    const [first] = parse(
      cardEmbed({
        page: {
          ...page,
          faces: page.faces.map(({ image: _, ...face }) => face)
        },
        url: url(ELVES)
      })
    );
    expect(first?.type).toBe(10);
  });

  // A button whose address is longer than Discord takes is a payload it refuses: the page then has no embed, and Discord shows the Open Graph card.
  it("is nothing when an address is longer than a button can take", async () => {
    const page = await pageBy(ELVES);
    expect(
      cardEmbed({ page, url: `https://upkeep.test/${"a".repeat(512)}` })
    ).toBeUndefined();
    expect(
      cardEmbed({
        page: { ...page, scryfall: `https://scryfall.com/${"a".repeat(512)}` },
        url: url(ELVES)
      })
    ).toBeUndefined();
  });
});
