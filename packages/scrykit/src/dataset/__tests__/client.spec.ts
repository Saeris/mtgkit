import { createHash } from "node:crypto";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createCardIndex, type Storage } from "../client.ts";
import { fromDirectory } from "../directory.ts";
import { builtIndex, fixtureLines } from "./source.ts";

const printed = (
  cards: { set: string; collector_number: string }[]
): string[] =>
  cards.map(({ set, collector_number }) => `${set} ${collector_number}`);

/** Every object of an index in a folder, by key, in memory: a store a test can change under a reader. */
const inMemory = async (root: string): Promise<Map<string, string>> => {
  const files = await readdir(root, { recursive: true, withFileTypes: true });
  return new Map(
    await Promise.all(
      files
        .filter((entry) => entry.isFile())
        .map(async (file): Promise<[string, string]> => {
          const path = join(file.parentPath, file.name);
          return [
            path
              .slice(root.length + 1)
              .split(sep)
              .join("/"),
            await readFile(path, "utf8")
          ];
        })
    )
  );
};

describe("looking cards up", () => {
  let folder: string;

  beforeAll(async () => {
    folder = await builtIndex();
  });

  it("finds a printing by its set and collector number, as an Arena line names one, whatever the set code's case", async () => {
    const { found, missing } = await createCardIndex(
      fromDirectory(folder)
    ).lookup([
      { set: "DOM", collector_number: "168" },
      { set: "thb", collector_number: "229" }
    ]);

    expect(printed(found)).toEqual(["dom 168", "thb 229"]);
    expect(missing).toEqual([]);
  });

  it("finds a printing by Scryfall's id for it, and not by an id it does not have", async () => {
    const delver = (await fixtureLines())
      .map((line) => JSON.parse(line) as { id: string; set: string })
      .find(({ set }) => set === "isd");
    const { found, missing } = await createCardIndex(
      fromDirectory(folder)
    ).lookup([
      { id: delver?.id.toUpperCase() ?? "" },
      { id: "00000000-0000-0000-0000-000000000000" }
    ]);

    expect(printed(found)).toEqual(["isd 51"]);
    expect(missing).toEqual([{ id: "00000000-0000-0000-0000-000000000000" }]);
  });

  it("finds a card of two whole sides by the Oracle id on its sides, which is how a deck record names a card it holds no printing of", async () => {
    const { found } = await createCardIndex(fromDirectory(folder)).lookup([
      { oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99" }
    ]);

    expect(printed(found)).toEqual(["rex 21"]);
  });

  it("finds a card of two names by its first name and by both, as Scryfall does", async () => {
    const { found, missing } = await createCardIndex(
      fromDirectory(folder)
    ).lookup([
      { name: "Fire" },
      { name: "Fire // Ice" },
      { name: "delver of secrets" }
    ]);

    // Asked for twice, the split card is found once.
    expect(printed(found)).toEqual(["mh2 290", "isd 51"]);
    expect(missing).toEqual([]);
  });

  it("resolves a bare name to a paper printing that is not a promo, and not to the art card that shares the name", async () => {
    const { found } = await createCardIndex(fromDirectory(folder)).lookup([
      // dom 168 and fdc 213 are paper, pdom 168 a promo, and pana 4 Arena's own: the newest of the paper ones.
      { name: "Llanowar Elves" },
      // amh3 50 is the art series card "Phlage, Titan of Fire's Fury // Phlage, Titan of Fire's Fury".
      { name: "Phlage, Titan of Fire's Fury" }
    ]);

    expect(printed(found)).toEqual(["fdc 213", "mh3 197"]);
  });

  it("reports what the index does not have as missing, without throwing, and spends no read on a set it does not know", async () => {
    const index = createCardIndex(fromDirectory(folder));
    await index.lookup([{ set: "thb", collector_number: "229" }]);

    const { found, missing, reads } = await index.lookup([
      { set: "zzz", collector_number: "1" },
      { set: "mdc", collector_number: "1" },
      { name: "Not A Card" }
    ]);

    expect(found).toEqual([]);
    expect(missing).toEqual([
      { set: "zzz", collector_number: "1" },
      { set: "mdc", collector_number: "1" },
      { name: "Not A Card" }
    ]);
    // Only the name shard: the pointer and manifest are in memory, and neither set has a chunk to read.
    expect(reads).toBe(1);
  });

  it("reads each object once however many cards are in it, and counts the reads, so that a caller can meter them", async () => {
    const asked: string[] = [];
    const storage: Storage = {
      get: async (key) => {
        asked.push(key);
        return fromDirectory(folder).get(key);
      }
    };
    const { found, reads } = await createCardIndex(storage).lookup([
      { set: "dom", collector_number: "168" },
      { set: "dom", collector_number: "168" },
      { name: "Llanowar Elves" },
      { oracle_id: "bc71ebf6-2056-41f7-be35-b2e5c34afa99" }
    ]);

    expect(printed(found)).toEqual(["dom 168", "fdc 213", "rex 21"]);
    // The pointer, the manifest, dom's chunk, the name and Oracle id shards (one each in so small an index), and the chunks of fdc and rex.
    expect(asked).toHaveLength(7);
    expect(new Set(asked).size).toBe(asked.length);
    expect(reads).toBe(asked.length);
  });

  it("gives what is kept of a card apart from its printings in one read, by its Oracle id whatever its case, and says an id it has no card of is none", async () => {
    const asked: string[] = [];
    const index = createCardIndex({
      get: async (key) => {
        asked.push(key);
        return fromDirectory(folder).get(key);
      }
    });
    const delver = await index.about("EDD531B9-F615-4399-8C8C-1C5E18C4ACBF");

    // A card's page reads this for every card it shows, so what it costs is what the page costs: the pointer and the manifest once, then one object a card.
    expect(delver?.reads).toBe(3);
    expect(delver?.about?.printings).toEqual([
      {
        id: "11bf83bb-c95b-4b4f-9a56-ce7a1816307a",
        set: "isd",
        collector_number: "51",
        set_name: "Innistrad",
        rarity: "common",
        released_at: "2011-09-30"
      }
    ]);
    expect(delver?.about?.rulings.map(({ comment }) => comment)).toEqual([
      "You may reveal the card even if it's not an instant or sorcery. Whether or not you reveal it, the card stays on top of your library."
    ]);
    asked.length = 0;
    await expect(
      index.about("00000000-0000-4000-8000-000000000000")
    ).resolves.toEqual({ about: null, reads: 1 });
    expect(asked).toHaveLength(1);
  });

  it("says a generation built before this was kept has none of it, and reads nothing to say so", async () => {
    const objects = await inMemory(folder);
    const { generation } = JSON.parse(objects.get("current.json") ?? "{}") as {
      generation: string;
    };
    const { about: _, ...older } = JSON.parse(
      objects.get(`g/${generation}/manifest.json`) ?? "{}"
    ) as Record<string, unknown>;
    objects.set(`g/${generation}/manifest.json`, JSON.stringify(older));
    const asked: string[] = [];
    const index = createCardIndex({
      get: async (key) => {
        asked.push(key);
        return objects.get(key) ?? null;
      }
    });

    // A page then shows the card without its printings and rulings, where an error would show no card.
    await expect(
      index.about("edd531b9-f615-4399-8c8c-1c5e18c4acbf")
    ).resolves.toBeUndefined();
    expect(asked).toEqual(["current.json", `g/${generation}/manifest.json`]);
  });

  it("lists every set code with Arena's where it differs", async () => {
    const sets = await createCardIndex(fromDirectory(folder)).sets();

    expect(sets).toContainEqual({ code: "dom", arena_code: "dar" });
    expect(sets).toContainEqual({ code: "thb" });
    expect(sets).toContainEqual({ code: "mdc" });
  });

  it("names the live generation and gives its list of card names, for a matcher, in one read", async () => {
    const objects = await inMemory(folder);
    const asked: string[] = [];
    const index = createCardIndex({
      get: async (key) => {
        asked.push(key);
        return objects.get(key) ?? null;
      }
    });
    const { generation, names } = await index.generation();
    asked.length = 0;
    const list = await index.names(generation);

    expect(names).toBe(6);
    expect(list?.split("\n")).toContain("Fire // Ice");
    expect(asked).toEqual([`g/${generation}/names.tsv`]);
    // A generation that is not there, or one built before the list was written, has none, which a caller takes as no matching rather than a failure.
    await expect(index.names("20200101T000000Z")).resolves.toBeNull();
  });

  it("says a generation built before the list of names was written has none, so that a caller does not ask for it", async () => {
    const objects = await inMemory(folder);
    const { generation } = JSON.parse(objects.get("current.json") ?? "{}") as {
      generation: string;
    };
    const { names: _, ...older } = JSON.parse(
      objects.get(`g/${generation}/manifest.json`) ?? "{}"
    ) as Record<string, unknown>;
    objects.set(`g/${generation}/manifest.json`, JSON.stringify(older));

    await expect(
      createCardIndex({
        get: async (key) => objects.get(key) ?? null
      }).generation()
    ).resolves.toEqual({ generation });
  });

  it("gives a part of the search file by the SHA-256 the manifest names it by, and nothing for bytes it does not have", async () => {
    const index = createCardIndex(fromDirectory(folder));
    const search = await index.search();
    const ids = await index.searchPart("ids", search?.parts.ids.sha256 ?? "");

    expect(search?.cards).toBe(6);
    // Sixteen bytes a card, as they were written: read as text they would not be.
    expect(ids).toHaveLength(6 * 16);
    expect(
      createHash("sha256")
        .update(ids ?? "")
        .digest("hex")
    ).toBe(search?.parts.ids.sha256);
    // The cards' SHA-256 is not the ids'.
    await expect(
      index.searchPart("ids", search?.parts.cards.sha256 ?? "")
    ).resolves.toBeNull();
  });

  it("still gives a part of the generation before the live one, which a page that was given its addresses before a publish may yet ask for", async () => {
    // A day later Scryfall's file has no Uro: every part of the search file is other bytes.
    const lines = (await fixtureLines()).filter(
      (line) => !line.includes('"set":"thb"')
    );
    const next = await builtIndex({
      lines,
      updatedAt: "2026-12-13T10:06:27.281+00:00"
    });
    const before = await createCardIndex(fromDirectory(folder)).search();
    const { generation: previous } = JSON.parse(
      await readFile(join(folder, "current.json"), "utf8")
    ) as { generation: string };
    const { generation } = JSON.parse(
      await readFile(join(next, "current.json"), "utf8")
    ) as { generation: string };
    await cp(join(folder, "g", previous), join(next, "g", previous), {
      recursive: true
    });
    await writeFile(
      join(next, "current.json"),
      JSON.stringify({ generation, previous })
    );
    const index = createCardIndex(fromDirectory(next));
    const now = await index.search();

    expect(now?.cards).toBe(5);
    expect(now?.parts.cards.sha256).not.toBe(before?.parts.cards.sha256);
    const old = await index.searchPart(
      "cards",
      before?.parts.cards.sha256 ?? ""
    );
    expect(new TextDecoder().decode(old ?? new Uint8Array())).toContain(
      "Uro, Titan of Nature's Wrath"
    );
    await expect(
      index.searchPart("cards", now?.parts.cards.sha256 ?? "")
    ).resolves.not.toBeNull();
  });

  it("says a generation built before the search file was written has none, so that a page does not ask for it", async () => {
    const store = await inMemory(folder);
    const key = [...store.keys()].find((one) => one.endsWith("manifest.json"));
    const { search: _, ...manifest } = JSON.parse(
      store.get(key ?? "") ?? "{}"
    ) as Record<string, unknown>;
    store.set(key ?? "", JSON.stringify(manifest));
    const index = createCardIndex({
      get: async (wanted) => store.get(wanted) ?? null
    });

    await expect(index.search()).resolves.toBeUndefined();
    await expect(index.searchPart("cards", "")).resolves.toBeNull();
  });

  it("finishes a lookup when the generation it started with is removed while it reads, by reading the one the pointer names now", async () => {
    // Two generations of the same cards, as two nights' builds are, with the pointer at the first.
    const older = await inMemory(folder);
    const newer = await inMemory(
      await builtIndex({ updatedAt: "2026-12-13T10:06:27.281+00:00" })
    );
    const objects = new Map([...older, ...newer]);
    objects.set("current.json", older.get("current.json") ?? "");
    let switched = false;
    const storage: Storage = {
      get: async (key) => {
        // A publish lands after the reader has read the old generation's manifest: the pointer moves to the new one, and the old one is removed.
        if (!switched && key.endsWith("manifest.json")) {
          switched = true;
          objects.set(
            "current.json",
            JSON.stringify({ generation: "20261213T100627Z" })
          );
          for (const old of older.keys()) {
            if (old.startsWith("g/20261212T100627Z/")) {
              objects.delete(old);
            }
          }
          return older.get(key) ?? null;
        }
        return objects.get(key) ?? null;
      }
    };
    const { found, missing, reads } = await createCardIndex(storage).lookup([
      { set: "dom", collector_number: "168" },
      { name: "Fire" }
    ]);

    expect(printed(found)).toEqual(["dom 168", "mh2 290"]);
    expect(missing).toEqual([]);
    // The first try's pointer, manifest, chunk and shard, and the second's pointer, manifest, shard and two chunks.
    expect(reads).toBe(9);
  });

  it("throws when the live generation is missing an object, rather than call a card missing that is not", async () => {
    const objects = await inMemory(folder);
    const generation = (
      JSON.parse(objects.get("current.json") ?? "{}") as { generation: string }
    ).generation;
    objects.delete(`g/${generation}/p/dom/0.tsv`);
    const index = createCardIndex({
      get: async (key) => objects.get(key) ?? null
    });

    await expect(
      index.lookup([{ set: "dom", collector_number: "168" }])
    ).rejects.toThrow(/is missing/u);
  });

  it("throws when nothing has been published, so that the caller asks Scryfall instead", async () => {
    const index = createCardIndex({ get: async () => null });

    await expect(index.lookup([{ name: "Fire" }])).rejects.toThrow(
      /no current\.json/u
    );
  });
});
