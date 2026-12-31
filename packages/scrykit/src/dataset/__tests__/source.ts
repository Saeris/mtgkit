// A folder as `scrykit dataset fetch` fills it, made from the fixture: eleven real lines of Scryfall's default_cards file (a card of each kind the lookups meet), the part of /sets that names their sets, and the rulings on those cards from Scryfall's rulings file, with one on a card the fixture does not have.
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

/** The fixture's rulings, one a line. */
export const fixtureRulings = async (): Promise<string[]> =>
  (await readFile(join(fixtures, "rulings.jsonl"), "utf8"))
    .split("\n")
    .filter((line) => line !== "");

export const temporary = async (): Promise<string> =>
  mkdtemp(join(tmpdir(), "scrykit-"));

/** Writes a source folder from `lines`, gzipped, with /bulk-data saying the file was made at `updatedAt` and is `size` bytes (its real size unless given). `cut` drops that many bytes off the end of the gzipped file, as a download that stopped would. `rulings` are the lines of the rulings file (the fixture's unless given), or `false` for a folder filled before that file was fetched; `rulingsCut` and `rulingsSize` are of it as `cut` and `size` are of the cards'. */
export const source = async ({
  lines,
  updatedAt = "2026-12-12T10:06:27.281+00:00",
  size,
  cut = 0,
  rulings,
  rulingsSize,
  rulingsCut = 0
}: {
  lines?: string[];
  updatedAt?: string;
  size?: number;
  cut?: number;
  rulings?: string[] | false;
  rulingsSize?: number;
  rulingsCut?: number;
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
  if (rulings !== false) {
    const whole = gzipSync(
      `${(rulings ?? (await fixtureRulings())).join("\n")}\n`
    );
    const kept = whole.subarray(0, whole.length - rulingsCut);
    await writeFile(join(folder, SOURCE.rulings), kept);
    await writeFile(
      join(folder, SOURCE.rulingsData),
      JSON.stringify({
        type: "rulings",
        updated_at: updatedAt,
        jsonl_download_uri: "https://data.scryfall.io/rulings/rulings.jsonl.gz",
        compressed_size: rulingsSize ?? kept.length
      })
    );
  }
  return folder;
};

/** The fixture is eleven printings of twelve sets and 28 rulings, far fewer than a whole file's: the floors are lowered to it. */
export const small: BuildOptions = {
  least: { printings: 1, sets: 1, rulings: 1 }
};

/** An index built from the fixture into a new folder. */
export const builtIndex = async (
  options: Parameters<typeof source>[0] = {}
): Promise<string> => {
  const out = await temporary();
  await build(await source(options), out, small);
  return out;
};
