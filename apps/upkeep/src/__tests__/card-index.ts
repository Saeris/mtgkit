// A small card index, made by @mtgkit/scrykit's own builder from the fixtures its tests read (eleven real printings of Scryfall's default_cards file, and the part of /sets that names their sets), for the app's tests to look cards up in: the unit tests from a folder, the end-to-end run from the Worker's local R2 bucket.
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { build, SOURCE } from "@mtgkit/scrykit/dataset/node";

const fixtures = join(
  dirname(
    createRequire(import.meta.url).resolve("@mtgkit/scrykit/package.json")
  ),
  "src/dataset/__fixtures__"
);

/** The printings the index holds, whole, as Scryfall's API gives each card. */
export const scryfallCards = async (): Promise<Record<string, unknown>[]> =>
  (await readFile(join(fixtures, "default-cards.jsonl"), "utf8"))
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line));

/** Scryfall's /sets as the index was built from it. */
export const scryfallSets = async (): Promise<unknown> =>
  JSON.parse(await readFile(join(fixtures, "sets.json"), "utf8"));

/** Builds the index into a new folder, as of Scryfall's file of `updatedAt`, and gives the folder. */
export const buildIndex = async (
  updatedAt = "2026-12-12T10:06:27.281+00:00"
): Promise<string> => {
  const source = await mkdtemp(join(tmpdir(), "upkeep-source-"));
  const cards = gzipSync(await readFile(join(fixtures, "default-cards.jsonl")));
  await writeFile(join(source, SOURCE.cards), cards);
  await writeFile(
    join(source, SOURCE.sets),
    await readFile(join(fixtures, "sets.json"))
  );
  // The rulings on those cards, as Scryfall's rulings file has them.
  const rulings = gzipSync(await readFile(join(fixtures, "rulings.jsonl")));
  await writeFile(join(source, SOURCE.rulings), rulings);
  await writeFile(
    join(source, SOURCE.rulingsData),
    JSON.stringify({
      type: "rulings",
      updated_at: updatedAt,
      jsonl_download_uri: "https://data.scryfall.io/rulings/rulings.jsonl.gz",
      compressed_size: rulings.length
    })
  );
  await writeFile(
    join(source, SOURCE.bulkData),
    JSON.stringify({
      type: "default_cards",
      updated_at: updatedAt,
      jsonl_download_uri:
        "https://data.scryfall.io/default-cards/default-cards.jsonl.gz",
      compressed_size: cards.length
    })
  );
  const out = await mkdtemp(join(tmpdir(), "upkeep-index-"));
  // The fixture is far smaller than a whole file, which the builder refuses unless told.
  await build(source, out, { least: { printings: 1, sets: 1, rulings: 1 } });
  return out;
};

/** Every object of an index in a folder, by its key in a bucket: as text, but for the one that is not (the ids of the search file), which is its bytes. */
export const objectsOf = async (
  folder: string
): Promise<Map<string, string | Uint8Array>> => {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  return new Map(
    await Promise.all(
      files
        .filter((entry) => entry.isFile())
        .map(async (file): Promise<[string, string | Uint8Array]> => {
          const path = join(file.parentPath, file.name);
          return [
            path
              .slice(folder.length + 1)
              .split(sep)
              .join("/"),
            file.name.endsWith(".bin")
              ? new Uint8Array(await readFile(path))
              : await readFile(path, "utf8")
          ];
        })
    )
  );
};
