// A folder as `scrykit dataset fetch` fills it, made from the fixture: eleven real lines of Scryfall's default_cards file (a card of each kind the lookups meet), and the part of /sets that names their sets.
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build, type BuildOptions } from "../build.ts";
import { SOURCE } from "../scryfall.ts";

const fixtures = join(import.meta.dirname, "..", "__fixtures__");

/** The fixture's lines, one card each. */
export const fixtureLines = async (): Promise<string[]> =>
  (await readFile(join(fixtures, "default-cards.jsonl"), "utf8"))
    .split("\n")
    .filter((line) => line !== "");

export const temporary = async (): Promise<string> =>
  mkdtemp(join(tmpdir(), "scrykit-"));

/** Writes a source folder from `lines`, gzipped, with /bulk-data saying the file was made at `updatedAt` and is `size` bytes (its real size unless given). `cut` drops that many bytes off the end of the gzipped file, as a download that stopped would. */
export const source = async ({
  lines,
  updatedAt = "2026-12-12T10:06:27.281+00:00",
  size,
  cut = 0
}: {
  lines?: string[];
  updatedAt?: string;
  size?: number;
  cut?: number;
} = {}): Promise<string> => {
  const folder = await temporary();
  const gzipped = gzipSync(`${(lines ?? (await fixtureLines())).join("\n")}\n`);
  const written = gzipped.subarray(0, gzipped.length - cut);
  await writeFile(join(folder, SOURCE.cards), written);
  await writeFile(
    join(folder, SOURCE.sets),
    await readFile(join(fixtures, "sets.json"))
  );
  await writeFile(
    join(folder, SOURCE.bulkData),
    JSON.stringify({
      type: "default_cards",
      updated_at: updatedAt,
      jsonl_download_uri:
        "https://data.scryfall.io/default-cards/default-cards.jsonl.gz",
      compressed_size: size ?? written.length
    })
  );
  return folder;
};

/** The fixture is eleven printings of twelve sets, far fewer than a whole file's: the floors are lowered to it. */
export const small: BuildOptions = { least: { printings: 1, sets: 1 } };

/** An index built from the fixture into a new folder. */
export const builtIndex = async (
  options: Parameters<typeof source>[0] = {}
): Promise<string> => {
  const out = await temporary();
  await build(await source(options), out, small);
  return out;
};
