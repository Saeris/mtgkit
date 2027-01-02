import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { build, RefusedError } from "../build.ts";
import type { Card } from "../card.ts";
import { createCardIndex } from "../client.ts";
import { fromDirectory } from "../directory.ts";
import {
  manifestKey,
  namesKey,
  SEARCH_PARTS,
  searchKey,
  type Manifest,
  type SearchPart
} from "../layout.ts";
import { createCardSearch, type Found } from "../search.ts";
import { fixtureLines, small, source, temporary } from "./source.ts";

const manifestOf = async (out: string): Promise<Manifest> => {
  const { generation } = JSON.parse(
    await readFile(join(out, "current.json"), "utf8")
  ) as {
    generation: string;
  };
  return JSON.parse(
    await readFile(join(out, ...manifestKey(generation).split("/")), "utf8")
  ) as Manifest;
};

/** Every card the build wrote, from its chunks. */
const cardsIn = async (out: string): Promise<Card[]> => {
  const files = await readdir(out, { recursive: true });
  const chunks = files.filter(
    (file) => /[\\/]p[\\/]/u.test(file) && file.endsWith(".tsv")
  );
  const bodies = await Promise.all(
    chunks.map(async (file) => readFile(join(out, file), "utf8"))
  );
  return bodies.flatMap((body) =>
    body
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line.slice(line.indexOf("\t") + 1)) as Card)
  );
};

/** A line of the rulings file: a ruling on Uro, its Oracle id in upper case, which the index keys in lower. */
const rulingOn = (published: string, comment: string): string =>
  JSON.stringify({
    object: "ruling",
    oracle_id: "EE302659-59ED-4EEF-BABE-451B9CCF7F14",
    source: "wotc",
    published_at: published,
    comment
  });

