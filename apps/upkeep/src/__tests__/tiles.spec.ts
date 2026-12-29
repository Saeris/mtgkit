import { TILE, VERSION, type TileAssets } from "@mtgkit/decklist-tile/tile";
import type { Card, Session } from "@mtgkit/decklist-tile/decks";
import { DECK, type Deck } from "@mtgkit/lexicons";
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { GENERATOR, keepTile, type TileSources } from "../tiles.ts";
import { catalogue, commanderDeck } from "./commander-deck.ts";

const alice = "did:plc:ewvi7nxzyoun6zhxrhs64oiz";
const KEY = "3n4dsbzrluo2o";
const NOW = "2026-12-26T12:00:00.000Z";

// Scryfall's word on each card, which the fixture's cards are without: legal in Commander and in nothing else, and with art, so that the deck's commander is a card to draw.
const cards: Card[] = catalogue.cards.map((card) => ({
  ...card,
  legalities: { commander: "legal" },
  artist: "Victor Adame Minguez",
  image_uris: {
    grid: `https://cards.scryfall.io/normal/front/0/0/${card.id}.jpg?1`,
    art: `https://cards.scryfall.io/art_crop/front/0/0/${card.id}.jpg?1`
  }
}));

// The files every tile carries, each one something to tell from the others.
const assets: TileAssets = {
  css: "/* tile */",
  script: "// tile",
  mana: "/* mana */",
  sprite: "<svg></svg>",
  face: new Uint8Array([1, 2, 3]),
  marks: { c: "<svg>none</svg>", w: "<svg>white</svg>" }
};

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

// The CID a PDS gives a blob: version 1, raw, SHA-256, in base32.
const cidOf = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let bits = "";
  for (const byte of [1, 0x55, 0x12, 0x20, ...digest]) {
    bits += byte.toString(2).padStart(8, "0");
  }
  let text = "b";
  for (let at = 0; at < bits.length; at += 5) {
    text += BASE32.charAt(
      Number.parseInt(bits.slice(at, at + 5).padEnd(5, "0"), 2)
    );
  }
  return text;
};

const answer = (value: unknown, status = 200): Response =>
  Response.json(value, { status });

const written = v.object({
  collection: v.string(),
  rkey: v.string(),
  record: v.optional(v.unknown())
});

const tileRecord = v.object({
  tile: v.object({
    name: v.string(),
    screenshots: v.optional(v.array(v.unknown())),
    resources: v.record(
      v.string(),
      v.object({ src: v.object({ ref: v.object({ $link: v.string() }) }) })
    )
  }),
  generator: v.optional(v.string()),
  createdAt: v.string()
});

/** An account's repository, with no more of a PDS than keeping a tile asks of one: the deck at `KEY`, what is written to it, and the blobs uploaded. `calls` is every method asked, in order. */
const repository = (
  deck?: Deck
): {
  account: Session;
  calls: string[];
  save: (deck: Deck | undefined) => void;
  tiles: () => v.InferOutput<typeof tileRecord>[];
  file: (path: string) => string | undefined;
} => {
  const records = new Map<string, unknown>();
  const blobs = new Map<string, Uint8Array<ArrayBuffer>>();
  const calls: string[] = [];
  let version = 0;
  const save = (next: Deck | undefined): void => {
    version += 1;
    if (next === undefined) {
      records.delete(`${DECK}/${KEY}`);
    } else {
      records.set(`${DECK}/${KEY}`, next);
    }
  };
  save(deck);
  const tiles = (): v.InferOutput<typeof tileRecord>[] =>
    [...records]
      .filter(([key]) => key.startsWith(`${TILE}/`))
      .map(([, value]) => v.parse(tileRecord, value));
  return {
    calls,
    save,
    tiles,
    file: (path) => {
      const [tile] = tiles();
      const bytes = blobs.get(tile?.tile.resources[path]?.src.ref.$link ?? "");
      return bytes && new TextDecoder().decode(bytes);
    },
    account: {
      did: alice,
      handle: async (pathname, init) => {
        const { pathname: path, searchParams } = new URL(
          pathname,
          "https://pds.test"
        );
        const method = path.replace("/xrpc/com.atproto.repo.", "");
        calls.push(method);
        if (method === "getRecord") {
          const key = `${searchParams.get("collection")}/${searchParams.get("rkey")}`;
          return records.has(key)
            ? answer({
                uri: `at://${alice}/${key}`,
                cid: `cid-of-version-${version}`,
                value: records.get(key)
              })
            : answer({ error: "RecordNotFound" }, 400);
        }
        if (method === "uploadBlob" && init?.body instanceof Uint8Array) {
          const cid = await cidOf(init.body);
          blobs.set(cid, init.body);
          return answer({
            blob: {
              $type: "blob",
              ref: { $link: cid },
              mimeType: "application/octet-stream",
              size: init.body.byteLength
            }
          });
        }
        const { collection, rkey, record } = v.parse(
          written,
          JSON.parse(String(init?.body))
        );
        if (method === "putRecord") {
          records.set(`${collection}/${rkey}`, record);
          return answer({
            uri: `at://${alice}/${collection}/${rkey}`,
            cid: "cid"
          });
        }
        if (method === "deleteRecord") {
          records.delete(`${collection}/${rkey}`);
          return answer({});
        }
        return answer({ error: "MethodNotImplemented" }, 501);
      }
    }
  };
};

const sources = (over: Partial<TileSources> = {}): TileSources => ({
  cards: async () => cards,
  codes: async () => [],
  art: async () => new Uint8Array([9, 9, 9]),
  picture: async () => new Uint8Array([7, 7]),
  assets: async () => assets,
  ...over
});

const by = { by: "@alice.test", now: NOW };

// Four cards of the deck, which no format takes for a deck.
const handful: Deck = {
  ...commanderDeck,
  slots: commanderDeck.slots
    .filter(({ section }) => section === "mainboard")
    .slice(0, 4)
};

describe("a deck's tile, kept in its owner's repository", () => {
  it("is published at the deck's own key, as the deck that was read, saying whose it is and where it is legal", async () => {
    // A tile is how a deck is shown by an app that knows tiles, where a link would be a picture: it is found by the deck's key, and it is the version of the deck it says it is, which is what lets a host tell its reader when the deck has changed since.
    const pds = repository(commanderDeck);
    await expect(keepTile(pds.account, KEY, by, sources())).resolves.toBe(
      "published"
    );

    expect(pds.calls.at(-1)).toBe("putRecord");
    const [tile, ...others] = pds.tiles();
    expect(others).toEqual([]);
    expect(tile?.tile.name).toBe("Atraxa Superfriends");
    expect(tile?.createdAt).toBe(NOW);
    // And it says what made it, which is how the app tells a tile it would make differently now from one it would make the same (src/tile-offer.ts): the package's way of making a tile, and the app's own.
    expect(tile?.generator).toBe(GENERATOR);
    expect(GENERATOR).toBe(`upkeep ${VERSION}.1`);
    expect(JSON.parse(pds.file("/deck.json") ?? "")).toEqual({
      uri: `at://${alice}/${DECK}/${KEY}`,
      cid: "cid-of-version-1",
      record: commanderDeck
    });
    const page = pds.file("/") ?? "";
    expect(page).toContain("Deck by @alice.test");
    expect(page).toMatch(/<span class="legal">.*Commander<\/span>/u);
    // With the art it was handed, as one of its files, and the files every tile has.
    expect(pds.file("/art")).toBe(
      new TextDecoder().decode(new Uint8Array([9, 9, 9]))
    );
    expect(pds.file("/tile.css")).toBe(assets.css);
  });

  it("names the deck's link picture as the picture to show of it, drawn over the tile's art and signed as the tile is", async () => {
    // A host that shows a tile where it cannot run one, in the card of a link to the tile's page, shows the first picture the tile names and otherwise its icon: a deck's tile unfurled as a lone mana mark until it named this one. It is named at the size it is drawn at, which is what tells a platform it is the large kind of card.
    const pds = repository(commanderDeck);
    const asked: unknown[] = [];
    await keepTile(
      pds.account,
      KEY,
      by,
      sources({
        picture: async (deck, _, shown) => {
          asked.push({ name: deck.name, ...shown });
          return new Uint8Array([7, 7]);
        }
      })
    );

    expect(asked).toEqual([
      {
        name: "Atraxa Superfriends",
        art: new Uint8Array([9, 9, 9]),
        by: "@alice.test"
      }
    ]);
    expect(pds.tiles()[0]?.tile.screenshots).toEqual([
      {
        src: "/picture",
        sizes: "1200x630",
        label: expect.stringContaining("Atraxa Superfriends: ")
      }
    ]);
    expect(pds.file("/picture")).toBe(
      new TextDecoder().decode(new Uint8Array([7, 7]))
    );
  });

  it("is made with no picture named when the picture cannot be drawn", async () => {
    // Drawing is the one part of a tile that can fail by itself. A picture named and not among the tile's files is refused by whoever loads the tile, and a deck with no tile for want of a picture of it is the worse outcome.
    const pds = repository(commanderDeck);
    await expect(
      keepTile(
        pds.account,
        KEY,
        by,
        sources({ picture: async () => undefined })
      )
    ).resolves.toBe("published");

    expect(pds.tiles()[0]?.tile).not.toHaveProperty("screenshots");
    expect(pds.file("/picture")).toBeUndefined();
  });

  it("is written over when the deck is saved again, so that a deck has one tile", async () => {
    // A tile is a snapshot. A new record for each save would leave every deck the deck has ever been in its owner's repository, and on any map of the network's tiles.
    const pds = repository(commanderDeck);
    await keepTile(pds.account, KEY, by, sources());
    pds.save({ ...commanderDeck, name: "Atraxa, renamed" });
    await keepTile(pds.account, KEY, by, sources());

    expect(pds.tiles().map(({ tile }) => tile.name)).toEqual([
      "Atraxa, renamed"
    ]);
    expect(JSON.parse(pds.file("/deck.json") ?? "")).toMatchObject({
      cid: "cid-of-version-2"
    });
  });

  it("is not published for a deck that is legal nowhere, and is taken away from one that no longer is", async () => {
    // What follows the network's tile records shows every one of them (appmosphe.re does), so a tile is for a deck that can be played, as the list of everyone's decks is: a few cards saved to try the app out are not published, and a deck cut down to a few is not left with a tile that says it is legal where it was.
    const never = repository(handful);
    await expect(keepTile(never.account, KEY, by, sources())).resolves.toBe(
      "removed"
    );
    expect(never.tiles()).toEqual([]);
    expect(never.calls).not.toContain("uploadBlob");

    const once = repository(commanderDeck);
    await keepTile(once.account, KEY, by, sources());
    once.save(handful);
    await expect(keepTile(once.account, KEY, by, sources())).resolves.toBe(
      "removed"
    );
    expect(once.tiles()).toEqual([]);
  });

  it("is of the format the deck says it is for, named before the others it is legal in, and is not kept for a deck that is not legal in that one", async () => {
    // A tile is published to everyone who follows tiles, as a deck of a format: a deck that says it is for Modern and is not legal there is not that deck yet, whatever else would have it.
    const both = sources({
      cards: async () =>
        cards.map((card) => ({
          ...card,
          legalities: { brawl: "legal", commander: "legal" }
        }))
    });
    const pds = repository(commanderDeck);
    await expect(keepTile(pds.account, KEY, by, both)).resolves.toBe(
      "published"
    );
    // Brawl comes first of the two by the size of its card pool, and second here: the deck says Commander.
    expect(
      [
        ...(pds.file("/") ?? "").matchAll(
          /<span class="legal"><svg.*?<\/svg>(?<name>[^<]*)<\/span>/gu
        )
      ].map(({ groups }) => groups?.["name"])
    ).toEqual(["Commander", "Brawl"]);

    pds.save({ ...commanderDeck, format: "modern" });
    await expect(keepTile(pds.account, KEY, by, both)).resolves.toBe("removed");
    expect(pds.tiles()).toEqual([]);
  });

  it("is taken away with a deck that is deleted", async () => {
    // Left behind, it would be a deck that nobody has, shown wherever tiles are, with a record it names that is not there.
    const pds = repository(commanderDeck);
    await keepTile(pds.account, KEY, by, sources());
    pds.save(undefined);
    await expect(keepTile(pds.account, KEY, by, sources())).resolves.toBe(
      "removed"
    );
    expect(pds.tiles()).toEqual([]);
  });

  it("is left as it was when the deck's cards cannot be looked up, and says so", async () => {
    // With no cards there is nothing to say where the deck is legal: taken for legal nowhere, a deck would lose its tile every time the card index did not answer.
    const pds = repository(commanderDeck);
    await keepTile(pds.account, KEY, by, sources());
    pds.save({ ...commanderDeck, name: "Atraxa, renamed" });
    await expect(
      keepTile(
        pds.account,
        KEY,
        by,
        sources({
          cards: async () => {
            throw new Error("the card index cannot answer");
          }
        })
      )
    ).rejects.toThrow("the card index cannot answer");
    expect(pds.tiles().map(({ tile }) => tile.name)).toEqual([
      "Atraxa Superfriends"
    ]);
  });

  it("is made without art when the art cannot be had, and without a name when its owner has none to go by", async () => {
    // The art is fetched, and may not arrive; an account may have no handle that leads back to it. Neither is a reason for a deck to have no tile.
    const pds = repository(commanderDeck);
    await expect(
      keepTile(
        pds.account,
        KEY,
        { now: NOW },
        sources({ art: async () => undefined })
      )
    ).resolves.toBe("published");
    expect(pds.file("/art")).toBeUndefined();
    expect(pds.file("/")).not.toContain("Deck by");
    expect(pds.file("/")).not.toContain("Art of");
  });
});