describe("building an index", () => {
  it("keeps every printing of the file in the card's shape, named after the time Scryfall made the file", async () => {
    const out = await temporary();
    const { manifest, refused } = await build(await source(), out, small);

    expect(refused).toBe(0);
    expect(manifest.generation).toBe("20261212T100627Z");
    expect(manifest.printings).toBe(11);
    const cards = await cardsIn(out);
    expect(cards).toHaveLength(11);
    // A card of two whole sides has its Oracle id, mana value and type only on its sides; the index has them on the card, as the app reads them.
    const plains = cards.find(({ set }) => set === "rex");
    expect(plains).toMatchObject({
      layout: "reversible_card",
      oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99",
      type_line: "Basic Land — Plains // Basic Land — Plains"
    });
    // Only what a view shows is kept: the WebP pictures, not Scryfall's prices or its JPEGs.
    const elves = cards.find(({ set }) => set === "dom");
    expect(Object.keys(elves?.image_uris ?? {})).toEqual(["grid", "art"]);
    expect(elves).not.toHaveProperty("prices");
    // The mana a card makes is kept, where it makes any: a deck's costs are weighed against what pays for them.
    expect(elves?.produced_mana).toEqual(["G"]);
    expect(cards.find(({ set }) => set === "isd")).not.toHaveProperty(
      "produced_mana"
    );
    // So are its keyword abilities, by Scryfall's names for them: a card that is read offers the search for more cards with each, and the card's own record is all that is had of it then.
    expect(cards.find(({ set }) => set === "isd")?.keywords).toEqual([
      "Flying",
      "Transform"
    ]);
    expect(elves).not.toHaveProperty("keywords");
  });

  it("records each set's Arena code where it is not Scryfall's, and a set with no printings in the file", async () => {
    const out = await temporary();
    await build(await source(), out, small);
    const { sets } = await manifestOf(out);

    // Each with its name, which a list of a card's printings names a printing's set by.
    expect(sets["dom"]).toEqual({
      printings: 1,
      chunks: 1,
      arena_code: "dar",
      name: "Dominaria"
    });
    // /sets lists the set before any of its cards are in the file; its codes are still wanted.
    expect(sets["mdc"]).toEqual({
      printings: 0,
      chunks: 0,
      name: "Darkhold Destiny Commander"
    });
    expect(sets["thb"]).toEqual({
      printings: 1,
      chunks: 1,
      name: "Theros Beyond Death"
    });
  });

  it("keeps every printing of a card together, the newest first, and the rulings on it, which a lookup of one printing cannot give a card's page", async () => {
    const out = await temporary();
    const { manifest } = await build(await source(), out, small);
    const index = createCardIndex(fromDirectory(out));

    // Four printings of Llanowar Elves are in the file. A lookup by the card's Oracle id gives one of them; its page lists them all, and the two of one day are in the order of their sets.
    const elves = await index.about("68954295-54e3-4303-a6bc-fc4547a4e3a3");
    expect(
      elves?.about?.printings.map(
        ({ set, collector_number, released_at }) =>
          `${set} ${collector_number} ${released_at}`
      )
    ).toEqual([
      "fdc 213 2026-10-02",
      "pana 4 2018-12-25",
      "dom 168 2018-04-27",
      "pdom 168 2018-04-27"
    ]);
    expect(elves?.about?.printings[0]).toEqual({
      id: "5368ce20-0970-4630-8c46-439db2231a39",
      set: "fdc",
      collector_number: "213",
      set_name: "Foundations Commander",
      rarity: "common",
      released_at: "2026-10-02"
    });
    expect(elves?.about?.rulings).toEqual([]);

    // The rulings are Scryfall's, whole, by the card and not by a printing of it.
    const uro = await index.about("ee302659-59ed-4eef-babe-451b9ccf7f14");
    expect(uro?.about?.rulings).toHaveLength(10);
    expect(uro?.about?.rulings).toContainEqual({
      published_at: "2020-01-24",
      source: "wotc",
      comment:
        "Uro's effect doesn't count as playing a land. It can put a land card onto the battlefield even if it's not your turn or if you've already played your land for the turn."
    });

    // A ruling on a card the file has no printing of is not kept: there is no card to read it on. The fixture has one such, of its 28.
    expect(manifest.about).toEqual({ shards: 1, cards: 8, rulings: 27 });
  });

  it("puts a card's rulings in the order they were published, the oldest first, whatever order the file has them in", async () => {
    const out = await temporary();
    await build(
      await source({
        rulings: [
          rulingOn("2024-06-07", "third"),
          rulingOn("2020-01-24", "first"),
          rulingOn("2020-01-24", "second")
        ]
      }),
      out,
      small
    );
    const uro = await createCardIndex(fromDirectory(out)).about(
      "ee302659-59ed-4eef-babe-451b9ccf7f14"
    );

    // A card ruled on again years later reads as it was ruled, and rulings of one day stay as Scryfall has them.
    expect(uro?.about?.rulings.map(({ comment }) => comment)).toEqual([
      "first",
      "second",
      "third"
    ]);
  });

  it("builds from a folder filled before the rulings file was fetched, with each card's printings and no rulings", async () => {
    const out = await temporary();
    const { manifest } = await build(
      await source({ rulings: false }),
      out,
      small
    );
    const uro = await createCardIndex(fromDirectory(out)).about(
      "ee302659-59ed-4eef-babe-451b9ccf7f14"
    );

    expect(manifest.about).toEqual({ shards: 1, cards: 8, rulings: 0 });
    expect(uro?.about?.printings).toHaveLength(1);
    expect(uro?.about?.rulings).toEqual([]);
  });

  it("refuses a rulings file that is not whole, as it does the cards', and writes nothing: cut short, of another size than /bulk-data said, far smaller than a whole one, or of lines that are not rulings", async () => {
    // A generation with half the rulings would show cards as though nothing had been ruled on them, and nobody would know to doubt it.
    const out = await temporary();
    await expect(
      build(await source({ rulingsCut: 200 }), out, small)
    ).rejects.toThrow(/rulings file could not be read to its end/u);
    await expect(
      build(await source({ rulingsSize: 123 }), out, small)
    ).rejects.toThrow(
      /rulings file is \d+ bytes, and \/bulk-data says it is 123/u
    );
    await expect(
      build(await source(), out, {
        least: { ...small.least, rulings: 100 }
      })
    ).rejects.toThrow(/has 28 rulings, fewer than the 100 a whole one has/u);
    const error = await build(
      await source({ rulings: ["{}", "not JSON", '{"oracle_id":1}'] }),
      out,
      small
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RefusedError);
    expect(String(error)).toMatch(/3 of 3 lines of the rulings file/u);
    await expect(readdir(out)).resolves.toEqual([]);
  });

  it("lists every card's name once, for matching a name as a person wrote it, and leaves out tokens and art cards, which no deck names", async () => {
    const out = await temporary();
    const { manifest } = await build(await source(), out, small);

    // Llanowar Elves is four printings of the file, the Giant a token and the second Phlage an art card; Plains // Plains is the name of a card of two whole sides, as Scryfall writes it.
    await expect(
      readFile(join(out, ...namesKey(manifest.generation).split("/")), "utf8")
    ).resolves.toBe(
      `${[
        "Delver of Secrets // Insectile Aberration",
        "Fire // Ice",
        "Llanowar Elves",
        "Phlage, Titan of Fire's Fury",
        "Plains // Plains",
        "Uro, Titan of Nature's Wrath"
      ].join("\n")}\n`
    );
    expect(manifest.names).toBe(6);
    // It is one of the generation's objects, which its publish uploads and its digest covers.
    expect(manifest.objects.count).toBe(
      (
        await readdir(join(out, "g", manifest.generation), { recursive: true })
      ).filter((file) => /\.(?:tsv|bin)$/u.test(file)).length
    );
  });

  it("writes a search file with a row for each card a deck can name, by the printing a bare name resolves to, and says in the manifest what each part's bytes are", async () => {
    const out = await temporary();
    const { manifest } = await build(await source(), out, small);
    const part = async (name: SearchPart): Promise<Buffer> =>
      readFile(join(out, ...searchKey(manifest.generation, name).split("/")));
    const search = createCardSearch({
      cards: (await part("cards")).toString(),
      ids: new Uint8Array(await part("ids")),
      text: (await part("text")).toString(),
      rank: (await part("rank")).toString(),
      more: (await part("more")).toString(),
      oracles: new Uint8Array(await part("oracles"))
    });
    const finds = (query: string): string[] =>
      search.search(query).rows.map((row) => search.card(row).name);
    const named = (name: string): Found =>
      search.card(search.search(`!"${name}"`).rows[0] ?? -1);

    // The six cards of the list of names: not the token, and not the art card that shares Phlage's name.
    expect(manifest.search?.cards).toBe(6);
    expect(search.search("").rows.map((row) => search.card(row).name)).toEqual([
      "Llanowar Elves",
      "Uro, Titan of Nature's Wrath",
      "Phlage, Titan of Fire's Fury",
      "Fire // Ice",
      "Delver of Secrets // Insectile Aberration",
      "Plains // Plains"
    ]);
    // Of the four printings of Llanowar Elves, the newest that is on paper and no promo, whose picture a result shows.
    expect(named("Llanowar Elves")).toMatchObject({
      id: "5368ce20-0970-4630-8c46-439db2231a39",
      cost: "{G}",
      colors: "G",
      twoSided: false
    });
    // And the card's own id, the same on all four, by which the index finds that same printing: a page of the card, named by it, shows the card the search showed.
    expect(named("Llanowar Elves").oracle).toBe(
      "68954295-54e3-4303-a6bc-fc4547a4e3a3"
    );
    await expect(
      createCardIndex(fromDirectory(out)).lookup([
        { oracle_id: named("Llanowar Elves").oracle ?? "" }
      ])
    ).resolves.toMatchObject({
      found: [{ id: "5368ce20-0970-4630-8c46-439db2231a39" }]
    });
    // A card with a back has its colours and its pictures on its faces.
    expect(named("Delver of Secrets // Insectile Aberration")).toMatchObject({
      colors: "U",
      twoSided: true
    });
    expect(named("Fire // Ice")).toMatchObject({
      cost: "{1}{R} // {1}{U}",
      colors: "UR"
    });
    // What is of every printing is gathered from them all: the first printing of Llanowar Elves the file has is on Arena only, the one that stands for it on paper and Magic Online only, and its first was in 2018.
    expect(finds("game:arena game:mtgo game:paper llanowar")).toEqual([
      "Llanowar Elves"
    ]);
    expect(finds("set:pana")).toEqual(["Llanowar Elves"]);
    expect(finds("year=2018")).toEqual(["Llanowar Elves"]);
    // What is the card's own is read from Scryfall's line, from its faces where only they have it.
    expect(finds("pow=6 kw:escape order:name")).toEqual([
      "Phlage, Titan of Fire's Fury",
      "Uro, Titan of Nature's Wrath"
    ]);
    expect(finds("pow=3 kw:flying")).toEqual([
      "Delver of Secrets // Insectile Aberration"
    ]);
    expect(finds("produces:g")).toEqual(["Llanowar Elves"]);
    expect(finds("is:split")).toEqual(["Fire // Ice"]);
    // What the manifest says of a part is what a page asks for it by: it has to be the part's bytes.
    for (const name of SEARCH_PARTS) {
      // oxlint-disable-next-line no-await-in-loop -- six small files.
      const body = await part(name);
      expect(manifest.search?.parts[name]).toEqual({
        bytes: body.length,
        sha256: createHash("sha256").update(body).digest("hex")
      });
    }
  });

  it("has a card stand by the printing that looks most as the card is known, and not by its newest, which for thousands of cards is a borderless variant or a Secret Lair drop", async () => {
    const lines = await fixtureLines();
    const plain = "5368ce20-0970-4630-8c46-439db2231a39";
    const elves = JSON.parse(
      lines.find((line) => line.includes(plain)) ?? "{}"
    ) as Record<string, unknown>;
    /** A printing of Llanowar Elves newer than every other, which the newest alone would choose. */
    const newer = (number: number, how: Record<string, unknown>): string =>
      JSON.stringify({
        ...elves,
        id: `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
        collector_number: String(900 + number),
        released_at: `2027-01-${String(number).padStart(2, "0")}`,
        ...how
      });
    /** The printing a search shows for the card, of an index built from the fixture and `more`. */
    const chosen = async (
      more: string[],
      but: (line: string) => boolean = () => true
    ): Promise<string | undefined> => {
      const out = await temporary();
      const { manifest } = await build(
        await source({ lines: [...lines.filter(but), ...more] }),
        out,
        small
      );
      const part = async (name: SearchPart): Promise<Buffer> =>
        readFile(join(out, ...searchKey(manifest.generation, name).split("/")));
      const search = createCardSearch({
        cards: (await part("cards")).toString(),
        ids: new Uint8Array(await part("ids"))
      });
      return search.card(search.search('!"llanowar elves"').rows[0] ?? -1).id;
    };

    // Each way a printing is made to look unlike the card, one a printing, and each newer than the plain one.
    const variants = [
      newer(1, { border_color: "borderless" }),
      newer(2, { frame_effects: ["showcase"] }),
      newer(3, { set_type: "box" }),
      newer(4, { promo_types: ["boosterfun"] }),
      newer(5, { finishes: ["foil"] }),
      newer(6, { frame: "1997" }),
      newer(7, { full_art: true }),
      newer(8, { textless: true }),
      newer(9, { set: "plst" }),
      newer(10, { variation: true }),
      newer(11, { oversized: true })
    ];
    await expect(chosen(variants)).resolves.toBe(plain);
    // A printing that only says which product it came in looks as the card does, and being the newest is chosen.
    await expect(
      chosen([...variants, newer(12, { promo_types: ["startercollection"] })])
    ).resolves.toBe("00000000-0000-4000-8000-000000000012");
    // Of a card printed only in such ways, the plainest, and of those the newest.
    await expect(
      chosen(
        [
          newer(1, { border_color: "borderless" }),
          newer(2, { border_color: "borderless" }),
          newer(3, { border_color: "borderless", frame_effects: ["inverted"] })
        ],
        (line) => !line.includes('"name":"Llanowar Elves"')
      )
    ).resolves.toBe("00000000-0000-4000-8000-000000000002");
  });

  it("writes the same objects for the same file, so that the digest in the manifest can tell a whole copy of it", async () => {
    const folder = await source();
    const [first, second] = [await temporary(), await temporary()];
    await build(folder, first, small);
    await build(folder, second, small);

    expect((await manifestOf(first)).objects).toEqual(
      (await manifestOf(second)).objects
    );
  });

  it("refuses a file cut short, as a download that stopped is, and writes nothing", async () => {
    const out = await temporary();
    const error = await build(await source({ cut: 200 }), out, small).catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(RefusedError);
    expect(String(error)).toMatch(/could not be read to its end/u);
    await expect(readdir(out)).resolves.toEqual([]);
  });

  it("refuses a file of another size than /bulk-data said, which is not the file it described", async () => {
    const lines = await fixtureLines();
    const out = await temporary();

    await expect(
      build(await source({ lines, size: 123 }), out, small)
    ).rejects.toThrow(/is \d+ bytes, and \/bulk-data says it is 123/u);
    await expect(readdir(out)).resolves.toEqual([]);
  });

  it("refuses a file whose lines are not cards, or lack what a lookup needs", async () => {
    const lines = await fixtureLines();
    const [first = "", ...rest] = lines;
    const { set: _, ...withoutSet } = JSON.parse(first) as Record<
      string,
      unknown
    >;
    const out = await temporary();

    await expect(
      build(
        await source({
          lines: [JSON.stringify(withoutSet), "{not json", ...rest.slice(1)]
        }),
        out,
        small
      )
    ).rejects.toThrow(/2 of 11 lines of the bulk file were refused/u);
    await expect(readdir(out)).resolves.toEqual([]);
  });

  it("refuses a file with far fewer printings than a whole one has, though every line of it is a card", async () => {
    const lines = await fixtureLines();
    const out = await temporary();

    await expect(
      build(await source({ lines: lines.slice(0, 3) }), out, {
        least: { printings: 10, sets: 1 }
      })
    ).rejects.toThrow(/has 3 printings, fewer than the 10/u);
    await expect(readdir(out)).resolves.toEqual([]);
  });

  it("does not build over a folder that holds something, which could be another index", async () => {
    const out = await temporary();
    await writeFile(join(out, "keep.txt"), "mine");

    await expect(build(await source(), out, small)).rejects.toThrow(
      /is not empty/u
    );
  });
});
